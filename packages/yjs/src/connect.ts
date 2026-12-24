import * as Effect from "effect/Effect"
import type * as Scope from "effect/Scope"
import type { Plugin } from "@thomasfosterau/effect-richtext/State"
import type { EditorView } from "@thomasfosterau/effect-richtext/View"
import type { Awareness } from "y-protocols/awareness"
import type * as Y from "yjs"
import { defaultField } from "./convert.ts"
import { cursors, type CursorsOptions } from "./cursors.ts"
import { sync } from "./sync.ts"
import { undo, type UndoOptions } from "./undo.ts"

/**
 * Options for `connect`.
 *
 * @since 0.1.0
 * @category models
 */
export interface ConnectOptions {
  readonly doc: Y.Doc

  /** Where cursors are shared. Without it there are none. */
  readonly awareness?: Awareness

  /** The name of the fragment that holds the document. Defaults to `prosemirror`. */
  readonly field?: string

  readonly cursors?: CursorsOptions
  readonly undo?: UndoOptions
}

/**
 * Edit a shared document in a view until the scope closes: adds the `sync`,
 * `cursors` and `undo` plugins to the view's state, and takes them out
 * again. The view then keeps the document it has. Closing the scope doesn't
 * destroy the `Y.Doc`, which `YjsDocument` or whoever made it does.
 *
 * Bind `undoCommand` and `redoCommand` to keys in the state's keymap.
 *
 * @since 0.1.0
 * @category syncing
 */
export const connect = Effect.fn("Yjs.connect")(function* (
  view: EditorView<any, any, any>,
  options: ConnectOptions
): Effect.fn.Return<void, never, Scope.Scope> {
  const { awareness, doc } = options
  const added: ReadonlyArray<Plugin<any, any>> = [
    sync(doc.getXmlFragment(options.field ?? defaultField)),
    ...(awareness ? [cursors(awareness, options.cursors)] : []),
    undo(options.undo)
  ]
  const setPlugins = (change: (plugins: ReadonlyArray<Plugin<any, any>>) => ReadonlyArray<Plugin<any, any>>) =>
    Effect.sync(() => {
      if (view.isDestroyed) return
      // SAFETY: the view's own plugins may need services, but they keep the
      // state they have; only the ones added here are initialized.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const plugins = view.state.plugins as ReadonlyArray<Plugin<any, any>>
      view.updateState(view.state.reconfigureUnsafe({ plugins: change(plugins) }))
    })
  yield* Effect.acquireRelease(
    setPlugins((plugins) => [...plugins, ...added]),
    () => setPlugins((plugins) => plugins.filter((plugin) => !added.includes(plugin)))
  )
})
