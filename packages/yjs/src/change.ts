// The smallest range to replace to turn one document into another, so that
// decorations, bookmarks and node views outside it stay as they are.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { type Fragment, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import { ReplaceStep } from "@thomasfosterau/effect-richtext/Transform"

const commonPrefix = (left: string, right: string): number => {
  const least = Math.min(left.length, right.length)
  let count = 0
  while (count < least && left.charCodeAt(count) === right.charCodeAt(count)) count++
  return count
}

const commonSuffix = (left: string, right: string): number => {
  const least = Math.min(left.length, right.length)
  let count = 0
  while (count < least && left.charCodeAt(left.length - count - 1) === right.charCodeAt(right.length - count - 1))
    count++
  return count
}

const sameChild = (left: Node<any>, right: Node<any>): boolean => left === right || left.eq(right)

const sizeOf = (nodes: ReadonlyArray<Node<any>>): number => nodes.reduce((total, node) => total + node.nodeSize, 0)

const sharedText = (
  firstOption: Option.Option<Node<any>>,
  secondOption: Option.Option<Node<any>>,
  count: (a: string, b: string) => number
): number =>
  Option.match(
    Option.filter(
      Option.all([firstOption, secondOption]),
      ([firstNode, secondNode]) => firstNode.isText && secondNode.isText && firstNode.sameMarkup(secondNode)
    ),
    { onNone: () => 0, onSome: ([firstNode, secondNode]) => count(firstNode.textContent, secondNode.textContent) }
  )

/** The step that turns `from`'s content, which starts at `start`, into `to`'s, if they differ. */
export const contentStep = (from: Fragment<any>, to: Fragment<any>, start = 0): Option.Option<ReplaceStep<any>> => {
  const firstContent = from.content
  const secondContent = to.content
  const least = Math.min(firstContent.length, secondContent.length)
  let left = 0
  while (left < least && sameChild(firstContent[left], secondContent[left])) left++
  if (left === firstContent.length && left === secondContent.length) return Option.none()
  let right = 0
  while (
    left + right < least &&
    sameChild(firstContent[firstContent.length - right - 1], secondContent[secondContent.length - right - 1])
  )
    right++

  const before = sizeOf(firstContent.slice(0, left))
  const after = sizeOf(firstContent.slice(firstContent.length - right))
  const [oldNode, newNode] = [firstContent[left], secondContent[left]]
  const isOnlyChild = firstContent.length - left - right === 1 && secondContent.length - left - right === 1
  if (isOnlyChild && !oldNode.isText && oldNode.sameMarkup(newNode)) {
    return contentStep(oldNode.content, newNode.content, start + before + 1)
  }
  const head = before + sharedText(Array.get(firstContent, left), Array.get(secondContent, left), commonPrefix)
  const tail =
    after +
    sharedText(
      Array.get(firstContent, firstContent.length - right - 1),
      Array.get(secondContent, secondContent.length - right - 1),
      commonSuffix
    )
  // The end of the text may repeat its start, which counts once.
  const end = Math.min(tail, from.size - head, to.size - head)
  return Option.some(
    new ReplaceStep(start + head, start + from.size - end, new Slice(to.cut(head, to.size - end), 0, 0))
  )
}
