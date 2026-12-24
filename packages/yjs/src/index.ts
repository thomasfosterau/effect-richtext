/**
 * Collaborative editing over [Yjs](https://docs.yjs.dev): plugins that sync
 * an editor with a shared document, show everyone's cursors and undo local
 * changes only, and conversion between documents and Yjs's types.
 *
 * Bring any Yjs provider. The shared format is y-prosemirror's, so
 * documents written by it can be read here, and the reverse.
 *
 * @example
 * ```ts
 * import * as Effect from "effect/Effect"
 * import { baseKeymap } from "@thomasfosterau/effect-richtext/Commands"
 * import { keymap } from "@thomasfosterau/effect-richtext/Keymap"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 * import { EditorView } from "@thomasfosterau/effect-richtext/View"
 * import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
 *
 * export const edit = Effect.fn("edit")(function* (place: HTMLElement) {
 *   const state = yield* EditorState.create({
 *     schema,
 *     plugins: [keymap({ "Mod-z": Yjs.undoCommand, "Mod-y": Yjs.redoCommand }), keymap(baseKeymap)]
 *   })
 *   const view = yield* EditorView.make(place, { state })
 *   yield* Yjs.connect(view, yield* Yjs.YjsDocument)
 * })
 * ```
 *
 * @since 0.1.0
 */

/**
 * @since 0.1.0
 */
export * from "./connect.ts"

/**
 * @since 0.1.0
 */
export * from "./convert.ts"

/**
 * @since 0.1.0
 */
export * from "./cursors.ts"

/**
 * @since 0.1.0
 */
export * from "./document.ts"

/**
 * @since 0.1.0
 */
export * from "./errors.ts"

/**
 * @since 0.1.0
 */
export * from "./sync.ts"

/**
 * @since 0.1.0
 */
export * from "./undo.ts"
