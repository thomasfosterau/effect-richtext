// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import type { Node } from "../Model.ts"
import { AllSelection, type Command } from "../State.ts"
import { fromSync } from "../state/sync-command.ts"
import { setSafeSelection } from "./selection.ts"
import { isCollapsedListNode, isListNode } from "./utils.ts"

/**
 * Options for `createToggleCollapsedCommand`.
 *
 * @since 0.7.0
 * @category models
 */
export interface ToggleCollapsedOptions {
  /** Set `collapsed` to this value rather than toggle it. */
  readonly collapsed?: boolean
  /**
   * Whether a list node can collapse. Defaults to toggle lists with two
   * or more children whose first child is not a list.
   */
  readonly isToggleable?: (node: Node<any, any>) => boolean
}

const defaultIsToggleable = (node: Node<any, any>): boolean =>
  node.attrs.kind === "toggle" && node.childCount >= 2 && !isListNode(node.firstChild)

/**
 * A command that toggles the `collapsed` attribute of the innermost
 * collapsible list node around the selection, moving the selection out
 * of the content it hides.
 *
 * @since 0.7.0
 * @category commands
 */
export const createToggleCollapsedCommand = (options: ToggleCollapsedOptions = {}): Command => {
  const { collapsed, isToggleable = defaultIsToggleable } = options
  return fromSync((state, dispatch) => {
    const { $from } = state.selection
    for (let depth = $from.depth; depth >= 0; depth--) {
      const node = $from.node(depth)
      if (isListNode(node) && isToggleable(node)) {
        if (dispatch) {
          const tr = state.tr
          tr.setNodeAttributeUnsafe($from.beforeUnsafe(depth), "collapsed", collapsed ?? !node.attrs.collapsed)
          dispatch(setSafeSelection(tr))
        }
        return true
      }
    }
    return false
  })
}

/**
 * A command that keeps **Backspace** and **Delete** from deleting the
 * hidden content of collapsed lists: when the selection covers some, it
 * expands those lists instead, so that the user sees what they would
 * delete. A select-all (`AllSelection`) is not protected.
 *
 * @since 0.7.0
 * @category commands
 */
export const protectCollapsed: Command = fromSync((state, dispatch) => {
  const { selection, doc } = state
  if (selection instanceof AllSelection) return false
  const tr = state.tr
  let found = false
  doc.nodesBetween(selection.from, selection.to, (_node, pos, parent, index) => {
    if (found && !dispatch) return false
    if (Option.exists(parent, isCollapsedListNode) && index >= 1) {
      found = true
      if (!dispatch) return false
      const $pos = doc.resolveUnsafe(pos)
      tr.setNodeAttributeUnsafe($pos.beforeUnsafe($pos.depth), "collapsed", false)
    }
    return undefined
  })
  if (found) dispatch?.(tr)
  return found
})
