/**
 * Helpers for concisely building documents in tests, ported from
 * `prosemirror-test-builder`.
 *
 * Builders are functions that take an optional attributes object and
 * any number of children (nodes, strings, or the output of mark
 * builders). Strings may contain `<name>` tags, which are removed from
 * the text and recorded (as document positions) in the resulting
 * node's `tag` object.
 *
 * @since 0.1.0
 */
import type { NoKeys } from "./internal/types.ts"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import {
  type AnySchema,
  type Attrs,
  Content,
  DocSchema,
  type MarkNames,
  type MarkType,
  Node,
  type NodeNames,
  type NodeType
} from "./Model.ts"
import { marks as basicMarks, nodes as basicNodes } from "./SchemaBasic.ts"
import { addListNodes } from "./SchemaList.ts"

/**
 * Positions recorded from `<name>` markers.
 *
 * @since 0.1.0
 * @category models
 */
export type Tags = { readonly [tag: string]: number }

/**
 * A node with recorded tag positions.
 *
 * @since 0.1.0
 * @category models
 */
export type TaggedNode<Sc extends AnySchema = AnySchema, N extends NodeNames<Sc> = NodeNames<Sc>> = Node<Sc, N> & {
  readonly tag: Tags
}

/**
 * The flattened output of a mark builder.
 *
 * @since 0.1.0
 * @category models
 */
export interface Flat<Sc extends AnySchema = AnySchema> {
  readonly flat: ReadonlyArray<Node<Sc>>
  readonly tag: Tags
}

/**
 * Something that can be passed as a child to a builder.
 *
 * @since 0.1.0
 * @category models
 */
export type ChildSpec<Sc extends AnySchema = AnySchema> = string | Node<Sc> | Flat<Sc> | NodeBuilder<Sc, any>

/**
 * @since 0.1.0
 * @category models
 */
export type NodeBuilder<Sc extends AnySchema = AnySchema, N extends NodeNames<Sc> = NodeNames<Sc>> = ((
  attrsOrFirstChild?: Attrs | ChildSpec<Sc>,
  ...children: Array<ChildSpec<Sc>>
) => TaggedNode<Sc, N>) & { readonly flat?: ReadonlyArray<Node<Sc>> }

/**
 * @since 0.1.0
 * @category models
 */
export type MarkBuilder<Sc extends AnySchema = AnySchema> = (
  attrsOrFirstChild?: Attrs | ChildSpec<Sc>,
  ...children: Array<ChildSpec<Sc>>
) => Flat<Sc>

const noTag: Tags = Object.create(null)
const tags = new WeakMap<Node<any, any>, Tags>()

/**
 * Get the tags recorded for a node built with a builder (empty when
 * none were recorded).
 *
 * @since 0.1.0
 * @category utils
 */
export const tagsOf = (node: Node<any, any>): Tags => tags.get(node) ?? noTag

const withTag = <A extends Node<any, any>>(node: A, tag: Tags): A & { readonly tag: Tags } => {
  if (tag !== noTag) tags.set(node, tag)
  // SAFETY: every node reads `tag` through the getter defined on `Node.prototype` below.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment
  return node as A & { readonly tag: Tags }
}

Object.defineProperty(Node.prototype, "tag", {
  get(this: Node<any, any>) {
    return tagsOf(this)
  },
  configurable: true
})

// Node builders for leaf types (such as `br`) carry a `flat` array too,
// so they can be passed as children without being called.
const isFlat = (input: unknown): input is Flat<any> => Predicate.hasProperty(input, "flat") && Array.isArray(input.flat)

interface Flattened<Sc extends AnySchema> {
  readonly nodes: Array<Node<Sc>>
  readonly tag: Tags
}

