/**
 * Conversion between documents and [mdast](https://github.com/syntax-tree/mdast),
 * the Markdown syntax tree of remark and unified. The trees are plain
 * JSON, so this module needs none of those packages.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Schema from "effect/Schema"
 * import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
 * import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
 *
 * // A directive, from remark-directive, read as a quotation.
 * const codec = Mdast.codec(gfmSchema, {
 *   fromMdast: {
 *     custom: {
 *       containerDirective: (node, state) => state.node(gfmSchema.nodes.blockquote, {}, state.children(node))
 *     }
 *   }
 * })
 *
 * const tree: Mdast.Root = {
 *   type: "root",
 *   children: [{ type: "paragraph", children: [{ type: "delete", children: [{ type: "text", value: "Hi" }] }] }]
 * }
 * const doc = Effect.runSync(Schema.decodeEffect(codec)(tree))
 * assert.strictEqual(doc.toString(), 'doc(paragraph(strikethrough("Hi")))')
 * assert.deepStrictEqual(Effect.runSync(Schema.encodeEffect(codec)(doc)), tree)
 * ```
 *
 * @since 0.11.0
 */

/** @since 0.11.0 */
export * from "./mdast/codec.ts"
/** @since 0.11.0 */
export type * from "./mdast/from_mdast.ts"
/** @since 0.11.0 */
export type * from "./mdast/nodes.ts"
/** @since 0.11.0 */
export type * from "./mdast/to_mdast.ts"
