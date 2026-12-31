/**
 * Myers' diff over document tokens, one per document position. Shared by
 * `diff` and `/Changeset`.
 *
 * Ported from prosemirror-changeset 2.5.0 (MIT, Marijn Haverbeke and others).
 */
import * as Option from "effect/Option"
import type { Fragment, Mark, Node } from "../Model.ts"

/**
 * How a changeset encodes and compares the tokens of a document, one for
 * each of its positions: its characters, and the starts and ends of its
 * nodes. The functions run often, so keep them cheap.
 *
 * @since 0.12.0
 * @category models
 */
export interface TokenEncoder<T> {
  /** Encode a UTF-16 code unit, with the marks applied to it. */
  readonly encodeCharacter: (char: number, marks: ReadonlyArray<Mark<any>>) => T
  /** Encode the start of a node, or the whole of a leaf node. */
  readonly encodeNodeStart: (node: Node<any>) => T
  /** Encode the end of a node. Every end may have the same token. */
  readonly encodeNodeEnd: (node: Node<any>) => T
  /** Whether two tokens count as equal. */
  readonly compareTokens: (a: T, b: T) => boolean
}

/**
 * A range of one document and what replaces it in another.
 *
 * @internal
 */
export interface ReplacedRange {
  readonly fromA: number
  readonly toA: number
  readonly fromB: number
  readonly toB: number
}

/**
 * The tokens between two positions of a fragment.
 *
 * @internal
 */
export const tokensBetween = <T>(
  content: Fragment<any>,
  encoder: TokenEncoder<T>,
  from: number,
  to: number
): ReadonlyArray<T> => {
  const target: Array<T> = []
  const visit = (fragment: Fragment<any>, start: number): void => {
    let pos = start
    for (const node of fragment.content) {
      const end = pos + node.nodeSize
      if (pos >= to) return
      if (end > from) visitNode(node, pos, end)
      pos = end
    }
  }
  const visitNode = (node: Node<any>, start: number, end: number): void => {
    if (node.isTextNode()) {
      for (let pos = Math.max(start, from); pos < Math.min(end, to); pos++) {
        target.push(encoder.encodeCharacter(node.text.charCodeAt(pos - start), node.marks))
      }
      return
    }
    if (start >= from) target.push(encoder.encodeNodeStart(node))
    if (node.isLeaf) return
    visit(node.content, start + 1)
    if (end <= to) target.push(encoder.encodeNodeEnd(node))
  }
  visit(content, 0)
  return target
}

/**
 * The least number of unchanged tokens between two changes. It is higher
 * in bigger replacements, so that replacing a paragraph doesn't keep every
 * letter the two texts happen to share.
 *
 * @internal
 */
export const minUnchanged = (sizeA: number, sizeB: number): number =>
  Math.min(15, Math.max(2, Math.floor(Math.max(sizeA, sizeB) / 10)))

// The furthest point reached on each diagonal. Points are token indexes.
const makeFrontier = (max: number, length: number): Int16Array | Int32Array => {
  const size = (max + 1) * 2
  return (length < 32_767 ? new Int16Array(size) : new Int32Array(size)).fill(-1)
}

// Walk back from the end of both lists, collecting the changes from last
// to first and joining those closer than `minSpan` tokens.
const traceBack = (
  history: ReadonlyArray<Int16Array | Int32Array>,
  size: number,
  lastDiagonal: number,
  max: number,
  start: number,
  minSpan: number
): ReadonlyArray<ReplacedRange> => {
  const ranges: Array<ReplacedRange> = []
  let diagonal = lastDiagonal
  for (let index = size - 1; index >= 0; index--) {
    // Each frontier in `history` holds the points of two sizes.
    const frontier = history[(index + 1) >> 1]
    const next = frontier[diagonal + 1 + max]
    const prev = frontier[diagonal - 1 + max]
    const isInsertion = next < prev
    diagonal += isInsertion ? -1 : 1
    const fromA = start + (isInsertion ? prev : next)
    const fromB = fromA + diagonal
    const toA = isInsertion ? fromA : fromA + 1
    const toB = isInsertion ? fromB + 1 : fromB
    const last = ranges.at(-1)
    if (last && last.fromA < toA + minSpan) ranges[ranges.length - 1] = { ...last, fromA, fromB }
    else ranges.push({ fromA, toA, fromB, toB })
  }
  return ranges.reverse()
}

