// Ported from prosemirror-changeset 2.5.0 (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"

/**
 * A stretch of deleted or inserted content, and the data of the change
 * that deleted or inserted it.
 *
 * @since 0.12.0
 * @category models
 */
export interface Span<out D> {
  readonly length: number
  readonly data: D
}

/**
 * A range of the first document that was replaced, and what replaced it in
 * the current one.
 *
 * @since 0.12.0
 * @category models
 */
export interface Change<out D> {
  /** The replaced range, in the first document. */
  readonly fromA: number
  readonly toA: number
  /** The range that replaced it, in the current document. */
  readonly fromB: number
  readonly toB: number
  /** Who or what deleted the content between `fromA` and `toA`. */
  readonly deleted: ReadonlyArray<Span<D>>
  /** Who or what inserted the content between `fromB` and `toB`. */
  readonly inserted: ReadonlyArray<Span<D>>
}

const Position = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

const lengthOf = (spans: ReadonlyArray<Span<unknown>>): number => spans.reduce((sum, { length }) => sum + length, 0)

/**
 * A schema for changes as stored in JSON, given one for their data. A
 * change is plain data, so with JSON data it encodes to itself.
 *
 * @since 0.12.0
 * @category schemas
 */
export const ChangeJSON = <D, Encoded>(data: Schema.Codec<D, Encoded>) => {
  const spans = Schema.Array(Schema.Struct({ length: Position, data }))
  return Schema.Struct({
    fromA: Position,
    toA: Position,
    fromB: Position,
    toB: Position,
    deleted: spans,
    inserted: spans
  }).check(
    Schema.makeFilter(
      (change) =>
        (lengthOf(change.deleted) === change.toA - change.fromA &&
          lengthOf(change.inserted) === change.toB - change.fromB) ||
        "the lengths of a change's spans to add up to its ranges"
    )
  )
}

/**
 * Combine the data of two spans that meet, or keep them apart.
 *
 * @since 0.12.0
 * @category models
 */
export type Combine<D> = (a: D, b: D) => Option.Option<D>

/** @internal */
export const combineSame = <D>(left: D, right: D): Option.Option<D> =>
  left === right ? Option.some(left) : Option.none()

/** @internal */
export const spanOf = <D>(length: number, data: D): ReadonlyArray<Span<D>> => (length === 0 ? [] : [{ length, data }])

const sliceSpans = <D>(spans: ReadonlyArray<Span<D>>, from: number, to: number): ReadonlyArray<Span<D>> => {
  const result: Array<Span<D>> = []
  let start = 0
  for (const span of spans) {
    const length = Math.min(to, start + span.length) - Math.max(from, start)
    if (length > 0) result.push(length === span.length ? span : { length, data: span.data })
    start += span.length
  }
  return result
}

/** @internal */
export const joinSpans = <D>(
  firstSpans: ReadonlyArray<Span<D>>,
  secondSpans: ReadonlyArray<Span<D>>,
  combine: Combine<D>
): ReadonlyArray<Span<D>> => {
  const last = firstSpans.at(-1)
  const first = secondSpans.at(0)
  if (!last || !first) return last ? firstSpans : secondSpans
  return Option.match(combine(last.data, first.data), {
    onNone: () => [...firstSpans, ...secondSpans],
    onSome: (data) => [
      ...firstSpans.slice(0, -1),
      { length: last.length + first.length, data },
      ...secondSpans.slice(1)
    ]
  })
}

/**
 * Part of a change, given offsets into its two ranges.
 *
 * @internal
 */
export const sliceChange = <D>(
  change: Change<D>,
  startA: number,
  endA: number,
  startB: number,
  endB: number
): Change<D> => ({
  fromA: change.fromA + startA,
  toA: change.fromA + endA,
  fromB: change.fromB + startB,
  toB: change.fromB + endB,
  deleted: sliceSpans(change.deleted, startA, endA),
  inserted: sliceSpans(change.inserted, startB, endB)
})

// How far the changes before index `i` move what follows them.
const shiftBefore = (changes: ReadonlyArray<Change<unknown>>, index: number): number =>
  index === 0 ? 0 : changes[index - 1].toB - changes[index - 1].toA

interface Merged<D> {
  readonly change: Change<D>
  readonly nextX: number
  readonly nextY: number
}

