// Ported from prosemirror-changeset 2.5.0 (MIT, Marijn Haverbeke and others)
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as S from "effect/Schema"

/**
 * A stretch of deleted or inserted content, and the data of the change
 * that deleted or inserted it.
 *
 * @since 0.11.0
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
 * @since 0.11.0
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

const Position = S.Int.check(S.isGreaterThanOrEqualTo(0))

const lengthOf = (spans: ReadonlyArray<Span<unknown>>): number => spans.reduce((sum, { length }) => sum + length, 0)

/**
 * A schema for changes as stored in JSON, given one for their data. A
 * change is plain data, so with JSON data it encodes to itself.
 *
 * @since 0.11.0
 * @category schemas
 */
export const ChangeJSON = <D, Encoded>(data: S.Codec<D, Encoded>) => {
  const spans = S.Array(S.Struct({ length: Position, data }))
  return S.Struct({
    fromA: Position,
    toA: Position,
    fromB: Position,
    toB: Position,
    deleted: spans,
    inserted: spans
  }).check(
    S.makeFilter(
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
 * @since 0.11.0
 * @category models
 */
export type Combine<D> = (a: D, b: D) => Option.Option<D>

/** @internal */
export const combineSame = <D>(a: D, b: D): Option.Option<D> => (a === b ? Option.some(a) : Option.none())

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
  a: ReadonlyArray<Span<D>>,
  b: ReadonlyArray<Span<D>>,
  combine: Combine<D>
): ReadonlyArray<Span<D>> => {
  const last = a.at(-1)
  const first = b.at(0)
  if (!last || !first) return last ? a : b
  return Option.match(combine(last.data, first.data), {
    onNone: () => [...a, ...b],
    onSome: (data) => [...a.slice(0, -1), { length: last.length + first.length, data }, ...b.slice(1)]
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
const shiftBefore = (changes: ReadonlyArray<Change<unknown>>, i: number): number =>
  i === 0 ? 0 : changes[i - 1].toB - changes[i - 1].toA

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
  x: ReadonlyArray<Change<D>>,
  y: ReadonlyArray<Change<D>>,
  startX: number,
  startY: number,
  combine: Combine<D>
): Merged<D> => {
  const fromA = Math.min(x[startX].fromA, y[startY].fromA - shiftBefore(x, startX))
  const fromB = Math.min(y[startY].fromB, x[startX].fromB + shiftBefore(y, startY))
  let deleted: ReadonlyArray<Span<D>> = []
  let inserted: ReadonlyArray<Span<D>> = []
  let nextX = startX
  let nextY = startY
  // Whether the current change of each set has been added.
  let isAddedX = false
  let isAddedY = false
  let pos = Math.min(x[startX].fromB, y[startY].fromA)
  for (;;) {
    const curX = x.at(nextX)
    const curY = y.at(nextY)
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
 * Merge two sets of changes, where `y` starts from the document `x` ends
 * with, into one from the start of `x` to the end of `y`.
 *
 * @internal
 */
export const mergeChanges = <D>(
  x: ReadonlyArray<Change<D>>,
  y: ReadonlyArray<Change<D>>,
  combine: Combine<D>
): ReadonlyArray<Change<D>> => {
  const result: Array<Change<D>> = []
  let indexX = 0
  let indexY = 0
  while (indexX < x.length && indexY < y.length) {
    const curX = x[indexX]
    const curY = y[indexY]
    if (curX.toB < curY.fromA) {
      result.push(moveB(curX, shiftBefore(y, indexY)))
      indexX++
    } else if (curY.toA < curX.fromB) {
      result.push(moveA(curY, -shiftBefore(x, indexX)))
      indexY++
    } else {
      const { change, nextX, nextY } = mergeTouching(x, y, indexX, indexY, combine)
      if (change.fromA < change.toA || change.fromB < change.toB) result.push(change)
      indexX = nextX
      indexY = nextY
    }
  }
  const shiftX = shiftBefore(y, indexY)
  const shiftY = -shiftBefore(x, indexX)
  return [
    ...result,
    ...x.slice(indexX).map((change) => moveB(change, shiftX)),
    ...y.slice(indexY).map((change) => moveA(change, shiftY))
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
  if (sets.length < 2) return Arr.flatten(sets)
  const [first, second] = Arr.splitAt(sets, sets.length >> 1)
  return mergeChanges(mergeAll(first, combine), mergeAll(second, combine), combine)
}
