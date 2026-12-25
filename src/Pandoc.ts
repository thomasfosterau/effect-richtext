/**
 * Conversion between documents and the document model of
 * `@thomasfosterau/effect-document` (an optional peer dependency), which is
 * Pandoc's. Its readers and writers take a document from there to Pandoc's
 * JSON, and to and from Word and other formats.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { contentToText, text } from "@thomasfosterau/effect-document/io"
 * import { makePandocReader, makePandocWriter, Pandoc as PandocJson } from "@thomasfosterau/effect-document/pandoc"
 * import { narrow } from "@thomasfosterau/effect-document/profile"
 * import * as Effect from "effect/Effect"
 * import * as Schema from "effect/Schema"
 * import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
 * import * as Pandoc from "@thomasfosterau/effect-richtext/Pandoc"
 *
 * // Small capitals, which the schema has no mark for, read as plain text.
 * const codec = Pandoc.codec(gfmSchema, {
 *   fromPandoc: { SmallCaps: (node, state) => state.at(["content"], () => state.inlines(node.content)) }
 * })
 *
 * // What `pandoc -t json` writes for `Hello *[world]{.smallcaps}*`.
 * const json =
 *   '{"pandoc-api-version":[1,23,1],"meta":{},"blocks":[{"t":"Para","c":[{"t":"Str","c":"Hello"},{"t":"Space"},' +
 *   '{"t":"Emph","c":[{"t":"SmallCaps","c":[{"t":"Str","c":"world"}]}]}]}]}'
 *
 * const program = Effect.gen(function* () {
 *   const read = yield* makePandocReader().read(text(json))
 *   const doc = yield* Schema.decodeEffect(codec)(read)
 *   assert.strictEqual(doc.toString(), 'doc(paragraph("Hello ", em("world")))')
 *
 *   const { document } = narrow(yield* Schema.encodeEffect(codec)(doc), PandocJson)
 *   const written = contentToText(yield* makePandocWriter().write(document))
 *   assert.ok(written.includes('{"t":"Emph","c":[{"t":"Str","c":"world"}]}'))
 * })
 *
 * Effect.runSync(program)
 * ```
 *
 * @since 0.13.0
 */

/** @since 0.13.0 */
export * from "./pandoc/codec.ts"
/** @since 0.13.0 */
export type * from "./pandoc/from_pandoc.ts"
/** @since 0.13.0 */
export type * from "./pandoc/to_pandoc.ts"
