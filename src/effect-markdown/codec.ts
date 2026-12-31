import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import { fromMdast, type FromMdastHandler } from "../mdast/from_mdast.ts"
import type { Custom } from "../mdast/nodes.ts"
import { toMdast, type ToMdastHandlers, type ToMdastState } from "../mdast/to_mdast.ts"
import {
  type AnySchema,
  type Attrs,
  type DocFromJSONOptions,
  type Mark,
  type MarkNames,
  type Node,
  type NodeNames,
  Role
} from "../Model.ts"
import { knownAttrs, treeCodec } from "../model/tree_codec.ts"
import { documentToRoot, inDocument, islandType, rootToDocument } from "./convert.ts"
import type { DocumentEncoded } from "./nodes.ts"

/**
 * How an island's attributes, which are strings, become the attributes of
 * a node or mark. Without these, attributes keep their names and values,
 * and those that are `null` are left out of the island. `fail` fails the
 * decode, at the island's path.
 *
 * @since 0.12.0
 * @category models
 */
export interface IslandAttributes {
  readonly toAttrs?: (attributes: Readonly<Record<string, string>>, fail: (message: string) => never) => Attrs
  readonly fromAttrs?: (attrs: Attrs) => Readonly<Record<string, string>>
}

/**
 * The node or mark type that stands for an island. A node's content is
 * the island's.
 *
 * @since 0.12.0
 * @category models
 */
export type IslandCodec<Sc extends AnySchema = AnySchema> = IslandAttributes &
  ({ readonly node: NodeNames<Sc>; readonly mark?: never } | { readonly mark: MarkNames<Sc>; readonly node?: never })

/**
 * Options for `codec`: a codec for each island, by its name, and the URL
 * policy of decoded links and images (see `DocFromJSONOptions`).
 *
 * @since 0.12.0
 * @category models
 */
export interface EffectMarkdownOptions<Sc extends AnySchema = AnySchema> extends DocFromJSONOptions {
  readonly islands?: { readonly [name: string]: IslandCodec<Sc> }
}

interface IslandNode {
  readonly name: string
  readonly attributes: Readonly<Record<string, string>>
  readonly children: ReadonlyArray<unknown>
}

const isAttributes = Schema.is(Schema.Record(Schema.String, Schema.String))

const readIsland =
  (islands: Readonly<Record<string, IslandCodec<any>>>): FromMdastHandler<IslandNode> =>
  (island, state) =>
    Option.match(Record.get(islands, island.name), {
      onNone: () => state.fail(`There is no codec for the island ${island.name}`),
      onSome: ({ mark, node, toAttrs }) => {
        if (!isAttributes(island.attributes)) return state.fail("An island's attributes must be strings")
        const given = toAttrs?.(island.attributes, state.fail) ?? island.attributes
        if (mark !== undefined) {
          const markType = state.schema.marks[mark]
          return state.children(island, markType.createUnsafe(knownAttrs(markType, given, state.fail)))
        }
        const type = state.schema.nodes[node]
        const attrs = knownAttrs(type, given, state.fail)
        const children = state.children(island)
        const [only] = children
        // An island holds blocks, so a textblock's text is in a paragraph of its own.
        return type.isTextblock && children.length === 1 && only && Role.plays(only, Role.paragraph)
          ? state.node(type, attrs, only.children)
          : state.node(type, attrs, children)
      }
    })

const islandAttributes = (
  attrs: Attrs,
  { fromAttrs }: IslandAttributes,
  fail: (message: string) => never
): Readonly<Record<string, string>> => {
  const attributes = fromAttrs?.(attrs) ?? Record.filter(attrs, Predicate.isNotNullish)
  return isAttributes(attributes) ? attributes : fail("An island's attributes must be strings: pass `fromAttrs`")
}

const islandHandlers = (
  schema: AnySchema,
  islands: Readonly<Record<string, IslandCodec<any>>>
): ToMdastHandlers<any> => {
  const entries = Record.toEntries(islands)
  // What Markdown has and Effect's doesn't.
  const footnotes = Record.filter(
    schema.nodes,
    ({ roles }) => Record.has(roles, Role.footnoteReference.id) || Record.has(roles, Role.footnoteDefinition.id)
  )
  return {
    nodes: {
      ...Record.map(
        footnotes,
        (type) => (_: Node<any, any>, state: ToMdastState) =>
          state.fail(`Effect's Markdown has no node for ${type.name} nodes`)
      ),
      ...Record.fromEntries(
        entries.flatMap(([name, island]) =>
          island.node === undefined ? [] : [[island.node, writeIslandNode(name, island)]]
        )
      )
    },
    marks: Record.fromEntries(
      entries.flatMap(([name, island]) =>
        island.mark === undefined ? [] : [[island.mark, writeIslandMark(name, island)]]
      )
    )
  }
}

const writeIslandMark =
  (name: string, island: IslandAttributes) =>
  (mark: Mark<any, any>, children: ReadonlyArray<unknown>, state: ToMdastState): Custom => ({
    type: islandType,
    isInline: true,
    name,
    attributes: islandAttributes(mark.attrs, island, state.fail),
    children
  })

const writeIslandNode =
  (name: string, island: IslandAttributes): NonNullable<NonNullable<ToMdastHandlers<any>["nodes"]>[string]> =>
  (node, state) => {
    const children = node.isLeaf ? [] : state.children(node)
    return {
      type: islandType,
      isInline: node.isInline,
      name,
      attributes: islandAttributes(node.attrs, island, state.fail),
      children: node.isTextblock ? [{ type: "paragraph", children }] : children
    }
  }

const DocumentTree = Schema.declare(
  (input: unknown): input is DocumentEncoded => Predicate.hasProperty(input, "blocks") && Array.isArray(input.blocks),
  { expected: "an Effect Markdown document" }
)

/**
 * An Effect `Schema` that decodes the JSON form of Effect's
 * `Markdown.Document` into a document, and encodes a document as one.
 *
 * Nodes are matched by role, as in `Mdast.codec`, which describes what
 * each becomes and what fails. An island becomes the node or mark its
 * codec names; one without a codec fails. Whether a list is loose isn't
 * kept, and footnotes can't be encoded.
 *
 * To decode a `Markdown.Document` itself rather than its JSON, encode it
 * with `Markdown.encodeDocument` first. That module accepts only relative,
 * `http:`, `https:`, `mailto:` and `tel:` URLs.
 *
 * @since 0.12.0
 * @category schemas
 */
export const codec = <Sc extends AnySchema>(
  schema: Sc,
  options: EffectMarkdownOptions<Sc> = {}
): Schema.Codec<Node<Sc>, DocumentEncoded> => {
  const islands = options.islands ?? {}
  const handlers = islandHandlers(schema, islands)
  return treeCodec(
    schema,
    DocumentTree,
    options,
    (document, walk) => {
      const root = documentToRoot(document, walk)
      return inDocument(document, () =>
        fromMdast(schema, root, { custom: { [islandType]: readIsland(islands) } }, walk)
      )
    },
    (doc, walk) => rootToDocument(toMdast(doc, handlers, walk), walk)
  )
}
