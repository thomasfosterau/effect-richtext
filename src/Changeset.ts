/**
 * Tracked changes, ported from `prosemirror-changeset`: the content that
 * edits inserted into a document and deleted from it, with data such as an
 * author for each stretch. To compare two stored revisions, use
 * `/Transform`'s `diff` for the steps between them.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Schema from "effect/Schema"
 * import * as Changeset from "@thomasfosterau/effect-richtext/Changeset"
 * import { DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { Transform } from "@thomasfosterau/effect-richtext/Transform"
 * import { Decoration, DecorationSet } from "@thomasfosterau/effect-richtext/View"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const start = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", content: [{ type: "text", text: "A good idea" }] }]
 * })
 *
 * // In an editor, a plugin's state does this for each transaction.
 * const tr = new Transform(start).replaceWithUnsafe(3, 7, schema.textUnsafe("great"))
 * const changeset = Changeset.make<string>(start).addSteps(tr.doc, tr.mapping.maps, "ada")
 *
 * // Suggestion mode: mark what was inserted, and show what was deleted.
 * const suggestions = (doc: Node<typeof schema>, changes: ReadonlyArray<Changeset.Change<string>>) =>
 *   DecorationSet.create(
 *     doc,
 *     changes.flatMap(({ deleted, fromA, fromB, inserted, toA, toB }) => [
 *       ...(inserted.length > 0
 *         ? [Decoration.inline(fromB, toB, { nodeName: "ins", title: inserted[0].data })]
 *         : []),
 *       ...(deleted.length > 0
 *         ? [
 *             Decoration.widget(fromB, () => {
 *               const element = document.createElement("del")
 *               element.textContent = start.textBetween(fromA, toA, " ")
 *               element.title = deleted[0].data
 *               return element
 *             })
 *           ]
 *         : [])
 *     ])
 *   )
 *
 * const changes = Changeset.simplify(changeset.changes, tr.doc)
 * assert.deepStrictEqual(changes.map(({ fromB, toB }) => tr.doc.textBetween(fromB, toB)), ["great"])
 * assert.strictEqual(suggestions(tr.doc, changes).find().length, 2)
 *
 * // Store the changes with the document they start from.
 * const Changes = Schema.Array(Changeset.ChangeJSON(Schema.String))
 * const stored = Schema.decodeUnknownSync(Changes)(JSON.parse(JSON.stringify(changeset.changes)))
 * assert.deepStrictEqual(Changeset.make(start, { changes: stored }).changes, changeset.changes)
 * ```
 *
 * @since 0.12.0
 */

export {
  /** @since 0.12.0 */
  type Change,
  /** @since 0.12.0 */
  ChangeJSON,
  /** @since 0.12.0 */
  type Combine,
  /** @since 0.12.0 */
  type Span
} from "./changeset/change.ts"
export {
  /** @since 0.12.0 */
  Changeset,
  /** @since 0.12.0 */
  type ChangesetOptions,
  /** @since 0.12.0 */
  make
} from "./changeset/changeset.ts"
export {
  /** @since 0.12.0 */
  simplify
} from "./changeset/simplify.ts"
export {
  /** @since 0.12.0 */
  type TokenEncoder
} from "./transform/token_diff.ts"
