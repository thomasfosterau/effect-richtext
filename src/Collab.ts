/**
 * Collaborative editing through a central authority, ported from
 * `prosemirror-collab`, with the authority as an Effect service.
 *
 * Each editor applies its own changes at once and sends them to the
 * authority, which puts every client's changes in one order. Changes that
 * lost the race are rebased over the ones that won. The history plugin
 * undoes only local changes.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Option from "effect/Option"
 * import * as Stream from "effect/Stream"
 * import { collab, CollabAuthority, sendableSteps } from "@thomasfosterau/effect-richtext/Collab"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 *
 * const doc = schema.nodes.doc.createUnsafe({}, [schema.nodes.paragraph.createUnsafe()])
 *
 * // `connect` does this for an editor view, in both directions.
 * const program = Effect.gen(function* () {
 *   const authority = yield* CollabAuthority
 *   const start = EditorState.createUnsafe({ schema, doc, plugins: [collab({ clientID: "ada" })] })
 *   const state = start.applyUnsafe(start.tr.insertTextUnsafe("Hello", 1))
 *   const { clientID, steps, version } = Option.getOrThrow(sendableSteps(state))
 *   yield* authority.submit(version, steps.map((step) => step.toJSON()), clientID)
 *   return yield* authority.changesSince(0).pipe(Stream.take(1), Stream.runCollect)
 * })
 *
 * const [changes] = Effect.runSync(Effect.provide(program, CollabAuthority.layerMemory(doc)))
 * assert.deepStrictEqual(changes.clientIDs, ["ada"])
 * ```
 *
 * @since 0.11.0
 */

/**
 * @since 0.11.0
 */
export * from "./collab/authority.ts"

/**
 * @since 0.11.0
 */
export * from "./collab/collab.ts"

/**
 * @since 0.11.0
 */
export * from "./collab/connect.ts"
