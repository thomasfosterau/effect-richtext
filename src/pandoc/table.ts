import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"

/**
 * The columns and rows a cell covers.
 *
 * @internal
 */
export interface Span {
  readonly colspan: number
  readonly rowspan: number
}

// Cells may say they span any number of columns, so what is worked out for them is limited.
const maxColumns = 1000

const range = (length: number): ReadonlyArray<number> => Array.makeBy(Math.min(length, maxColumns), (index) => index)

// `covered` is how many more rows each column is taken for, by cells above.
const placeRow = (covered: ReadonlyArray<number>, row: ReadonlyArray<Span>) => {
  const isFree = (column: number) => (covered[column] ?? 0) === 0
  const firstFree = (from: number): number => (isFree(from) ? from : firstFree(from + 1))
  const [, starts] = Array.mapAccum(row, 0, (from, { colspan }) => {
    const start = firstFree(from)
    return [start + Math.min(colspan, maxColumns), start]
  })
  const taken = HashMap.fromIterable(
    Array.zip(starts, row).flatMap(([start, { colspan, rowspan }]) =>
      range(colspan).map((offset) => [start + offset, rowspan - 1] as const)
    )
  )
  const width = Math.max(covered.length, ...globalThis.Array.from(HashMap.keys(taken), (column) => column + 1))
  return {
    starts,
    covered: Array.makeBy(width, (column) =>
      Option.getOrElse(HashMap.get(taken, column), () => Math.max(0, (covered[column] ?? 0) - 1))
    )
  }
}

/**
 * The column each cell starts in, given the rows of a table, and the
 * number of rows after each that a cell in it or above reaches into.
 *
 * @internal
 */
export const placeCells = (
  rows: ReadonlyArray<ReadonlyArray<Span>>
): ReadonlyArray<{ readonly starts: ReadonlyArray<number>; readonly reach: number }> => {
  const [, placed] = Array.mapAccum(rows, Array.empty<number>(), (before, row) => {
    const { covered, starts } = placeRow(before, row)
    return [covered, { starts, reach: Math.max(0, ...covered) }]
  })
  return placed
}

/**
 * The runs of entries that belong together.
 *
 * @internal
 */
export const runs = <A>(items: ReadonlyArray<A>, isSame: (a: A, b: A) => boolean): ReadonlyArray<ReadonlyArray<A>> =>
  Array.match(items, { onEmpty: () => [], onNonEmpty: Array.groupWith(isSame) })

/**
 * The value that every entry with the same key has, by key.
 *
 * @internal
 */
export const shared = <A>(entries: ReadonlyArray<readonly [key: number, value: A]>): HashMap.HashMap<number, A> => {
  const values = HashMap.fromIterable(entries)
  const differing = HashSet.fromIterable(
    entries.flatMap(([key, value]) => (Option.contains(HashMap.get(values, key), value) ? [] : [key]))
  )
  return HashMap.filter(values, (_, key) => !HashSet.has(differing, key))
}

/**
 * An alignment that says something.
 *
 * @internal
 */
export const alignment = (align: unknown): Option.Option<"center" | "left" | "right"> =>
  align === "left" || align === "center" || align === "right" ? Option.some(align) : Option.none()