function flatten<Sc extends AnySchema>(
  schema: Sc,
  children: ReadonlyArray<ChildSpec<Sc>>,
  transform: (node: Node<Sc>) => Node<Sc>
): Flattened<Sc> {
  const result: Array<Node<Sc>> = []
  let pos = 0
  let tag: Record<string, number> = noTag

  children.forEach((child) => {
    if (Predicate.isString(child)) {
      // Splitting on the tags alternates text with tag names.
      let out = ""
      child.split(/<(\w+)>/).forEach((part, index) => {
        if (index % 2 === 0) {
          out += part
          return
        }
        if (tag === noTag) tag = Object.create(null)
        tag[part] = pos + out.length
      })
      pos += out.length
      if (out) result.push(transform(schema.textUnsafe(out)))
    } else if (isFlat(child)) {
      const childTag = child.tag ?? noTag
      if (childTag !== noTag) {
        if (tag === noTag) tag = Object.create(null)
        Record.toEntries(childTag).forEach(([id, at]) => (tag[id] = at + pos))
      }
      child.flat.forEach((flat) => {
        const node = transform(flat)
        pos += node.nodeSize
        result.push(node)
      })
    } else {
      // SAFETY: the builders that can be passed uncalled are leaf builders, which `isFlat` caught.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const node0 = child as Node<Sc>
      const childTag = tagsOf(node0)
      if (childTag !== noTag) {
        if (tag === noTag) tag = Object.create(null)
        Record.toEntries(childTag).forEach(([id, at]) => (tag[id] = at + (node0.isText ? 0 : 1) + pos))
      }
      const node = transform(node0)
      pos += node.nodeSize
      result.push(node)
    }
  })
  return { nodes: result, tag }
}

function takeAttrs(attrs: Attrs, args: Array<unknown>): Attrs {
  const a0 = args[0]
  if (!args.length || (a0 && (Predicate.isString(a0) || a0 instanceof Node || isFlat(a0)))) return attrs
  args.shift()
  // SAFETY: a first argument that isn't a child holds the attributes.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const given = a0 as Attrs
  if (!given) return attrs
  return { ...attrs, ...given }
}

function block<Sc extends AnySchema, N extends NodeNames<Sc>>(type: NodeType<Sc, N>, attrs: Attrs): NodeBuilder<Sc, N> {
  const result = function (...args: Array<any>) {
    const myAttrs = takeAttrs(attrs, args)
    // SAFETY: `takeAttrs` removed the attributes, leaving the children.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const { nodes, tag } = flatten(type.schema, args as Array<ChildSpec<Sc>>, (node) => node)
    return withTag(type.createUnsafe(myAttrs, nodes), tag)
  }
  if (type.isLeaf) {
    // Leaf types with required attributes have no default instance.
    const leaf = Result.try(() => type.createUnsafe(attrs))
    if (Result.isSuccess(leaf)) Object.assign(result, { flat: [leaf.success] })
  }
  // SAFETY: `flat` is set above where the type has a default instance.
  return result as NodeBuilder<Sc, N>
}

function mark<Sc extends AnySchema>(type: MarkType<Sc>, attrs: Attrs): MarkBuilder<Sc> {
  return function (...args: Array<any>) {
    const createUnsafeResult = type.createUnsafe(takeAttrs(attrs, args))
    // SAFETY: `takeAttrs` removed the attributes, leaving the children.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const { nodes, tag } = flatten(type.schema, args as Array<ChildSpec<Sc>>, (node) => {
      const newMarks = createUnsafeResult.addToSet(node.marks)
      return newMarks.length > node.marks.length ? node.mark(newMarks) : node
    })
    return { flat: nodes, tag }
  }
}

/**
 * Typed builders for a schema: one per node type and mark type, plus
 * any extra named builders.
 *
 * @since 0.1.0
 * @category models
 */
export type Builders<Sc extends AnySchema, Extra extends Record<string, Attrs> = NoKeys> = { readonly schema: Sc } & {
  readonly [K in NodeNames<Sc>]: NodeBuilder<Sc, K>
} & { readonly [K in MarkNames<Sc>]: MarkBuilder<Sc> } & {
  readonly [K in keyof Extra]: Extra[K] extends { readonly nodeType: infer T extends NodeNames<Sc> }
    ? NodeBuilder<Sc, T>
    : MarkBuilder<Sc>
}

