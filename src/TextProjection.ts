/**
 * A document as plain text, with a map between text offsets and document
 * positions, so that what a search index, a spell checker or a model says
 * about the text can be selected, highlighted or edited in the document.
 *
 * Offsets are UTF-16 indices, as JavaScript strings count them.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { TextSelection } from "@thomasfosterau/effect-richtext/State"
 * import * as TextProjection from "@thomasfosterau/effect-richtext/TextProjection"
 *
 * const schema = DocSchema.makeUnsafe(withBlockIds({ nodes, marks }))
 * const paragraph = (id: string, text: string) => ({ type: "paragraph", attrs: { id }, content: [{ type: "text", text }] })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [paragraph("a", "Call me Ishmael."), paragraph("b", "Some years ago")]
 * })
 *
 * // Index each block's text by its id.
 * const projection = TextProjection.make(doc)
 * const index = projection.blocks.map((block) => ({
 *   id: Option.getOrThrow(block.blockId),
 *   text: projection.text.slice(block.textFrom, block.textTo)
 * }))
 * assert.deepStrictEqual(index, [
 *   { id: "a", text: "Call me Ishmael." },
 *   { id: "b", text: "Some years ago" }
 * ])
 *
 * // A hit at characters 5 to 10 of block "b" is a selection in the document.
 * const block = projection.blocks[1]
 * const from = projection.toDocPos(block.textFrom + 5, 1)
 * const to = projection.toDocPos(block.textFrom + 10, -1)
 * const selection = TextSelection.createUnsafe(doc, from, to)
 * assert.strictEqual(doc.textBetween(selection.from, selection.to), "years")
 * ```
 *
 * @since 0.12.0
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as String from "effect/String"
import { defaultAttribute } from "./BlockId.ts"
import { type Node, Role } from "./Model.ts"

/**
 * Options for `make`.
 *
 * @since 0.12.0
 * @category models
 */
export interface TextProjectionOptions {
  /** The text between blocks. Defaults to `"\n\n"`. */
  readonly blockSeparator?: string

  /**
   * The text of a leaf node, such as an image's alternative text. Defaults
   * to the `leafText` of the node's spec. A leaf without text adds nothing.
   */
  readonly leafText?: (node: Node<any, any>) => Option.Option<string>

  /**
   * The blocks to include: `"all"` (the default), or those that play one of
   * the given roles.
   */
  readonly blocks?: "all" | Role.Any | ReadonlyArray<Role.Any>

  /** The attribute that holds a block's id (see `/BlockId`). Defaults to `"id"`. */
  readonly blockIdAttribute?: string
}

/**
 * A run of the document that supplies a run of the text. Inside running
 * text the two advance together; a leaf node's text stands for the whole
 * node. An empty block has a segment of no length.
 *
 * @since 0.12.0
 * @category models
 */
export interface Segment {
  /** The id of the closest block that has one. */
  readonly blockId: Option.Option<string>
  /** Where the run starts and ends in the document. */
  readonly from: number
  readonly to: number
  /** Where it starts and ends in the text. */
  readonly textFrom: number
  readonly textTo: number
}

/**
 * A block of the text, and where its content is in the document.
 *
 * @since 0.12.0
 * @category models
 */
export interface Block extends Segment {
  readonly node: Node<any, any>
}

/**
 * A document's plain text, mapped to the document. It describes the
 * document it was made from: make a new one after an edit.
 *
 * @since 0.12.0
 * @category models
 */
export interface TextProjection {
  readonly text: string

  /** The blocks that make up the text, in document order. */
  readonly blocks: ReadonlyArray<Block>

  /** The runs of text, in document order. */
  readonly segments: ReadonlyArray<Segment>

  /**
   * The document position of a text offset. Where several positions fit
   * (between two runs, in a separator or inside a leaf's text), `bias`
   * chooses: 1 (the default) for the start of a range, -1 for its end. An
   * offset outside the text counts as the nearest end, and a projection
   * with no blocks gives 0.
   */
  readonly toDocPos: (offset: number, bias?: -1 | 1) => number

