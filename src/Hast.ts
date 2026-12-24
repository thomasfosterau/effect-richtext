/**
 * Conversion between documents and [hast](https://github.com/syntax-tree/hast),
 * the HTML syntax tree of rehype and unified. The trees are plain JSON,
 * so this module needs none of those packages, and as in `/Html`, no DOM.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Hast from "@thomasfosterau/effect-richtext/Hast"
 * import { doc, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * const start = doc(p("Hello ", strong("world")))
 * const tree = Hast.fromDoc(start)
 * assert.deepStrictEqual(tree.children, [
 *   {
 *     type: "element",
 *     tagName: "p",
 *     properties: {},
 *     children: [
 *       { type: "text", value: "Hello " },
 *       { type: "element", tagName: "strong", properties: {}, children: [{ type: "text", value: "world" }] }
 *     ]
 *   }
 * ])
 *
 * // A tree from a rehype plugin comes back through the schema's parse rules.
 * assert.ok(Effect.runSync(Hast.toDoc(schema, tree)).eq(start))
 * ```
 *
 * @since 0.12.0
 */

/** @since 0.12.0 */
export * from "./hast/convert.ts"
/** @since 0.12.0 */
export type * from "./hast/nodes.ts"
