// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import type { ResolvedPos } from "../Model.ts"
import { type Selection, TextSelection, type Transaction } from "../State.ts"
import { isCollapsedListNode, patchCommand, setListAttributes } from "./utils.ts"

function moveOutOfCollapsed($pos: ResolvedPos<any>, minDepth: number): Option.Option<Selection<any>> {
  for (let depth = minDepth; depth <= $pos.depth; depth++) {
    if (isCollapsedListNode($pos.node(depth)) && $pos.index(depth) >= 1) {
      const $before = $pos.doc.resolveUnsafe($pos.posAtIndex(1, depth))
      return Option.some(TextSelection.near($before, -1))
    }
  }
  return Option.none()
}

/**
 * When an end of the transaction's selection is in the hidden content of
 * a collapsed list node, move it out, to the end of the list's first
 * child.
 *
 * @since 0.7.0
 * @category utils
 */
export const setSafeSelection = <T extends Transaction<any>>(tr: T): T => {
  const { $from, $to, to } = tr.selection
  const selection = Option.orElse(moveOutOfCollapsed($from, 0), () => moveOutOfCollapsed($to, $from.sharedDepth(to)))
  if (Option.isSome(selection)) tr.setSelectionUnsafe(selection.value)
  return tr
}

/** @internal */
export const withSafeSelection = patchCommand(setSafeSelection)

/**
 * A selection whose ends are both outside the hidden content of
 * collapsed list nodes.
 *
 * @since 0.7.0
 * @category utils
 */
export const getSafeSelection = (selection: Selection<any>): Selection<any> => {
  const { $anchor, $head } = selection
  const anchor = moveOutOfCollapsed($anchor, 0)
  if (selection.empty) return Option.getOrElse(anchor, () => selection)
  const head = moveOutOfCollapsed($head, Option.isSome(anchor) ? 0 : $anchor.sharedDepth($head.pos))
  if (Option.isNone(anchor) && Option.isNone(head)) return selection
  return TextSelection.between(
    Option.match(anchor, { onNone: () => $anchor, onSome: (sel) => sel.$head }),
    Option.match(head, { onNone: () => $head, onSome: (sel) => sel.$head })
  )
}

function collapsedPosition($pos: ResolvedPos<any>, minDepth: number): Option.Option<number> {
  for (let depth = minDepth; depth <= $pos.depth; depth++) {
    if (isCollapsedListNode($pos.node(depth)) && $pos.index(depth) >= 1) return Option.some($pos.beforeUnsafe(depth))
  }
  return Option.none()
}

/**
 * When an end of the transaction's selection is in the hidden content of
 * a collapsed list node, expand that node.
 *
 * @internal
 */
export const setVisibleSelection = (tr: Transaction<any>): Transaction<any> => {
  const { $from, $to, to } = tr.selection
  const pos = Option.orElse(collapsedPosition($from, 0), () => collapsedPosition($to, $from.sharedDepth(to)))
  if (Option.isSome(pos)) setListAttributes(tr, pos.value, { collapsed: false })
  return tr
}

/** @internal */
export const withVisibleSelection = patchCommand(setVisibleSelection)
