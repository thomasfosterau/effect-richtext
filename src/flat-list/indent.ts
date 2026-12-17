// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import { type Attrs, Fragment, type NodeRange, Slice } from "../Model.ts"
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
  inCollapsedList,
  isListNode,
  zoomInRange
} from "./utils.ts"

/**
 * Options for `createIndentListCommand`.
 *
 * @since 0.7.0
 * @category models
 */
export interface IndentListOptions {
  /** The start of the range to indent. Defaults to the selection's `from`. */
  readonly from?: number
  /** The end of the range to indent. Defaults to the selection's `to`. */
  readonly to?: number
  /**
   * Never leave a list node whose first child is a list node (a list
   * node with a hidden marker): don't indent a block that has no list
   * before it to move into, so that no block is more than one level
   * deeper than the block before it. Defaults to `false`.
   */
  readonly strict?: boolean
}

/**
 * A command that increases the indentation of the selected list nodes,
 * moving them into the list node before them (or wrapping them in a new
 * one, where that adds no visible marker). Expands a collapsed list the
 * selection ends in.
 *
 * @since 0.7.0
 * @category commands
 */
export const createIndentListCommand = (options?: IndentListOptions): Command =>
  withVisibleSelection(
    withAutoFixList(
      fromSync((state, dispatch) => {
        const tr = state.tr
        const [$from, $to] = commandPositions(tr, options)
        const range = Option.orElse(findListsRange($from, $to), () => $from.blockRange($to))
        if (Option.isNone(range)) return false
        if (indentRange(range.value, tr, options?.strict ?? false)) {
          dispatch?.(tr)
          return true
        }
        return false
      })
    )
  )

function indentRange(
  range: NodeRange<any>,
  tr: Transaction<any>,
  strict: boolean,
  startBoundary?: boolean,
  endBoundary?: boolean
): boolean {
  const { depth, $from, $to } = range
  const { startIndex, endIndex } = range

  if (!(startBoundary || atStartBlockBoundary($from, depth + 1))) {
    return endIndex - startIndex === 1
      ? Option.exists(zoomInRange(range), (inner) => indentRange(inner, tr, strict))
      : splitAndIndentRange(range, tr, strict, startIndex + 1)
  }

  if (!(endBoundary || atEndBlockBoundary($to, depth + 1)) && !inCollapsedList($to)) {
    return endIndex - startIndex === 1
      ? Option.exists(zoomInRange(range), (inner) => indentRange(inner, tr, strict))
      : splitAndIndentRange(range, tr, strict, endIndex - 1)
  }

  return indentNodeRange(range, tr, strict)
}

// Split a range in two and indent the parts separately.
function splitAndIndentRange(
  range: NodeRange<any>,
  tr: Transaction<any>,
  strict: boolean,
  splitIndex: number
): boolean {
  const split = splitRangeAt(range, tr, splitIndex)
  if (Option.isNone(split)) return false
  const [range1, getRange2] = split.value

  const ok1 = indentRange(range1, tr, strict, undefined, true)
  // In strict mode the whole selection must indent; the caller drops `tr` on `false`.
  if (strict && !ok1) return false

  const range2 = getRange2()
  if (Option.isSome(range2)) {
    const ok2 = indentRange(range2.value, tr, strict, true, undefined)
    if (strict && !ok2) return false
  }
  return true
}

// Indent a block range. In strict mode, `false` means no step was added.
function indentNodeRange(range: NodeRange<any>, tr: Transaction<any>, strict: boolean): boolean {
  const listType = getListType(tr.doc.type.schema)
  const { parent, startIndex, start, end } = range
  const prevChild = startIndex >= 1 ? parent.maybeChild(startIndex - 1) : Option.none()

  // Move the range into the list node before it.
  if (Option.isSome(prevChild) && isListNode(prevChild.value)) {
    // The slice's open start joins `prevChild`, so its attributes are
    // never used; `prevChild`'s are valid without any defaults.
    tr.stepUnsafe(
      new ReplaceAroundStep(
        start - 1,
        end,
        start,
        end,
        new Slice(Fragment.from(listType.createUnsafe(prevChild.value.attrs)), 1, 0),
        0,
        true
      )
    )
    return true
  }

  // Wrap the range in a new list node, where that adds no visible marker.
  const isParentListNode = isListNode(parent)
  const isFirstChildListNode = isListNode(parent.maybeChild(startIndex))
  if ((startIndex === 0 && isParentListNode) || isFirstChildListNode) {
    if (strict && !willWrapperBeJoined(range, isFirstChildListNode)) return false
    const listAttrs: Attrs | undefined = isFirstChildListNode
      ? parent.childUnsafe(startIndex).attrs
      : isParentListNode
        ? parent.attrs
        : undefined
    tr.stepUnsafe(
      new ReplaceAroundStep(
        start,
        end,
        start,
        end,
        new Slice(Fragment.from(listType.createUnsafe(listAttrs)), 0, 0),
        1,
        true
      )
    )
    return true
  }

  return false
}

// The wrap branch of `indentNodeRange` leaves a list node with a hidden
// marker, which `withAutoFixList` joins into the node before it when that
// is a list node. Whether that join will happen.
function willWrapperBeJoined(range: NodeRange<any>, isFirstChildListNode: boolean): boolean {
  const { $from, depth, parent, startIndex } = range
  const [container, index] = isFirstChildListNode
    ? [parent, startIndex]
    : [$from.node(depth - 1), $from.index(depth - 1)]
  return index >= 1 && isListNode(container.maybeChild(index - 1))
}
