// Ported from prosemirror-changeset 2.5.0 (MIT, Marijn Haverbeke and others)
import type { Fragment, Node } from "../Model.ts"
import { type Change, combineSame, joinSpans, type Span, spanOf } from "./change.ts"

const isLetterAt = (text: string, index: number): boolean => {
  const code = text.charCodeAt(index)
  return code < 128 ? /[0-9A-Za-z]/.test(text.charAt(index)) : /[\p{Alphabetic}_]/u.test(text.charAt(index))
}

// The text between two positions, with a space for every token that isn't
// text, so that indexes match positions and no word crosses a node.
const textOf = (content: Fragment<any>, from: number, to: number): string => {
  let text = ""
  const visit = (fragment: Fragment<any>, start: number): void => {
    let pos = start
    fragment.content.forEach((node) => {
      const end = pos + node.nodeSize
      if (end > from && pos < to) {
        if (node.isTextNode()) text += node.text.slice(Math.max(0, from - pos), to - pos)
        else {
          if (pos >= from) text += " "
          if (!node.isLeaf) {
            visit(node.content, pos + 1)
            if (end <= to) text += " "
          }
        }
      }
      pos = end
    })
  }
  visit(content, 0)
  return text
}

// How far apart changes have to be to be left alone.
const maxDistance = 30

/**
 * Simplify changes for showing them to a reader. Several insertions and
 * deletions inside one word are confusing, so changes with no word boundary
 * between them grow to cover the whole words (of the current document) that
 * they touch. Replacing a single character stays as it is.
 *
 * @since 0.12.0
 * @category combinators
 */
export const simplify = <D>(
  changes: ReadonlyArray<Change<D>>,
  /** The current document, which the changes end with. */
  doc: Node<any>
): ReadonlyArray<Change<D>> => {
  const result: Array<Change<D>> = []
  let index = 0
  while (index < changes.length) {
    const start = index++
    while (index < changes.length && changes[index].fromB <= changes[index - 1].toB + maxDistance) index++
    simplifyGroup(changes.slice(start, index), doc, result)
  }
  return result
}

const simplifyGroup = <D>(changes: ReadonlyArray<Change<D>>, doc: Node<any>, target: Array<Change<D>>): void => {
  const start = Math.max(0, changes[0].fromB - maxDistance)
  const end = Math.min(doc.content.size, changes[changes.length - 1].toB + maxDistance)
  const text = textOf(doc.content, start, end)
  const isLetter = (pos: number): boolean => pos >= start && pos < end && isLetterAt(text, pos - start)

  // Whether a word ends between two positions, other than where the group
  // of changes being joined starts.
  const hasBoundary = (from: number, to: number, groupStart: number): boolean => {
    for (let pos = from; pos < to; pos++) {
      if (pos !== groupStart && !(isLetter(pos - 1) && isLetter(pos))) return true
    }
    return false
  }

  let index = 0
  while (index < changes.length) {
    const first = index++
    while (index < changes.length && !hasBoundary(changes[index - 1].toB, changes[index].fromB, changes[first].fromB)) {
      index++
    }
    pushSimplified(changes.slice(first, index), isLetter, target)
  }
}

const pushSimplified = <D>(
  joined: ReadonlyArray<Change<D>>,
  isLetter: (pos: number) => boolean,
  target: Array<Change<D>>
): void => {
  const deleted = joined.reduce((sum, change) => sum + change.toA - change.fromA, 0)
  const inserted = joined.reduce((sum, change) => sum + change.toB - change.fromB, 0)
  if (deleted === 0 || inserted === 0 || (deleted === 1 && inserted === 1)) {
    target.push(...joined)
    return
  }
  let from = joined[0].fromB
  let to = joined[joined.length - 1].toB
  if (isLetter(from)) while (isLetter(from - 1)) from--
  if (isLetter(to - 1)) while (isLetter(to)) to++
  const filled = fillChange(joined, from, to)
  const last = target.at(-1)
  if (last && last.toA === filled.fromA) {
    target[target.length - 1] = {
      ...last,
      toA: filled.toA,
      toB: filled.toB,
      deleted: [...last.deleted, ...filled.deleted],
      inserted: [...last.inserted, ...filled.inserted]
    }
  } else target.push(filled)
}

const lastData = <D>(spans: ReadonlyArray<Span<D>>, otherwise: D): D => {
  const last = spans.at(-1)
  return last ? last.data : otherwise
}

// One change covering several, and the unchanged content between and
// around them, which takes the data of the change before it.
const fillChange = <D>(changes: ReadonlyArray<Change<D>>, fromB: number, toB: number): Change<D> => {
  const first = changes[0]
  const last = changes[changes.length - 1]
  const fromA = first.fromA - (first.fromB - fromB)
  const toA = last.toA + (toB - last.toB)
  let deleted: ReadonlyArray<Span<D>> = []
  let inserted: ReadonlyArray<Span<D>> = []
  let deletedData = [...first.deleted, ...first.inserted][0].data
  let insertedData = [...first.inserted, ...first.deleted][0].data
  let posA = fromA
  let posB = fromB
  const fill = (endA: number, endB: number): void => {
    deleted = joinSpans(deleted, spanOf(endA - posA, deletedData), combineSame)
    inserted = joinSpans(inserted, spanOf(endB - posB, insertedData), combineSame)
  }
  changes.forEach((change) => {
    fill(change.fromA, change.fromB)
    deleted = joinSpans(deleted, change.deleted, combineSame)
    inserted = joinSpans(inserted, change.inserted, combineSame)
    deletedData = lastData(deleted, deletedData)
    insertedData = lastData(inserted, insertedData)
    posA = change.toA
    posB = change.toB
  })
  fill(toA, toB)
  return { fromA, toA, fromB, toB, deleted, inserted }
}