// Merge the changes from `startX` and `startY` on that touch each other,
// and return the indexes of the ones after them. Deletions from the old set
// and insertions from the new are kept. What only `x` covers of the
// document in the middle was inserted by `x`, and what only `y` covers was
// deleted by `y`.
// fallow-ignore-next-line complexity -- ported as is, one loop over both sets
const mergeTouching = <D>(
  firstChanges: ReadonlyArray<Change<D>>,
  secondChanges: ReadonlyArray<Change<D>>,
  startX: number,
  startY: number,
  combine: Combine<D>
): Merged<D> => {
  const fromA = Math.min(firstChanges[startX].fromA, secondChanges[startY].fromA - shiftBefore(firstChanges, startX))
  const fromB = Math.min(secondChanges[startY].fromB, firstChanges[startX].fromB + shiftBefore(secondChanges, startY))
  let deleted: ReadonlyArray<Span<D>> = []
  let inserted: ReadonlyArray<Span<D>> = []
  let nextX = startX
  let nextY = startY
  // Whether the current change of each set has been added.
  let isAddedX = false
  let isAddedY = false
  let pos = Math.min(firstChanges[startX].fromB, secondChanges[startY].fromA)
  for (;;) {
    const curX = firstChanges.at(nextX)
    const curY = secondChanges.at(nextY)
    const inX = curX !== undefined && pos >= curX.fromB
    const inY = curY !== undefined && pos >= curY.fromA
    if (!inX && !inY) break
    const next = Math.min(
      curX ? (inX ? curX.toB : curX.fromB) : Infinity,
      curY ? (inY ? curY.toA : curY.fromA) : Infinity
    )
    if (inX && !isAddedX) {
      deleted = joinSpans(deleted, curX.deleted, combine)
      isAddedX = true
    }
    if (inX && !inY) {
      inserted = joinSpans(inserted, sliceSpans(curX.inserted, pos - curX.fromB, next - curX.fromB), combine)
    }
    if (inY && !isAddedY) {
      inserted = joinSpans(inserted, curY.inserted, combine)
      isAddedY = true
    }
    if (inY && !inX) {
      deleted = joinSpans(deleted, sliceSpans(curY.deleted, pos - curY.fromA, next - curY.fromA), combine)
    }
    if (inX && next === curX.toB) {
      nextX++
      isAddedX = false
    }
    if (inY && next === curY.toA) {
      nextY++
      isAddedY = false
    }
    pos = next
  }
  const change = { fromA, toA: fromA + lengthOf(deleted), fromB, toB: fromB + lengthOf(inserted), deleted, inserted }
  return { change, nextX, nextY }
}

/**
 * Merge two sets of changes, where `secondChanges` starts from the document `firstChanges` ends
 * with, into one from the start of `firstChanges` to the end of `secondChanges`.
 *
 * @internal
 */
export const mergeChanges = <D>(
  firstChanges: ReadonlyArray<Change<D>>,
  secondChanges: ReadonlyArray<Change<D>>,
  combine: Combine<D>
): ReadonlyArray<Change<D>> => {
  const result: Array<Change<D>> = []
  let indexX = 0
  let indexY = 0
  while (indexX < firstChanges.length && indexY < secondChanges.length) {
    const curX = firstChanges[indexX]
    const curY = secondChanges[indexY]
    if (curX.toB < curY.fromA) {
      result.push(moveB(curX, shiftBefore(secondChanges, indexY)))
      indexX++
    } else if (curY.toA < curX.fromB) {
      result.push(moveA(curY, -shiftBefore(firstChanges, indexX)))
      indexY++
    } else {
      const { change, nextX, nextY } = mergeTouching(firstChanges, secondChanges, indexX, indexY, combine)
      if (change.fromA < change.toA || change.fromB < change.toB) result.push(change)
      indexX = nextX
      indexY = nextY
    }
  }
  const shiftX = shiftBefore(secondChanges, indexY)
  const shiftY = -shiftBefore(firstChanges, indexX)
  return [
    ...result,
    ...firstChanges.slice(indexX).map((change) => moveB(change, shiftX)),
    ...secondChanges.slice(indexY).map((change) => moveA(change, shiftY))
  ]
}

const moveA = <D>(change: Change<D>, by: number): Change<D> =>
  by === 0 ? change : { ...change, fromA: change.fromA + by, toA: change.toA + by }

const moveB = <D>(change: Change<D>, by: number): Change<D> =>
  by === 0 ? change : { ...change, fromB: change.fromB + by, toB: change.toB + by }

/**
 * Merge changes made one after another, pair by pair.
 *
 * @internal
 */
export const mergeAll = <D>(
  sets: ReadonlyArray<ReadonlyArray<Change<D>>>,
  combine: Combine<D>
): ReadonlyArray<Change<D>> => {
  if (sets.length < 2) return Array.flatten(sets)
  const [first, second] = Array.splitAt(sets, sets.length >> 1)
  return mergeChanges(mergeAll(first, combine), mergeAll(second, combine), combine)
}
