/**
 * Conversion between documents and the `Markdown.Document` of
 * `effect/ui/html`, in its JSON form, so that Effect's views can render
 * them. Only the shape of the JSON is used, not that module.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Schema from "effect/Schema"
 * import * as EffectMarkdown from "@thomasfosterau/effect-richtext/EffectMarkdown"
 * import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * // A `:::Note` directive becomes a quotation.
 * const codec = EffectMarkdown.codec(gfmSchema, { islands: { Note: { node: "blockquote" } } })
 *
 * const document: EffectMarkdown.DocumentEncoded = {
 *   blocks: [
 *     {
 *       _tag: "Island",
 *       name: "Note",
 *       attributes: {},
 *       blocks: [{ _tag: "Paragraph", content: [{ _tag: "Text", value: "Hi" }] }]
 *     }
 *   ]
 * }
 * const doc = Effect.runSync(Schema.decodeEffect(codec)(document))
 * assert.strictEqual(doc.toString(), 'doc(blockquote(paragraph("Hi")))')
 * assert.deepStrictEqual(Effect.runSync(Schema.encodeEffect(codec)(doc)), document)
 * ```
 *
 * @since 0.12.0
 */

/** @since 0.12.0 */
export * from "./effect-markdown/codec.ts"
/** @since 0.12.0 */
export type * from "./effect-markdown/nodes.ts"