  /**
   * The text offset of a document position, or `None` outside the
   * projection's blocks.
   */
  readonly fromDocPos: (pos: number) => Option.Option<number>
}

interface Projected {
  readonly text: string
  readonly blocks: ReadonlyArray<Block>
  readonly segments: ReadonlyArray<Segment>
}

const specLeafText = (node: Node<any, any>): Option.Option<string> =>
  Option.map(Option.fromNullishOr(node.type.spec.leafText), (text) => text(node))

const includes = (blocks: TextProjectionOptions["blocks"] = "all"): ((node: Node<any, any>) => boolean) => {
  if (blocks === "all") return () => true
  const roles = Array.ensure(blocks)
  return (node) => roles.some((role) => Role.plays(node, role))
}

// Whether text offsets and document positions advance together in a run.
const isLinear = (segment: Segment): boolean => segment.to - segment.from === segment.textTo - segment.textFrom

const project = (root: Node<any, any>, options: TextProjectionOptions): Projected => {
  const separator = options.blockSeparator ?? "\n\n"
  const leafText = options.leafText ?? specLeafText
  const isIncluded = includes(options.blocks)
  const attribute = options.blockIdAttribute ?? defaultAttribute
  const parts: Array<string> = []
  const segments: Array<Segment> = []
  const blocks: Array<Block> = []
  let length = 0

  const add = (blockId: Option.Option<string>, from: number, size: number, text: string): void => {
    const next = { blockId, from, to: from + size, textFrom: length, textTo: length + text.length }
    const last = segments.at(-1)
    // Marks split text into nodes, but not into runs.
    if (last && last.to === from && last.textTo === length && isLinear(last) && isLinear(next)) {
      segments[segments.length - 1] = { ...last, to: next.to, textTo: next.textTo }
    } else segments.push(next)
    parts.push(text)
    length = next.textTo
  }

  const block = (node: Node<any, any>, blockId: Option.Option<string>, from: number, to: number, fill: () => void) => {
    const index = blocks.length
    if (index > 0) {
      parts.push(separator)
      length += separator.length
    }
    const textFrom = length
    const before = segments.length
    blocks.push({ node, blockId, from, to, textFrom, textTo: length })
    fill()
    if (segments.length === before) segments.push({ blockId, from, to: from, textFrom, textTo: textFrom })
    blocks[index] = { ...blocks[index], textTo: length }
  }

  const idOf = (node: Node<any, any>, inherited: Option.Option<string>): Option.Option<string> => {
    const id: unknown = node.attrs[attribute]
    return node.isBlock && Predicate.isString(id) && String.isNonEmpty(id) ? Option.some(id) : inherited
  }

  const leaf = (node: Node<any, any>, blockId: Option.Option<string>, pos: number, isInside: boolean): void => {
    const text = Option.filter(leafText(node), String.isNonEmpty)
    if (Option.isNone(text)) return
    const fill = () => add(blockId, pos, node.nodeSize, text.value)
    if (!node.isBlock) {
      if (isInside) fill()
    } else if (isIncluded(node)) block(node, blockId, pos, pos + node.nodeSize, fill)
  }

  // `start` is the position of the node's content. Text counts when it is
  // inside an included textblock, however deep in inline nodes.
  const content = (node: Node<any, any>, start: number, blockId: Option.Option<string>, isInside: boolean): void => {
    if (node.isTextblock) {
      if (isIncluded(node)) {
        block(node, blockId, start, start + node.content.size, () => children(node, start, blockId, true))
      } else children(node, start, blockId, false)
    } else children(node, start, blockId, isInside)
  }

  const children = (node: Node<any, any>, start: number, blockId: Option.Option<string>, isInside: boolean): void =>
    node.forEach((child, offset) => {
      const pos = start + offset
      if (child.isTextNode()) {
        if (isInside) add(blockId, pos, child.nodeSize, child.text)
      } else if (child.isLeaf) leaf(child, idOf(child, blockId), pos, isInside)
      else content(child, pos + 1, idOf(child, blockId), isInside)
    })

  content(root, 0, idOf(root, Option.none()), false)
  return { text: parts.join(""), blocks, segments }
}

