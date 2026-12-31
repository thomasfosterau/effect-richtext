// Ported from y-prosemirror's `updateYFragment` (MIT, Kevin Jahns): write a
// changed document into the shared one by changing as little as possible, so
// that concurrent changes to the rest survive.
import * as Array from "effect/Array"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { simpleDiff } from "lib0/diff"
import { equalityDeep } from "lib0/function"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import * as Y from "yjs"
import {
  createChildren,
  type Element,
  elementEntries,
  equalChild,
  isRun,
  type Mapping,
  markEntries,
  markName,
  type NodeChild,
  nodeChildren,
  type SharedChild,
  sharedChildren
} from "./codec.ts"

// How many shared items a child takes up.
const width = (child: SharedChild): number => (isRun(child) ? child.length : 1)

const widthOf = (children: ReadonlyArray<SharedChild>): number =>
  children.reduce((total, child) => total + width(child), 0)

// -----------------------------------------------------------------------------
// Text
// -----------------------------------------------------------------------------

// Replace the part of the texts' characters that changed. Adjacent texts,
// which two clients can make by typing in one empty paragraph, are changed
// where they are rather than joined: clients joining them at once would
// repeat their content.
const updateCharacters = (texts: ReadonlyArray<Y.XmlText>, target: string): void => {
  const lengths = texts.map((text) => text.length)
  const { index, remove, insert } = simpleDiff(texts.map((text) => plainText(text)).join(""), target)
  let offset = 0
  let inserted = false
  texts.forEach((text, position) => {
    const length = lengths[position]
    const from = Math.min(Math.max(index - offset, 0), length)
    const to = Math.min(Math.max(index + remove - offset, 0), length)
    if (to > from) text.delete(from, to - from)
    if (!inserted && index <= offset + length) {
      if (insert) text.insert(from, insert)
      inserted = true
    }
    offset += length
  })
}

interface FormattedRun {
  readonly insert: unknown
  readonly attributes?: Record<string, unknown>
}

const deltaOf = (text: Y.XmlText): ReadonlyArray<FormattedRun> => text.toDelta()

const plainText = (text: Y.XmlText): string =>
  deltaOf(text)
    .map((run) => String(run.insert))
    .join("")

// Marks the schema doesn't have belong to clients with a newer one: leave them.
const updateFormats = (texts: ReadonlyArray<Y.XmlText>, nodes: ReadonlyArray<Node<any>>): void => {
  const [first] = nodes
  const cleared = Record.fromEntries(
    texts
      .flatMap((text) => deltaOf(text).flatMap((run) => Record.keys(run.attributes ?? {})))
      .filter((key) => first.type.schema.marks[markName(key)])
      .map((key) => [key, null] as const)
  )
  const pending = nodes.map((node) => ({
    left: node.nodeSize,
    attributes: { ...cleared, ...markEntries(node.marks) }
  }))
  texts.forEach((text) => {
    const delta: Array<{ retain: number; attributes: Record<string, unknown> }> = []
    for (let left = text.length; left > 0 && Array.isArrayNonEmpty(pending);) {
      const run = pending[0]
      const retain = Math.min(left, run.left)
      delta.push({ retain, attributes: run.attributes })
      left -= retain
      run.left -= retain
      if (run.left === 0) pending.shift()
    }
    text.applyDelta(delta)
  })
}

const updateTexts = (texts: ReadonlyArray<Y.XmlText>, nodes: ReadonlyArray<Node<any>>): void => {
  updateCharacters(texts, nodes.map((node) => node.textContent).join(""))
  updateFormats(texts, nodes)
}

// -----------------------------------------------------------------------------
// Elements
// -----------------------------------------------------------------------------

const updateEntries = (element: Element, node: Node<any>): void => {
  const shared = element.getAttributes()
  const entries = elementEntries(node)
  Record.toEntries(entries).forEach(([key, value]) => {
    if (!Object.hasOwn(shared, key) || !equalityDeep(shared[key], value)) element.setAttribute(key, value)
  })
  Record.keys(shared).forEach((key) => {
    if (!Object.hasOwn(entries, key)) element.removeAttribute(key)
  })
}

