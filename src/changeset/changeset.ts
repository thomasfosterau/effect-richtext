// Ported from prosemirror-changeset 2.5.0 (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { AnySchema, Node } from "../Model.ts"
import type { StepMap } from "../Transform.ts"
import { diffTokens, minUnchanged, type TokenEncoder, tokensBetween } from "../transform/token_diff.ts"
import {
  type Change,
  type Combine,
  combineSame,
  mergeAll,
  mergeChanges,
  sliceChange,
  type Span,
  spanOf
} from "./change.ts"

/**
 * Options for `make`.
 *
 * @since 0.12.0
 * @category models
 */
export interface ChangesetOptions<D> {
  /**
   * Combine the data of two spans that meet into one, or return `None` to
   * keep them apart. By default data is combined when it is the same value
   * (`===`); give a comparison of your own when it is an object.
   */
  readonly combine?: Combine<D>
  /**
   * How to tell whether replaced content is the same as before. By default
   * nodes are compared by type and text by character, ignoring attributes
   * and marks.
   */
  readonly tokenEncoder?: TokenEncoder<any>
  /**
   * How many insertions and deletions to look for in a replaced range
   * before counting all of it as changed. The time that takes grows with
   * the square of this. Defaults to 2500.
   */
  readonly maxDiffSize?: number
  /** Changes stored earlier, to carry on from. */
  readonly changes?: ReadonlyArray<Change<D>>
}

interface Config<D> {
  readonly combine: Combine<D>
  readonly encoder: TokenEncoder<any>
  readonly maxDiffSize: number
}

const defaultEncoder: TokenEncoder<number | string> = {
  encodeCharacter: (char) => char,
  encodeNodeStart: (node) => node.type.name,
  encodeNodeEnd: (node) => `/${node.type.name}`,
  compareTokens: (left, right) => left === right
}

/**
 * Drop what the two ranges of a change have in common, splitting it where
 * enough is unchanged.
 *
 * @internal
 */
export const diffChange = <D>(
  docA: Node<any>,
  docB: Node<any>,
  change: Change<D>,
  encoder: TokenEncoder<any> = defaultEncoder,
  maxSize = 2500
): ReadonlyArray<Change<D>> =>
  diffTokens(
    tokensBetween(docA.content, encoder, change.fromA, change.toA),
    tokensBetween(docB.content, encoder, change.fromB, change.toB),
    encoder.compareTokens,
    { maxSize, maxLength: maxSize, minUnchanged }
  ).map(({ fromA, fromB, toA, toB }) => sliceChange(change, fromA, toA, fromB, toB))

// The changes of a step map, each starting from the document the one
// before it ends with.
const changesOf = <D>(map: StepMap, data: D): ReadonlyArray<ReadonlyArray<Change<D>>> => {
  const changes: Array<ReadonlyArray<Change<D>>> = []
  let shift = 0
  map.forEach((fromA, toA, fromB, toB) => {
    const deleted = spanOf(toA - fromA, data)
    const inserted = spanOf(toB - fromB, data)
    changes.push([{ fromA: fromA + shift, toA: toA + shift, fromB, toB, deleted, inserted }])
    shift += toB - fromB - (toA - fromA)
  })
  return changes
}

/**
 * The changes made to a document since some point, as a flat list of
 * replaced ranges, with data (an author, a time) for each stretch of
 * deleted and inserted content. A change that is undone drops out. Create
 * one with `make`; it is immutable.
 *
 * @since 0.12.0
 * @category models
 */
export class Changeset<D, Sc extends AnySchema = AnySchema> {
  /** @internal */
  constructor(
    /** The document the changes start from. */
    readonly startDoc: Node<Sc>,
    /** The replaced ranges, in order. */
    readonly changes: ReadonlyArray<Change<D>>,
    private readonly config: Config<D>
  ) {}

  /**
   * Add the changes of some steps, given their maps (`tr.mapping.maps`)
   * and the document they end with (`tr.doc`), with data to tell them
   * apart from others.
   *
   * What replaced content has in common with the original is left out,
   * which looks at each change as it is when steps are added. So adding
   * steps one at a time can give other changes than adding them at once.
   */
  addSteps(newDoc: Node<Sc>, maps: ReadonlyArray<StepMap>, data: D): Changeset<D, Sc> {
    const { combine, encoder, maxDiffSize } = this.config
    const steps = Array.flatMap(maps, (map) => changesOf(map, data))
    if (Array.isReadonlyArrayEmpty(steps)) return this
    const added = mergeAll(steps, combine)
    const changes = Array.flatMap(mergeChanges(this.changes, added, combine), (change) => {
      const isReplacement = change.fromA < change.toA && change.fromB < change.toB
      const isTouched = added.some((range) => range.toB > change.fromB && range.fromB < change.toB)
      return isReplacement && isTouched
        ? diffChange(this.startDoc, newDoc, change, encoder, maxDiffSize)
        : Array.of(change)
    })
    return new Changeset(this.startDoc, changes, this.config)
  }