interface DiffTokensOptions {
  readonly maxSize: number
  readonly maxLength: number
  readonly minUnchanged: (sizeA: number, sizeB: number) => number
}

// The range left between the tokens two lists start and end with.
const trim = <T>(left: ReadonlyArray<T>, right: ReadonlyArray<T>, isEqual: (a: T, b: T) => boolean): ReplacedRange => {
  let start = 0
  let endA = left.length
  let endB = right.length
  while (start < endA && start < endB && isEqual(left[start], right[start])) start++
  while (endA > start && endB > start && isEqual(left[endA - 1], right[endB - 1])) {
    endA--
    endB--
  }
  return { fromA: start, toA: endA, fromB: start, toB: endB }
}

/**
 * The ranges in which two lists of tokens differ, as indexes into them.
 * Above `maxSize` insertions and deletions it gives up, and returns all
 * that is between the tokens the lists start and end with.
 *
 * @internal
 */
export const diffTokens = <T>(
  left: ReadonlyArray<T>,
  right: ReadonlyArray<T>,
  isEqual: (a: T, b: T) => boolean,
  options: DiffTokensOptions
): ReadonlyArray<ReplacedRange> => {
  const whole = trim(left, right, isEqual)
  const lenA = whole.toA - whole.fromA
  const lenB = whole.toB - whole.fromB
  if (lenA === 0 && lenB === 0) return []
  const isSimple = lenA === 0 || lenB === 0 || (lenA === 1 && lenB === 1)
  if (isSimple || Math.max(lenA, lenB) > options.maxLength) return [whole]
  const ranges = shortestDiff(left, right, isEqual, whole, options)
  return Option.getOrElse(ranges, () => [whole])
}

// See https://neil.fraser.name/writing/diff/myers.pdf and
// https://blog.jcoglan.com/2017/02/12/the-myers-diff-algorithm-part-1/
const shortestDiff = <T>(
  left: ReadonlyArray<T>,
  right: ReadonlyArray<T>,
  isEqual: (a: T, b: T) => boolean,
  { fromA: start, toA, toB }: ReplacedRange,
  options: DiffTokensOptions
): Option.Option<ReadonlyArray<ReplacedRange>> => {
  const lenA = toA - start
  const lenB = toB - start
  const max = Math.min(options.maxSize, lenA + lenB)
  // One step on from a neighbouring diagonal, then past any equal tokens.
  const furthest = (diagonal: number, next: number, prev: number): number => {
    let currentPrev = next < prev ? prev : next + 1
    while (
      currentPrev < lenA &&
      currentPrev + diagonal < lenB &&
      isEqual(left[start + currentPrev], right[start + currentPrev + diagonal])
    )
      currentPrev++
    return currentPrev
  }
  const history: Array<Int16Array | Int32Array> = []
  const frontier = makeFrontier(max, Math.max(lenA, lenB))
  for (let size = 0; size <= max; size++) {
    for (let diagonal = -size; diagonal <= size; diagonal += 2) {
      const xValue = furthest(diagonal, frontier[diagonal + 1 + max], frontier[diagonal - 1 + max])
      frontier[diagonal + max] = xValue
      if (xValue >= lenA && xValue + diagonal >= lenB) {
        const minSpan = options.minUnchanged(lenA, lenB)
        return Option.some(traceBack([...history, frontier], size, diagonal, max, start, minSpan))
      }
    }
    // A size reads only the diagonals the size before it wrote, so a copy
    // of every other frontier has them all.
    if (size % 2 === 0) history.push(frontier.slice())
  }
  return Option.none()
}
