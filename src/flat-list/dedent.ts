// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import { Fragment, NodeRange, Slice } from "../Model.ts"
import type { Command, Transaction } from "../State.ts"
import { ReplaceAroundStep } from "../Transform.ts"
import { fromSync } from "../state/sync-command.ts"
import { withAutoFixList } from "./autofix.ts"
import { withVisibleSelection } from "./selection.ts"
import {
  commandPositions,
  splitRangeAt,
  atEndBlockBoundary,
  atStartBlockBoundary,
  findListsRange,
  getListType,
  isListNode,
  isListsRange,
  mapPos,
  newListAttributes,
  safeLift,
  zoomInRange
} from "./utils.ts"

/**
 * Options for `createDedentListCommand`.
 *
 * @since 0.7.0
 * @category models
 */
export interface DedentListOptions {
  /** The start of the range to dedent. Defaults to the selection's `from`. */
  readonly from?: number
  /** The end of the range to dedent. Defaults to the selection's `to`. */
  readonly to?: number
  /**
   * Never leave a list node whose first child is a list node (a list
   * node with a hidden marker): the blocks after the dedented block move
   * one level up with it rather than keep their depth in such a node, so
   * that no block is more than one level deeper than the block before
   * it. Defaults to `false`.
   */
  readonly strict?: boolean
}

/**
 * A command that decreases the indentation of the selected list nodes.
 * Expands a collapsed list the selection ends in.
 *
 * @since 0.7.0
 * @category commands
 */
export const createDedentListCommand = (options?: DedentListOptions): Command =>
  withVisibleSelection(
    withAutoFixList(
      fromSync((state, dispatch) => {
        const tr = state.tr
        const [$from, $to] = commandPositions(tr, options)
        const range = findListsRange($from, $to)
        if (Option.isNone(range)) return false
        if (dedentRange(range.value, tr, options?.strict ?? false)) {
          dispatch?.(tr)
          return true
        }
        return false
      })
    )
  )

function dedentRange(
  range: NodeRange<any>,
  tr: Transaction<any>,
  strict: boolean,
  startBoundary?: boolean,
  endBoundary?: boolean
): boolean {
  const { depth, $from, $to } = range

  if (!(startBoundary || atStartBlockBoundary($from, depth + 1))) {
    const { startIndex, endIndex } = range
    return endIndex - startIndex === 1
      ? Option.exists(zoomInRange(range), (inner) => dedentRange(inner, tr, strict))
      : splitAndDedentRange(range, tr, strict, startIndex + 1)
  }

  if (!(endBoundary || atEndBlockBoundary($to, depth + 1))) {
    fixEndBoundary(range, tr, strict)
    const endOfParent = $to.end(depth)
    const fixed = new NodeRange(tr.doc.resolveUnsafe($from.pos), tr.doc.resolveUnsafe(endOfParent), depth)
    return dedentRange(fixed, tr, strict, undefined, true)
  }

  if (range.startIndex === 0 && range.endIndex === range.parent.childCount && isListNode(range.parent)) {
    return dedentNodeRange(new NodeRange($from, $to, depth - 1), tr, strict)
  }

  return dedentNodeRange(range, tr, strict)
}

// Split a range in two and dedent the parts separately.
function splitAndDedentRange(
  range: NodeRange<any>,
  tr: Transaction<any>,
  strict: boolean,
  splitIndex: number
): boolean {
  const { depth } = range
  const split = splitRangeAt(range, tr, splitIndex)
  if (Option.isNone(split)) return false
  const [range1, getRange2] = split.value

  dedentRange(range1, tr, strict, undefined, true)

  const range2 = getRange2()
  if (Option.isSome(range2) && range2.value.depth >= depth) {
    dedentRange(new NodeRange(range2.value.$from, range2.value.$to, depth), tr, strict, true, undefined)
  }
  return true
}

/** @internal */
export function dedentNodeRange(range: NodeRange<any>, tr: Transaction<any>, strict: boolean): boolean {
  if (!isListNode(range.parent) && isListsRange(range)) return dedentOutOfList(tr, range)
  return safeLiftRange(tr, range, strict)
}