  /** Change the data of each span. */
  map(transform: (span: Span<D>) => D): Changeset<D, Sc> {
    const mapSpan = (span: Span<D>): Span<D> => ({ length: span.length, data: transform(span) })
    const changes = this.changes.map((change) => ({
      ...change,
      deleted: change.deleted.map(mapSpan),
      inserted: change.inserted.map(mapSpan)
    }))
    return new Changeset(this.startDoc, changes, this.config)
  }

  /**
   * The range of the current document in which `other`, a later version of
   * this changeset, has other changes, for redrawing only that. When steps
   * were added between the two, pass their maps.
   */
  changedRange(
    other: Changeset<D, Sc>,
    maps: ReadonlyArray<StepMap> = []
  ): Option.Option<{ readonly from: number; readonly to: number }> {
    if (other === this) return Option.none()
    const touched = touchedRange(maps)
    const changed = differingRanges(this.changes, other.changes, moveThrough(touched))
    const start = Option.match(touched, { onNone: () => emptyRange, onSome: ({ after }) => after })
    const { from, to } = changed.reduce(
      (all, range) => ({ from: Math.min(all.from, range.from), to: Math.max(all.to, range.to) }),
      start
    )
    return from <= to ? Option.some({ from, to }) : Option.none()
  }
}

/**
 * Start tracking the changes to a document. To carry on from stored
 * changes, pass them with the document they started from.
 *
 * @since 0.12.0
 * @category constructors
 */
export const make = <D, Sc extends AnySchema = AnySchema>(
  doc: Node<Sc>,
  options: ChangesetOptions<D> = {}
): Changeset<D, Sc> =>
  new Changeset(doc, options.changes ?? [], {
    combine: options.combine ?? combineSame,
    encoder: options.tokenEncoder ?? defaultEncoder,
    maxDiffSize: options.maxDiffSize ?? 2500
  })

interface Range {
  readonly from: number
  readonly to: number
}

const emptyRange: Range = { from: Infinity, to: -Infinity }

// Everything some steps replaced, in the document they end with.
const endRange = (maps: ReadonlyArray<StepMap>): Range =>
  maps.reduce((range, map) => {
    let { from, to } = range === emptyRange ? range : { from: map.map(range.from, -1), to: map.map(range.to, 1) }
    map.forEach((_fromA, _toA, start, end) => {
      from = Math.min(from, start)
      to = Math.max(to, end)
    })
    return from <= to ? { from, to } : emptyRange
  }, emptyRange)

interface Touched {
  readonly before: Range
  readonly after: Range
}

const touchedRange = (maps: ReadonlyArray<StepMap>): Option.Option<Touched> => {
  const after = endRange(maps)
  if (after === emptyRange) return Option.none()
  return Option.some({ before: endRange(Array.reverse(maps).map((map) => map.invert())), after })
}

type Move = (pos: number) => number

const moveThrough = (touched: Option.Option<Touched>): Move =>
  Option.match(touched, {
    onNone: () => (pos) => pos,
    onSome:
      ({ after, before }) =>
      (pos) =>
        pos <= before.from ? pos : pos + (after.to - after.from) - (before.to - before.from)
  })

// Where the changes of one set aren't in the other, in the document `b` ends with.
const differingRanges = <D>(
  firstChanges: ReadonlyArray<Change<D>>,
  secondChanges: ReadonlyArray<Change<D>>,
  move: Move
): ReadonlyArray<Range> => {
  const ranges: Array<Range> = []
  let indexA = 0
  let indexB = 0
  while (indexA < firstChanges.length && indexB < secondChanges.length) {
    const changeA = firstChanges[indexA]
    const changeB = secondChanges[indexB]
    const isSame = isSameChange(changeA, changeB, move)
    const isFirstB = move(changeA.fromB) >= changeB.fromB
    if (!isSame) ranges.push(isFirstB ? rangeOf(changeB) : rangeOf(changeA, move))
    if (isSame || isFirstB) indexB++
    if (isSame || !isFirstB) indexA++
  }
  return [
    ...ranges,
    ...firstChanges.slice(indexA).map((change) => rangeOf(change, move)),
    ...secondChanges.slice(indexB).map((change) => rangeOf(change))
  ]
}

const rangeOf = (change: Change<unknown>, move: Move = (pos) => pos): Range => ({
  from: move(change.fromB),
  to: move(change.toB)
})

const isSameChange = <D>(firstChange: Change<D>, secondChange: Change<D>, move: Move): boolean =>
  move(firstChange.fromB) === secondChange.fromB &&
  move(firstChange.toB) === secondChange.toB &&
  isSameSpans(firstChange.deleted, secondChange.deleted) &&
  isSameSpans(firstChange.inserted, secondChange.inserted)

const isSameSpans = <D>(left: ReadonlyArray<Span<D>>, right: ReadonlyArray<Span<D>>): boolean =>
  left.length === right.length &&
  left.every((span, index) => span.length === right[index].length && span.data === right[index].data)
