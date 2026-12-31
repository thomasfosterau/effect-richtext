// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import { NodeRange, type ResolvedPos, Slice } from "../Model.ts"
import { type Command, TextSelection, type Transaction } from "../State.ts"
import { ReplaceAroundStep, ReplaceStep, replaceStep, type Step } from "../Transform.ts"
import { fromSync } from "../state/sync-command.ts"
import { atTextblockStart, isListNode, safeLift } from "./utils.ts"

/**
 * A command for a cursor at the start of a block in a list node: in the
 * list's first child it lifts all of the list's content out of it, in
 * its last child it lifts that child.
 *
 * @since 0.7.0
 * @category commands
 */
export const joinListUp: Command = fromSync((state, dispatch, view) => {
  const cursor = atTextblockStart(state, view)
  if (Option.isNone(cursor)) return false
  const $cursor = cursor.value
  const { depth } = $cursor
  if (depth < 2) return false
  const listDepth = depth - 1
  const listNode = $cursor.node(listDepth)
  if (!isListNode(listNode)) return false
  const indexInList = $cursor.index(listDepth)

  if (indexInList === 0) {
    if (dispatch) {
      const tr = state.tr
      const range = new NodeRange($cursor, tr.doc.resolveUnsafe($cursor.end(listDepth)), listDepth)
      if (safeLift(tr, range)) dispatch(tr)
    }
    return true
  }

  if (indexInList === listNode.childCount - 1) {
    if (dispatch) {
      const tr = state.tr
      if (Option.exists($cursor.blockRange(), (range) => safeLift(tr, range))) dispatch(tr)
    }
    return true
  }

  return false
})

// prosemirror-commands' `findCutBefore`.
function findCutBefore($pos: ResolvedPos<any>): Option.Option<ResolvedPos<any>> {
  if (!$pos.parent.type.spec.isolating) {
    for (let index = $pos.depth - 1; index >= 0; index--) {
      if ($pos.index(index) > 0) return Option.some($pos.doc.resolveUnsafe($pos.beforeUnsafe(index + 1)))
      if ($pos.node(index).type.spec.isolating) break
    }
  }
  return Option.none()
}

const hasFrom = (step: Step<any>, pos: number): boolean =>
  (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) && step.from === pos

// prosemirror-commands' `joinTextblocksAround`.
function joinTextblocksAround(
  tr: Transaction<any>,
  $cut: ResolvedPos<any>,
  dispatch?: (tr: Transaction<any>) => void
): boolean {
  let beforeText = $cut.nodeBefore
  let beforePos = $cut.pos - 1
  for (; Option.isSome(beforeText) && !beforeText.value.isTextblock; beforePos--) {
    if (beforeText.value.type.spec.isolating) return false
    beforeText = beforeText.value.lastChild
  }
  let afterText = $cut.nodeAfter
  let afterPos = $cut.pos + 1
  for (; Option.isSome(afterText) && !afterText.value.isTextblock; afterPos++) {
    if (afterText.value.type.spec.isolating) return false
    afterText = afterText.value.firstChild
  }
  if (Option.isNone(beforeText) || Option.isNone(afterText)) return false
  const step = replaceStep(tr.doc, beforePos, afterPos, Slice.empty)
  if (
    Option.isNone(step) ||
    !hasFrom(step.value, beforePos) ||
    (step.value instanceof ReplaceStep && step.value.slice.size >= afterPos - beforePos)
  ) {
    return false
  }
  if (dispatch) {
    tr.stepUnsafe(step.value)
    tr.setSelectionUnsafe(TextSelection.createUnsafe(tr.doc, beforePos))
    dispatch(tr.scrollIntoView())
  }
  return true
}

/**
 * A command for a cursor at the start of a block right after a collapsed
 * list node: it joins the block to the end of the list's first child,
 * skipping the hidden content.
 *
 * @since 0.7.0
 * @category commands
 */
export const joinCollapsedListBackward: Command = fromSync((state, dispatch, view) => {
  const cursor = atTextblockStart(state, view)
  if (Option.isNone(cursor)) return false
  const cut = findCutBefore(cursor.value)
  if (Option.isNone(cut)) return false
  const $cut = cut.value
  const { nodeBefore, nodeAfter } = $cut
  if (
    Option.isNone(nodeBefore) ||
    Option.isNone(nodeAfter) ||
    !isListNode(nodeBefore.value) ||
    !nodeBefore.value.attrs.collapsed ||
    !nodeAfter.value.isBlock
  ) {
    return false
  }
  const tr = state.tr
  const listPos = $cut.pos - nodeBefore.value.nodeSize
  tr.deleteUnsafe($cut.pos, $cut.pos + nodeAfter.value.nodeSize)
  const insert = listPos + 1 + nodeBefore.value.childUnsafe(0).nodeSize
  tr.insertUnsafe(insert, nodeAfter.value)
  const $insert = tr.doc.resolveUnsafe(insert)
  tr.setSelectionUnsafe(TextSelection.near($insert))
  return joinTextblocksAround(tr, $insert, dispatch)
})
