// After y-prosemirror's undo plugin (MIT, Kevin Jahns)
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { type Command, type EditorState, Plugin, PluginKey } from "@thomasfosterau/effect-richtext/State"
import * as Y from "yjs"
import { addToHistoryMeta, type Binding, bindingOf, type RelativeSelection } from "./binding.ts"

/**
 * Options for `undo`.
 *
 * @since 0.1.0
 * @category models
 */
export interface UndoOptions {
  /** Changes made within this many milliseconds of each other are undone together. Defaults to 500. */
  readonly captureTimeout?: number

  /**
   * Origins, besides this editor, whose Yjs transactions are undone too,
   * such as that of a toolbar that changes the `Y.Doc` itself.
   */
  readonly trackedOrigins?: ReadonlyArray<unknown>

  /**
   * Node types that undoing their insertion leaves in place while they have
   * content, which someone else may have added. Defaults to `paragraph`.
   */
  readonly protectedNodes?: ReadonlyArray<string>
}

type StackItem = Y.UndoManager["undoStack"][number]

interface UndoState {
  readonly manager: () => Option.Option<Y.UndoManager>
}

const undoKey = new PluginKey<UndoState>("yjsUndo")

const makeManager = (binding: Binding, options: UndoOptions): Y.UndoManager => {
  const protectedNodes = options.protectedNodes ?? ["paragraph"]
  const isProtected = (type: Y.AbstractType<any>): boolean =>
    type instanceof Y.Text || (type instanceof Y.XmlElement && protectedNodes.includes(type.nodeName))
  const manager: Y.UndoManager = new Y.UndoManager(binding.fragment, {
    captureTimeout: options.captureTimeout ?? 500,
    // oxlint-disable-next-line effect/avoid-native-object-helpers -- what Yjs takes
    trackedOrigins: new Set<unknown>([binding, ...(options.trackedOrigins ?? [])]),
    deleteFilter: ({ content }) =>
      !(content instanceof Y.ContentType) || !isProtected(content.type) || content.type._length === 0,
    captureTransaction: (transaction) => {
      if (transaction.meta.get(addToHistoryMeta) !== false) return true
      // Changes on either side of one that can't be undone aren't one change.
      if (transaction.origin === binding) manager.stopCapturing()
      return false
    }
  })
  return manager
}

/**
 * A plugin that undoes and redoes this editor's changes, and nobody else's,
 * with `undoCommand` and `redoCommand`. Use it instead of `/History`, which
 * would undo everyone's. It needs `sync`.
 *
 * @since 0.1.0
 * @category plugins
 */
export const undo = (options: UndoOptions = {}): Plugin<UndoState> => {
  let manager = Option.none<Y.UndoManager>()
  let stacks = Option.none<Pick<Y.UndoManager, "undoStack" | "redoStack">>()
  // The selection before each change. A manager that takes over the stacks needs them too.
  const selections = new WeakMap<StackItem, Option.Option<RelativeSelection>>()
  const state: UndoState = { manager: () => manager }
  return new Plugin<UndoState>({
    key: undoKey,
    state: { init: () => state, apply: () => state },
    view: (view) => {
      const binding = bindingOf(view.state)
      const current = makeManager(binding, options)
      // Changing the state's plugins makes every plugin view again.
      Option.map(stacks, ({ undoStack, redoStack }) => Object.assign(current, { undoStack, redoStack }))
      manager = Option.some(current)
      current.on("stack-item-added", ({ stackItem }) => {
        selections.set(stackItem, binding.selectionBefore)
      })
      binding.selectionToRestore = (transaction) =>
        transaction.origin === current
          ? Option.flatMap(Option.fromNullishOr(current.currStackItem), (item) =>
              Option.flatten(Option.fromUndefinedOr(selections.get(item)))
            )
          : Option.none()
      return {
        destroy: () => {
          stacks = Option.some({ undoStack: current.undoStack, redoStack: current.redoStack })
          manager = Option.none()
          binding.selectionToRestore = () => Option.none()
          current.destroy()
        }
      }
    }
  })
}

const managerOf = (state: EditorState<any, any, any>): Option.Option<Y.UndoManager> =>
  Option.flatMap(undoKey.getState(state), ({ manager }) => manager())

const makeCommand =
  (can: (manager: Y.UndoManager) => boolean, run: (manager: Y.UndoManager) => void): Command =>
  (state, dispatch) =>
    Effect.sync(() => {
      const manager = Option.filter(managerOf(state), can)
      if (Option.isNone(manager)) return false
      if (dispatch) run(manager.value)
      return true
    })

/**
 * Undo this editor's last change, leaving everyone else's.
 *
 * @since 0.1.0
 * @category commands
 */
export const undoCommand: Command = makeCommand(
  (manager) => manager.canUndo(),
  (manager) => manager.undo()
)

/**
 * Redo this editor's last undone change.
 *
 * @since 0.1.0
 * @category commands
 */
export const redoCommand: Command = makeCommand(
  (manager) => manager.canRedo(),
  (manager) => manager.redo()
)

/**
 * How many changes `undoCommand` can undo.
 *
 * @since 0.1.0
 * @category queries
 */
export const undoDepth = (state: EditorState<any, any, any>): number =>
  Option.match(managerOf(state), { onNone: () => 0, onSome: (manager) => manager.undoStack.length })

/**
 * How many changes `redoCommand` can redo.
 *
 * @since 0.1.0
 * @category queries
 */
export const redoDepth = (state: EditorState<any, any, any>): number =>
  Option.match(managerOf(state), { onNone: () => 0, onSome: (manager) => manager.redoStack.length })
