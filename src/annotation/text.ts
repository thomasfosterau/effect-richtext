import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as String from "effect/String"
import type { Node } from "../Model.ts"
import { Role } from "../Model.ts"

/**
 * A text node and the span of the text it supplies (UTF-16 indices), from
 * document position `pos`.
 *
 * @since 0.10.0
 * @category models
 */
export interface Segment {
  readonly pos: number
  readonly start: number
  readonly end: number
}

/**
 * A node's plain text and the text nodes it came from, in document order.
 *
 * @since 0.10.0
 * @category models
 */
export interface TextModel {
  readonly text: string
  readonly segments: ReadonlyArray<Segment>
}

const isHardBreak = (node: Node<any, any>): boolean => Role.plays(node, Role.hardBreak)

/**
 * Builds the plain text of `node`'s content, whose first position is
 * `base`, the way effect-platform-browser's `TextSelection` builds an
 * element's rendered text: one `"\n"` between blocks however deeply
 * nested (none before the first text), `"\n"` for a hard break, nothing
 * for other leaves.
 *
 * @since 0.10.0
 * @category text
 */
export const textModel = (node: Node<any, any>, base: number): TextModel => {
  const parts: Array<string> = []
  const segments: Array<Segment> = []
  let length = 0
  let pendingBreak = false
  const push = (text: string): void => {
    parts.push(text)
    length += text.length
  }
  const flush = (): void => {
    if (pendingBreak && length > 0) push("\n")
    pendingBreak = false
  }
  const visitLeaf = (child: Node<any, any>): void => {
    if (isHardBreak(child)) {
      flush()
      push("\n")
    } else if (child.isBlock) pendingBreak = true
  }
  const visit = (parent: Node<any, any>, start: number): void =>
    parent.forEach((child, offset) => {
      const pos = start + offset
      if (child.isTextNode()) {
        if (String.isEmpty(child.text)) return
        flush()
        segments.push({ pos, start: length, end: length + child.text.length })
        push(child.text)
      } else if (child.isLeaf) visitLeaf(child)
      else {
        if (child.isBlock) pendingBreak = true
        visit(child, pos + 1)
        if (child.isBlock) pendingBreak = true
      }
    })
  visit(node, base)
  return { text: parts.join(""), segments }
}

const segmentLength = (segment: Segment): number => segment.end - segment.start

/**
 * The index in `model.text` of document position `pos`. A position
 * between text nodes counts from the next text (`"start"`) or the end of
 * the previous one (`"end"`), so a range never takes in a separator it
 * does not cross.
 *
 * @since 0.10.0
 * @category text
 */
export const indexOfPos = (model: TextModel, pos: number, side: "start" | "end"): number =>
  side === "start"
    ? Option.match(
        Array.findFirst(model.segments, (segment) => pos < segment.pos + segmentLength(segment)),
        {
          onNone: () => model.text.length,
          onSome: (segment) => segment.start + Math.max(0, pos - segment.pos)
        }
      )
    : Option.match(
        Array.findLast(model.segments, (segment) => pos > segment.pos),
        {
          onNone: () => 0,
          onSome: (segment) => segment.start + Math.min(segmentLength(segment), pos - segment.pos)
        }
      )

/**
 * The document position at index `index` of `model.text`, preferring the
 * text on `side`; `None` when the model holds no text.
 *
 * @since 0.10.0
 * @category text
 */
export const posOfIndex = (model: TextModel, index: number, side: "start" | "end"): Option.Option<number> =>
  side === "start"
    ? Option.orElse(
        Option.map(
          Array.findFirst(model.segments, (segment) => index < segment.end),
          (segment) => segment.pos + Math.max(0, index - segment.start)
        ),
        () => Option.map(Array.last(model.segments), (last) => last.pos + segmentLength(last))
      )
    : Option.orElse(
        Option.map(
          Array.findLast(model.segments, (segment) => index > segment.start),
          (segment) => segment.pos + Math.min(segmentLength(segment), index - segment.start)
        ),
        () => Option.map(Array.head(model.segments), (first) => first.pos)
      )