/**
 * Create builders for the given schema. `names` can be used to define
 * additional builders with preset attributes, using `nodeType` or
 * `markType` to specify the underlying type.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { builders } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * const { doc, paragraph, h1, em } = builders(schema, { h1: { nodeType: "heading", level: 1 } })
 *
 * // `<name>` markers are removed from the text and recorded as positions in `tag`.
 * const d = doc(h1("Title"), paragraph("some <a>", em("emphasis")))
 * assert.strictEqual(d.textContent, "Titlesome emphasis")
 * assert.strictEqual(d.tag.a, 13)
 * ```
 *
 * @since 0.1.0
 * @category constructors
 */
export function builders<Sc extends AnySchema, const Extra extends Record<string, Attrs> = NoKeys>(
  schema: Sc,
  names?: Extra
): Builders<Sc, Extra> {
  const result: Record<string, unknown> = {}
  result.schema = schema
  Record.toEntries(schema.nodes).forEach(([name, type]) => (result[name] = block(type, {})))
  Record.toEntries(schema.marks).forEach(([name, type]) => (result[name] = mark(type, {})))
  if (names) {
    Record.toEntries(names).forEach(([name, spec]) => {
      const { nodeType: nodeTypeName, markType: markTypeName, ...value } = spec
      const typeName =
        Predicate.isString(nodeTypeName) && nodeTypeName
          ? nodeTypeName
          : Predicate.isString(markTypeName) && markTypeName
            ? markTypeName
            : name
      const nodeType = schema.nodes[typeName],
        markType = schema.marks[typeName]
      if (nodeType) result[name] = block(nodeType, value)
      else if (markType) result[name] = mark(markType, value)
    })
  }
  // SAFETY: holds `schema`, a builder for each node and mark type, and one for each of `names`.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return result as Builders<Sc, Extra>
}

/**
 * The test schema: the basic schema with list nodes added.
 *
 * @since 0.1.0
 * @category schemas
 */
export const schema = DocSchema.makeUnsafe({
  nodes: addListNodes(basicNodes, Content.seq("paragraph", Content.zeroOrMore("block")), "block"),
  marks: basicMarks
})

/**
 * @since 0.1.0
 * @category schemas
 */
export type TestSchema = typeof schema

const buildersResult = builders(schema, {
  p: { nodeType: "paragraph" },
  pre: { nodeType: "code_block" },
  h1: { nodeType: "heading", level: 1 },
  h2: { nodeType: "heading", level: 2 },
  h3: { nodeType: "heading", level: 3 },
  li: { nodeType: "list_item" },
  ul: { nodeType: "bullet_list" },
  ol: { nodeType: "ordered_list" },
  br: { nodeType: "hard_break" },
  img: { nodeType: "image", src: "img.png" },
  hr: { nodeType: "horizontal_rule" },
  a: { markType: "link", href: "foo" }
})

/**
 * Structural equality helper.
 *
 * @since 0.1.0
 * @category utils
 */
export function eq<T extends { eq(other: T): boolean }>(left: T, right: T): boolean {
  return left.eq(right)
}

/** @since 0.1.0 */
export const doc = buildersResult.doc
const paragraph = buildersResult.p
export {
  /** @since 0.1.0 */
  paragraph as p
}
/** @since 0.1.0 */
export const code_block = buildersResult.code_block
/** @since 0.1.0 */
export const pre = buildersResult.pre
/** @since 0.1.0 */
export const h1 = buildersResult.h1
/** @since 0.1.0 */
export const h2 = buildersResult.h2
/** @since 0.1.0 */
export const h3 = buildersResult.h3
/** @since 0.1.0 */
export const li = buildersResult.li
/** @since 0.1.0 */
export const ul = buildersResult.ul
/** @since 0.1.0 */
export const ol = buildersResult.ol
/** @since 0.1.0 */
export const img = buildersResult.img
/** @since 0.1.0 */
export const hr = buildersResult.hr
/** @since 0.1.0 */
export const br = buildersResult.br
/** @since 0.1.0 */
export const blockquote = buildersResult.blockquote
const anchor = buildersResult.a
export {
  /** @since 0.1.0 */
  anchor as a
}
/** @since 0.1.0 */
export const em = buildersResult.em
/** @since 0.1.0 */
export const strong = buildersResult.strong
/** @since 0.1.0 */
export const code = buildersResult.code
