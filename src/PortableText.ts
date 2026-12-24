/**
 * Conversion between documents and [Portable Text](https://www.portabletext.org),
 * the JSON that Sanity and others store rich text as. Only the shape of the
 * JSON is used, not Portable Text's packages.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Schema from "effect/Schema"
 * import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
 * import * as PortableText from "@thomasfosterau/effect-richtext/PortableText"
 *
 * const codec = PortableText.codec(gfmSchema)
 *
 * const doc = Effect.runSync(
 *   Schema.decodeEffect(codec)([
 *     {
 *       _type: "block",
 *       style: "h1",
 *       markDefs: [{ _type: "link", _key: "a", href: "https://effect.website" }],
 *       children: [
 *         { _type: "span", text: "Hello " },
 *         { _type: "span", text: "Effect", marks: ["a", "strong"] }
 *       ]
 *     }
 *   ])
 * )
 * assert.strictEqual(doc.toString(), 'doc(heading("Hello ", link(strong("Effect"))))')
 * ```
 *
 * @since 0.12.0
 */

/** @since 0.12.0 */
export * from "./portable-text/codec.ts"
/** @since 0.12.0 */
export type * from "./portable-text/nodes.ts"
/** @since 0.12.0 */
export type * from "./portable-text/options.ts"