const settle = (shared: SharedChild, child: NodeChild, mapping: Mapping): boolean => {
  if (!equalChild(shared, child, mapping)) return false
  if (!isRun(shared) && !isRun(child)) mapping.set(shared, child)
  return true
}

interface Matched {
  readonly left: number
  readonly right: number
}

// How many children at the start and at the end already match.
const matchEnds = (
  shared: ReadonlyArray<SharedChild>,
  nodes: ReadonlyArray<NodeChild>,
  matches: (shared: SharedChild, child: NodeChild) => boolean
): Matched => {
  const least = Math.min(shared.length, nodes.length)
  let left = 0
  while (left < least && matches(shared[left], nodes[left])) left++
  let right = 0
  while (left + right < least && matches(shared[shared.length - right - 1], nodes[nodes.length - right - 1])) right++
  return { left, right }
}

// How well an element's children match a node's, to choose which of two
// elements became the node. A child known to be the same outweighs any number
// that only look the same.
const likeness = (shared: SharedChild, node: NodeChild, mapping: Mapping): number => {
  if (!(shared instanceof Y.XmlElement) || isRun(node)) return 0
  let known = 0
  const { left, right } = matchEnds(sharedChildren(shared), nodeChildren(node), (sharedChild, nodeChild) => {
    if (!isRun(sharedChild) && !isRun(nodeChild) && mapping.get(sharedChild) === nodeChild) known = 1
    return equalChild(sharedChild, nodeChild, mapping)
  })
  return known * 1_000_000 + left + right
}

// Whether shared content can be changed into the given node or text.
const updatable = (shared: SharedChild, child: NodeChild): boolean =>
  isRun(shared)
    ? isRun(child) && shared.every((text) => deltaOf(text).every((run) => Predicate.isString(run.insert)))
    : !isRun(child) && shared instanceof Y.XmlElement && shared.nodeName === child.type.name

const updateChild = (shared: SharedChild, child: NodeChild, mapping: Mapping): void => {
  if (isRun(shared) && isRun(child)) {
    if (!equalChild(shared, child, mapping)) updateTexts(shared, child)
  } else if (shared instanceof Y.XmlElement && !isRun(child)) {
    updateEntries(shared, child)
    updateContent(shared, child, mapping)
  }
}

/**
 * Make a fragment's content that of a node, whose own type and attributes
 * are not written. Call it in a transaction.
 */
export const updateContent = (fragment: Y.XmlFragment, node: Node<any>, mapping: Mapping): void => {
  const shared = sharedChildren(fragment)
  const nodes = nodeChildren(node)
  let { left, right } = matchEnds(shared, nodes, (sharedChild, nodeChild) => settle(sharedChild, nodeChild, mapping))
  // The index, among the fragment's items, of the first child not yet settled.
  let index = widthOf(shared.slice(0, left))
  while (left + right < shared.length && left + right < nodes.length) {
    const leftShared = shared[left]
    const leftNode = nodes[left]
    const rightShared = shared[shared.length - right - 1]
    const rightNode = nodes[nodes.length - right - 1]
    const canLeft = updatable(leftShared, leftNode)
    const canRight = updatable(rightShared, rightNode)
    const preferRight =
      canRight && (!canLeft || likeness(leftShared, leftNode, mapping) < likeness(rightShared, rightNode, mapping))
    if (preferRight) {
      updateChild(rightShared, rightNode, mapping)
      right++
    } else {
      if (canLeft) {
        updateChild(leftShared, leftNode, mapping)
        index += width(leftShared)
      } else {
        fragment.delete(index, width(leftShared))
        fragment.insert(index, createChildren([leftNode], mapping))
        index++
      }
      left++
    }
  }
  const removed = shared.slice(left, shared.length - right)
  const [only] = shared
  if (shared.length === 1 && Array.isReadonlyArrayEmpty(nodes) && isRun(only)) {
    // Keep emptied texts, since others may be typing in them.
    only.forEach((text) => text.delete(0, text.length))
  } else if (Array.isReadonlyArrayNonEmpty(removed)) fragment.delete(index, widthOf(removed))
  if (left + right < nodes.length) {
    fragment.insert(index, createChildren(nodes.slice(left, nodes.length - right), mapping))
  }
  mapping.set(fragment, node)
}
