// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import type { Command, Transaction } from "../State.ts"
import { fromSync } from "../state/sync-command.ts"
import { withAutoFixList } from "./autofix.ts"
import { findListsRange, isListNode, safeLift } from "./utils.ts"

/**
 * A command that moves the selected list nodes up or down past their
 * sibling, leaving their parent list when they are already at its edge.
 *
 * @since 0.7.0
 * @category commands
 */
export const createMoveListCommand = (direction: "up" | "down"): Command =>
  withAutoFixList(
    fromSync((state, dispatch) => {
      const tr = state.tr
      if (doMoveList(tr, direction, true, !!dispatch)) {
        dispatch?.(tr)
        return true
      }
      return false
    })
  )

function doMoveList(tr: Transaction<any>, direction: "up" | "down", canDedent: boolean, dispatch: boolean): boolean {
  const { $from, $to } = tr.selection
  const found = findListsRange($from, $to)
  if (Option.isNone(found)) return false
  const range = found.value
  const { parent, depth, startIndex, endIndex } = range
  const content = parent.content
  const dedent = () =>
    canDedent && isListNode(parent) && safeLift(tr, range) && doMoveList(tr, direction, false, dispatch)

  if (direction === "up") {
    if (!(startIndex >= 2 || (startIndex === 1 && isListNode(parent.childUnsafe(0))))) return dedent()
    const before = content.cutByIndex(startIndex - 1, startIndex)
    const selected = content.cutByIndex(startIndex, endIndex)
    if (!parent.canReplace(startIndex - 1, endIndex, selected.append(before))) return false
    if (dispatch) {
      tr.insertUnsafe($from.posAtIndex(endIndex, depth), before)
      tr.deleteUnsafe($from.posAtIndex(startIndex - 1, depth), $from.posAtIndex(startIndex, depth))
    }
    return true
  }

  if (endIndex >= parent.childCount) return dedent()
  const selected = content.cutByIndex(startIndex, endIndex)
  const after = content.cutByIndex(endIndex, endIndex + 1)
  if (!parent.canReplace(startIndex, endIndex + 1, after.append(selected))) return false
  if (dispatch) {
    tr.deleteUnsafe($from.posAtIndex(endIndex, depth), $from.posAtIndex(endIndex + 1, depth))
    tr.insertUnsafe($from.posAtIndex(startIndex, depth), after)
  }
  return true
}
