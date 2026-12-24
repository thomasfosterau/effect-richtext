// The smallest range to replace to turn one document into another, so that
// decorations, bookmarks and node views outside it stay as they are.
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import { type Fragment, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import { ReplaceStep } from "@thomasfosterau/effect-richtext/Transform"

const commonPrefix = (a: string, b: string): number => {
  const least = Math.min(a.length, b.length)
  let count = 0
  while (count < least && a.charCodeAt(count) === b.charCodeAt(count)) count++
  return count
}

const commonSuffix = (a: string, b: string): number => {
  const least = Math.min(a.length, b.length)
  let count = 0
  while (count < least && a.charCodeAt(a.length - count - 1) === b.charCodeAt(b.length - count - 1)) count++
  return count
}

const sameChild = (a: Node<any>, b: Node<any>): boolean => a === b || a.eq(b)

const sizeOf = (nodes: ReadonlyArray<Node<any>>): number => nodes.reduce((total, node) => total + node.nodeSize, 0)

const sharedText = (
  a: Option.Option<Node<any>>,
  b: Option.Option<Node<any>>,
  count: (a: string, b: string) => number
): number =>
  Option.match(
    Option.filter(Option.all([a, b]), ([x, y]) => x.isText && y.isText && x.sameMarkup(y)),
    { onNone: () => 0, onSome: ([x, y]) => count(x.textContent, y.textContent) }
  )

/** The step that turns `from`'s content, which starts at `start`, into `to`'s, if they differ. */
export const contentStep = (from: Fragment<any>, to: Fragment<any>, start = 0): Option.Option<ReplaceStep<any>> => {
  const a = from.content
  const b = to.content
  const least = Math.min(a.length, b.length)
  let left = 0
  while (left < least && sameChild(a[left], b[left])) left++
  if (left === a.length && left === b.length) return Option.none()
  let right = 0
  while (left + right < least && sameChild(a[a.length - right - 1], b[b.length - right - 1])) right++

  const before = sizeOf(a.slice(0, left))
  const after = sizeOf(a.slice(a.length - right))
  const [oldNode, newNode] = [a[left], b[left]]
  const isOnlyChild = a.length - left - right === 1 && b.length - left - right === 1
  if (isOnlyChild && !oldNode.isText && oldNode.sameMarkup(newNode)) {
    return contentStep(oldNode.content, newNode.content, start + before + 1)
  }
  const head = before + sharedText(Arr.get(a, left), Arr.get(b, left), commonPrefix)
  const tail = after + sharedText(Arr.get(a, a.length - right - 1), Arr.get(b, b.length - right - 1), commonSuffix)
  // The end of the text may repeat its start, which counts once.
  const end = Math.min(tail, from.size - head, to.size - head)
  return Option.some(
    new ReplaceStep(start + head, start + from.size - end, new Slice(to.cut(head, to.size - end), 0, 0))
  )
}