function safeLiftRange(tr: Transaction<any>, range: NodeRange<any>, strict: boolean): boolean {
  if (strict && planTrailingSiblings(range) === TrailingSiblings.Hide) {
    // Lift the trailing siblings with the range, so that they move one
    // level up rather than keep their depth in a hidden wrapper.
    const endOfParent = range.$to.end(range.depth)
    return safeLift(tr, new NodeRange(range.$from, tr.doc.resolveUnsafe(endOfParent), range.depth))
  }
  if (moveRangeSiblings(tr, range)) {
    range = new NodeRange(tr.doc.resolveUnsafe(range.$from.pos), tr.doc.resolveUnsafe(range.$to.pos), range.depth)
  }
  return safeLift(tr, range)
}

// What happens to the siblings after a range when the range is lifted
// out of its parent list node.
const TrailingSiblings = {
  // There are none.
  None: 0,
  // They become children of the range's last item.
  Append: 1,
  // They are wrapped in a new list node, which shows a marker.
  Wrap: 2,
  // As `Wrap`, but the new node hides its marker, as it starts with a list node.
  Hide: 3
} as const

type TrailingSiblings = (typeof TrailingSiblings)[keyof typeof TrailingSiblings]

function planTrailingSiblings(range: NodeRange<any>): TrailingSiblings {
  const { $to, depth, end, parent, endIndex } = range
  if (end >= $to.end(depth)) return TrailingSiblings.None
  const lastChild = parent.maybeChild(endIndex - 1)
  if (Option.isNone(lastChild)) return TrailingSiblings.None
  const last = lastChild.value
  if (last.canReplace(last.childCount, last.childCount, parent.content, endIndex, parent.childCount)) {
    return TrailingSiblings.Append
  }
  return isListNode(parent.childUnsafe(endIndex)) ? TrailingSiblings.Hide : TrailingSiblings.Wrap
}

function moveRangeSiblings(tr: Transaction<any>, range: NodeRange<any>): boolean {
  const plan = planTrailingSiblings(range)
  if (plan === TrailingSiblings.None) return false
  const listType = getListType(tr.doc.type.schema)
  const { $to, depth, end } = range
  const endOfParent = $to.end(depth)
  const wrapper = Fragment.from(listType.createUnsafe(newListAttributes(range)))
  tr.stepUnsafe(
    plan === TrailingSiblings.Append
      ? new ReplaceAroundStep(end - 1, endOfParent, end, endOfParent, new Slice(wrapper, 1, 0), 0, true)
      : new ReplaceAroundStep(end, endOfParent, end, endOfParent, new Slice(wrapper, 0, 0), 1, true)
  )
  return true
}

function fixEndBoundary(range: NodeRange<any>, tr: Transaction<any>, strict: boolean): void {
  if (range.endIndex - range.startIndex >= 2) {
    range = new NodeRange(
      range.$to.doc.resolveUnsafe(range.$to.posAtIndex(range.endIndex - 1, range.depth)),
      range.$to,
      range.depth
    )
  }
  const contentRange = zoomInRange(range)
  if (Option.isSome(contentRange)) {
    fixEndBoundary(contentRange.value, tr, strict)
    range = new NodeRange(tr.doc.resolveUnsafe(range.$from.pos), tr.doc.resolveUnsafe(range.$to.pos), range.depth)
  }
  // In strict mode the trailing siblings stay in the outer item being
  // lifted, so that they move one level up with it.
  if (strict && planTrailingSiblings(range) === TrailingSiblings.Hide) return
  moveRangeSiblings(tr, range)
}

/** @internal */
export function dedentOutOfList(tr: Transaction<any>, range: NodeRange<any>): boolean {
  const { startIndex, endIndex, parent } = range
  const getRangeStart = mapPos(tr, range.start)
  const getRangeEnd = mapPos(tr, range.end)

  // Merge the list nodes into one.
  for (let end = getRangeEnd(), index = endIndex - 1; index > startIndex; index--) {
    end -= parent.childUnsafe(index).nodeSize
    tr.deleteUnsafe(end - 1, end + 1)
  }

  const $start = tr.doc.resolveUnsafe(getRangeStart())
  const listNode = $start.nodeAfter
  if (Option.isNone(listNode)) return false

  const start = range.start
  const end = start + listNode.value.nodeSize
  if (getRangeEnd() !== end) return false
  if (!$start.parent.canReplace(startIndex, startIndex + 1, Fragment.from(listNode.value))) return false

  tr.stepUnsafe(new ReplaceAroundStep(start, end, start + 1, end - 1, new Slice(Fragment.empty, 0, 0), 0, true))
  return true
}
