import * as Option from "effect/Option"
import { Plugin } from "@thomasfosterau/effect-richtext/State"
import type * as Y from "yjs"
import { Binding, syncKey, type SyncState } from "./binding.ts"

/**
 * A plugin that keeps the editor's document and a shared fragment the same:
 * local changes are written to the fragment, and changes to the fragment, by
 * anyone else, shown in the editor.
 *
 * The fragment is the source of truth. When the view is made, its document
 * is replaced with the fragment's, so load the fragment (from a provider, or
 * with `toFragment`) rather than giving the state a document. Content that
 * doesn't fit the schema, as concurrent changes can leave, is deleted from
 * the fragment, so clients that share one should share a schema.
 *
 * Throws a `YjsError` when the fragment isn't part of a `Y.Doc`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 * import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
 * import * as Y from "yjs"
 *
 * const doc = new Y.Doc()
 * const state = EditorState.createUnsafe({
 *   schema,
 *   plugins: [Yjs.sync(doc.getXmlFragment("prosemirror")), Yjs.undo()]
 * })
 * assert.strictEqual(state.plugins.length, 2)
 * ```
 *
 * @since 0.1.0
 * @category plugins
 */
export const sync = (fragment: Y.XmlFragment): Plugin<SyncState> => {
  const binding = new Binding(fragment)
  return new Plugin<SyncState>({
    key: syncKey,
    state: {
      init: () => ({ binding, remote: false, addToHistory: true }),
      apply: (tr, value) => {
        const appended = Option.isSome(tr.getMeta("appendedTransaction"))
        const undoable = !Option.contains(tr.getMeta("addToHistory"), false)
        return {
          binding,
          remote: Option.isSome(tr.getMeta(syncKey)) || (appended && value.remote),
          addToHistory: tr.docChanged ? undoable || (appended && value.addToHistory) : value.addToHistory
        }
      }
    },
    view: (view) => {
      binding.attach(view)
      return {
        update: (updated, prev) => binding.update(updated, prev),
        destroy: () => binding.detach()
      }
    }
  })
}
