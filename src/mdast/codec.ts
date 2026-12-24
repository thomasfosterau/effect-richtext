import * as Predicate from "effect/Predicate"
import * as S from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import { convert, Walk } from "../internal/tree.ts"
import { type AnySchema, type DocFromJSONOptions, isModelError, Node } from "../Model.ts"
import { applyUrlPolicy } from "../model/json.ts"
import { fromMdast, type FromMdastHandlers } from "./from_mdast.ts"
import type { Root } from "./nodes.ts"
import { toMdast, type ToMdastHandlers } from "./to_mdast.ts"

/**
 * Options for `codec`: handlers that add to or replace the default ones,
 * and the URL policy of decoded links and images (see
 * `DocFromJSONOptions`).
 *
 * @since 0.12.0
 * @category models
 */
export interface MdastOptions<Sc extends AnySchema = AnySchema> extends DocFromJSONOptions {
  readonly fromMdast?: FromMdastHandlers<Sc>
  readonly toMdast?: ToMdastHandlers<Sc>
}

const RootTree = S.declare(
  (u: unknown): u is Root =>
    Predicate.hasProperty(u, "type") && u.type === "root" && Predicate.hasProperty(u, "children"),
  { expected: "an mdast root" }
)

/**
 * An Effect `Schema` that decodes an mdast tree into a document, and
 * encodes a document as a tree. It covers CommonMark and GitHub Flavored
 * Markdown, as mdast-util-from-markdown and mdast-util-gfm produce them.
 *
 * Nodes are read into the first type of the schema that plays the
 * matching role, and written by the roles their types play: `Role.heading`
 * is a `heading`, `Role.link` a `link`, `Role.table` a `table`. Handlers
 * cover other types, by name, such as the `list` of `/FlatList`, which plays
 * no role.
 *
 * Decoding fails, with the path of the node, on a node that has no handler
 * (raw `html` has none by default) or that the schema has no type for.
 * Link and image references are resolved, and `definition`s left out.
 * Encoding fails on types without a handler, and on tables with merged
 * cells or blocks in their cells. A code mark on anything but text is
 * left out, since `inlineCode` holds only text.
 *
 * `position` and `data` are ignored, and not written.
 *
 * @since 0.12.0
 * @category schemas
 */
export const codec = <Sc extends AnySchema>(schema: Sc, options: MdastOptions<Sc> = {}): S.Codec<Node<Sc>, Root> => {
  const target = S.declare((u: unknown): u is Node<Sc> => u instanceof Node && u.type === schema.topNodeType, {
    title: "Document"
  })
  return RootTree.pipe(
    S.decodeTo(target, {
      decode: SchemaGetter.transformEffect((root: Root) =>
        convert(() => {
          const walk = new Walk(isModelError)
          return walk.at([], () => applyUrlPolicy(fromMdast(schema, root, options.fromMdast ?? {}, walk), options))
        })
      ),
      encode: SchemaGetter.transformEffect((doc: Node<Sc>) =>
        convert(() => toMdast(doc, options.toMdast ?? {}, new Walk(isModelError)))
      )
    })
  )
}
