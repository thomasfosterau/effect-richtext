import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { Fragment } from "./fragment.ts"

/** @internal */
export function findDiffStart(
  firstFragment: Fragment<any, any>,
  secondFragment: Fragment<any, any>,
  pos: number
): Option.Option<number> {
  // Positions are never negative, so -1 means no difference found yet.
  let found = -1
  firstFragment.content.some((childA, index) => {
    if (index === secondFragment.childCount) return true
    const childB = secondFragment.content[index]
    if (childA !== childB) {
      if (!childA.sameMarkup(childB)) found = pos
      else if (childA.isTextNode() && childB.isTextNode() && childA.text !== childB.text) {
        found = pos + sameTextStart(childA.text, childB.text)
      } else if (childA.content.size || childB.content.size) {
        found = Option.getOrElse(findDiffStart(childA.content, childB.content, pos + 1), () => -1)
      }
      if (found >= 0) return true
    }
    pos += childA.nodeSize
    return false
  })
  if (found >= 0) return Option.some(found)
  return firstFragment.childCount === secondFragment.childCount ? Option.none() : Option.some(pos)
}

/** @internal */
export function findDiffEnd(
  firstFragment: Fragment<any, any>,
  secondFragment: Fragment<any, any>,
  posA: number,
  posB: number
): Option.Option<{ a: number; b: number }> {
  const shift = secondFragment.childCount - firstFragment.childCount
  let found = { a: 0, b: 0 }
  // Scans backwards, stopping at the first child pair that differs.
  const differs = Array.findLastIndex(firstFragment.content, (childA, iA) => {
    if (iA + shift < 0) return false
    const childB = secondFragment.content[iA + shift],
      size = childA.nodeSize
    if (childA !== childB) {
      if (!childA.sameMarkup(childB)) {
        found = { a: posA, b: posB }
        return true
      }
      if (childA.isTextNode() && childB.isTextNode() && childA.text !== childB.text) {
        const same = sameTextEnd(childA.text, childB.text)
        found = { a: posA - same, b: posB - same }
        return true
      }
      if (childA.content.size || childB.content.size) {
        const inner = findDiffEnd(childA.content, childB.content, posA - 1, posB - 1)
        if (Option.isSome(inner)) {
          found = inner.value
          return true
        }
      }
    }
    posA -= size
    posB -= size
    return false
  })
  if (Option.isSome(differs)) return Option.some(found)
  return firstFragment.childCount === secondFragment.childCount ? Option.none() : Option.some({ a: posA, b: posB })
}

// The length of the common prefix of two different strings, never
// ending between the halves of a surrogate pair (prosemirror-model 1.25.8).
function sameTextStart(ta: string, tb: string): number {
  const innerIndex = indexWhere(ta, (ch, index) => ch !== tb[index])
  return innerIndex && innerIndex < ta.length && innerIndex < tb.length && splitsPair(ta, innerIndex)
    ? innerIndex - 1
    : innerIndex
}

// The length of the common suffix of two different strings, never
// starting between the halves of a surrogate pair.
function sameTextEnd(ta: string, tb: string): number {
  const most = Math.min(ta.length, tb.length)
  const same = indexWhere(ta, (_, index) => index === most || ta[ta.length - index - 1] !== tb[tb.length - index - 1])
  const end = ta.length - same
  return end && same && same < tb.length && splitsPair(ta, end) ? same - 1 : same
}

// The index of the first code unit of `text` that passes `f`, or its
// length. Strings are array-like, so this walks one without copying it.
const indexWhere = (text: string, transform: (ch: string, i: number) => boolean): number => {
  const index = globalThis.Array.prototype.findIndex.call<string, [(ch: string, i: number) => boolean], number>(
    text,
    transform
  )
  return index < 0 ? text.length : index
}

// Whether index `i` of `text` falls between a high and a low surrogate.
const splitsPair = (text: string, index: number): boolean =>
  surrogateHigh(text.charCodeAt(index - 1)) && surrogateLow(text.charCodeAt(index))

const surrogateLow = (ch: number): boolean => ch >= 0xdc00 && ch < 0xe000
const surrogateHigh = (ch: number): boolean => ch >= 0xd800 && ch < 0xdc00