// The index of the first of `items` that `isAfter` holds for, given that it
// holds for every item from there on; `items.length` when there is none.
const firstIndex = <A>(items: ReadonlyArray<A>, isAfter: (item: A) => boolean): number => {
  let low = 0
  let high = items.length
  // A binary search.
  // oxlint-disable-next-line effect/imperative-loops
  while (low < high) {
    const middle = (low + high) >> 1
    if (isAfter(items[middle])) high = middle
    else low = middle + 1
  }
  return low
}

const docPos = (segments: ReadonlyArray<Segment>, offset: number, bias: -1 | 1): number => {
  const first = firstIndex(segments, (segment) => segment.textTo >= offset)
  // Runs that touch share an offset: the later one starts there.
  const next = firstIndex(segments, (segment) => segment.textFrom > offset) - 1
  const segment = segments[bias > 0 ? Math.max(first, next) : first]
  if (!segment) return segments.at(-1)?.to ?? 0
  // In a separator.
  if (offset < segment.textFrom) return bias > 0 || first === 0 ? segment.from : segments[first - 1].to
  if (offset <= segment.textFrom) return segment.from
  if (offset >= segment.textTo) return segment.to
  return isLinear(segment) ? segment.from + offset - segment.textFrom : bias > 0 ? segment.from : segment.to
}

const textOffset = (
  segments: ReadonlyArray<Segment>,
  outer: ReadonlyArray<Block>,
  pos: number
): Option.Option<number> => {
  const block = outer[firstIndex(outer, (candidate) => candidate.from > pos) - 1]
  if (!block || pos > block.to) return Option.none()
  const after = firstIndex(segments, (segment) => segment.from > pos)
  const segment = segments[after - 1]
  // Before the block's first run, as after an image without text.
  if (!segment || segment.from < block.from) return Option.some(segments[after].textFrom)
  return Option.some(
    pos >= segment.to ? segment.textTo : isLinear(segment) ? segment.textFrom + pos - segment.from : segment.textFrom
  )
}

/**
 * Make the text of a node's content. Positions count from the start of the
 * content, so for a document they are document positions.
 *
 * With the default options the text is that of
 * `doc.textBetween(0, doc.content.size, "\n\n")`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import * as TextProjection from "@thomasfosterau/effect-richtext/TextProjection"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [
 *     { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] },
 *     { type: "code_block", content: [{ type: "text", text: "x = 1" }] },
 *     { type: "paragraph", content: [{ type: "text", text: "Prose" }] }
 *   ]
 * })
 *
 * // Leave out code.
 * const prose = TextProjection.make(doc, { blocks: [Role.heading, Role.paragraph] })
 * assert.strictEqual(prose.text, "Title\n\nProse")
 * assert.strictEqual(prose.toDocPos(7), 15)
 * assert.deepStrictEqual(prose.fromDocPos(15), Option.some(7))
 * ```
 *
 * @since 0.12.0
 * @category constructors
 */
export const make = (doc: Node<any, any>, options: TextProjectionOptions = {}): TextProjection => {
  const { text, blocks, segments } = project(doc, options)
  // A block can hold others, in an inline node such as a footnote.
  const outer: Array<Block> = []
  blocks.forEach((block) => {
    if (block.from >= (outer.at(-1)?.to ?? 0)) outer.push(block)
  })
  return {
    text,
    blocks,
    segments,
    toDocPos: (offset, bias = 1) => docPos(segments, offset, bias),
    fromDocPos: (pos) => textOffset(segments, outer, pos)
  }
}
