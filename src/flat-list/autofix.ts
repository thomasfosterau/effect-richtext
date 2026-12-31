// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import type { Node } from "../Model.ts"
import type { Transaction } from "../State.ts"
import { canJoin, canSplit } from "../Transform.ts"
import { isHiddenWrapper, isListNode, patchCommand } from "./utils.ts"

// The ranges a transaction changed, mapped to its current document. Each
// call picks up the steps added since the previous one.
function transactionRanges(tr: Transaction<any>): () => Array<number> {
  const ranges: Array<number> = []
  let index = 0
  return () => {
    for (; index < tr.mapping.maps.length; index++) {
      const map = tr.mapping.maps[index]
      for (let innerIndex = 0; innerIndex < ranges.length; innerIndex++)
        ranges[innerIndex] = map.map(ranges[innerIndex])
      map.forEach((_oldStart, _oldEnd, newStart, newEnd) => ranges.push(newStart, newEnd))
    }
    return ranges
  }
}

type Prediction = (before: Node<any, any>, after: Node<any, any>, parent: Node<any, any>, index: number) => boolean

// The node boundaries around `positions` where `prediction` holds, last first.
function findBoundaries(
  positions: ReadonlyArray<number>,
  doc: Node<any>,
  prediction: Prediction
): ReadonlyArray<number> {
  const boundaries = new Set<number>()
  const joinable: Array<number> = []
  for (const pos of positions) {
    const $pos = doc.resolveUnsafe(pos)
    for (let depth = $pos.depth; depth >= 0; depth--) {
      const boundary = $pos.beforeUnsafe(depth + 1)
      if (boundaries.has(boundary)) break
      boundaries.add(boundary)
      const index = $pos.index(depth)
      const parent = $pos.node(depth)
      const before = parent.maybeChild(index - 1)
      const after = parent.maybeChild(index)
      if (Option.isSome(before) && Option.isSome(after) && prediction(before.value, after.value, parent, index)) {
        joinable.push(boundary)
      }
    }
  }
  return Array.sort(joinable, Order.flip(Order.Number))
}

const isListJoinable: Prediction = (before, after) => isListNode(before) && isHiddenWrapper(after)

const isListSplitable: Prediction = (before, after, parent, index) =>
  index === 1 && isListNode(parent) && isListNode(before) && !isListNode(after)

function fixList(tr: Transaction<any>): Transaction<any> {
  const ranges = transactionRanges(tr)
  for (const pos of findBoundaries(ranges(), tr.doc, isListJoinable)) {
    if (canJoin(tr.doc, pos)) tr.joinUnsafe(pos)
  }
  for (const pos of findBoundaries(ranges(), tr.doc, isListSplitable)) {
    if (canSplit(tr.doc, pos)) tr.splitUnsafe(pos)
  }
  return tr
}

/**
 * Wrap a command so that the transactions it dispatches keep lists well
 * formed: a list node whose first child is a list node joins the list
 * before it, and a list node whose first child is followed by a list node
 * where a non-list block ends it is split.
 *
 * @internal
 */
export const withAutoFixList = patchCommand(fixList)
