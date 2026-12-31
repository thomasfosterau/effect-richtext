/**
 * Web Annotation selectors for documents: describe a range as selectors,
 * find it again after edits, keep it in place while a document is open,
 * and show it as a highlight.
 *
 * A document's text is built as effect-platform-browser's `TextSelection`
 * builds an element's rendered text (one `"\n"` between blocks, `"\n"` for
 * a hard break), so a selector made from the rendered page anchors in the
 * document and the other way round. Offsets in selectors are code points,
 * as `TextAnchor` (from `@thomasfosterau/effect-ext`, an optional peer
 * needed by this module alone) counts them. Leaves other than a hard break
 * add no text, so a passage that runs through rendered leaf text (an
 * image's alternative text, rendered maths) is not matched.
 *
 * With block ids (`/BlockId`), `describe` also names the block the range
 * sits in, and `anchor` looks there first, falling back to the whole
 * document when the block is gone or no longer holds the passage.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import * as Result from "effect/Result"
 * import { anchor, describe } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] })
 * const before = schema.nodeFromJSONUnsafe({ type: "doc", content: [paragraph("Call me Ishmael.")] })
 * const selectors = Option.getOrThrow(describe(before, 9, 16))
 *
 * const after = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [paragraph("Chapter 1"), paragraph("Call me Ishmael.")]
 * })
 * const found = Result.getOrThrow(anchor(after, selectors))
 * assert.strictEqual(after.textBetween(found.from, found.to), "Ishmael")
 * ```
 *
 * @since 0.10.0
 */
import * as TextAnchor from "@thomasfosterau/effect-ext/TextAnchor"
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import { indexOfPos, posOfIndex, type TextModel, textModel } from "./annotation/text.ts"
import { defaultAttribute, find } from "./BlockId.ts"
import type { Node } from "./Model.ts"
import { type EditorState, Plugin, PluginKey, type Transaction } from "./State.ts"
import { type Mappable, Mapping } from "./Transform.ts"
import { Decoration, type DecorationAttrs, DecorationSet } from "./View.ts"

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/**
 * A passage of a document, from position `from` to position `to`.
 *
 * @since 0.10.0
 * @category models
 */
export interface DocRange {
  readonly from: number
  readonly to: number
}

/**
 * The plain text of a node's content, as selectors count it: one `"\n"`
 * between blocks and for a hard break.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { text } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [
 *     { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] },
 *     {
 *       type: "paragraph",
 *       content: [{ type: "text", text: "One" }, { type: "hard_break" }, { type: "text", text: "two" }]
 *     }
 *   ]
 * })
 * assert.strictEqual(text(doc), "Title\nOne\ntwo")
 * ```
 *
 * @since 0.10.0
 * @category text
 */
export const text = (node: Node<any, any>): string => textModel(node, 0).text

/**
 * The code-point offset in `text(doc)` of document position `pos`. A
 * position between text nodes counts from the next text (`"start"`, the
 * default) or the end of the previous one (`"end"`).
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { offsetOf } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [
 *     { type: "paragraph", content: [{ type: "text", text: "🎉 one" }] },
 *     { type: "paragraph", content: [{ type: "text", text: "two" }] }
 *   ]
 * })
 * assert.strictEqual(offsetOf(doc, 9), 6) // "🎉 one\n" is six code points
 * ```
 *
 * @since 0.10.0
 * @category text
 */
export const offsetOf = (doc: Node<any, any>, pos: number, side: "start" | "end" = "start"): number => {
  const model = textModel(doc, 0)
  return TextAnchor.codePointOffset(model.text, indexOfPos(model, pos, side))
}

/**
 * The document position at code-point offset `offset` of `text(doc)`,
 * preferring the text after it (`"start"`, the default) or before it
 * (`"end"`); `None` past the end of the text, or in a document with no
 * text.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { positionOf } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [
 *     { type: "paragraph", content: [{ type: "text", text: "one" }] },
 *     { type: "paragraph", content: [{ type: "text", text: "two" }] }
 *   ]
 * })
 * assert.deepStrictEqual(positionOf(doc, 4), Option.some(6))
 * ```
 *
 * @since 0.10.0
 * @category text
 */
export const positionOf = (
  doc: Node<any, any>,
  offset: number,
  side: "start" | "end" = "start"
): Option.Option<number> => positionIn(textModel(doc, 0), offset, side)

const positionIn = (model: TextModel, offset: number, side: "start" | "end"): Option.Option<number> =>
  Option.flatMap(TextAnchor.stringIndex(model.text, offset), (index) => posOfIndex(model, index, side))

// ---------------------------------------------------------------------------
// Describe
// ---------------------------------------------------------------------------

/**
 * What `describe` and `anchor` read: the block id attribute (`/BlockId`'s
 * default, `"id"`, unless named), and for `describe`, `context` code points
 * of prefix and suffix (default 32) and whether to add the block selectors
 * (default `true`).
 *
 * @since 0.10.0
 * @category models
 */
export interface DescribeOptions extends TextAnchor.DescribeOptions {
  readonly attribute?: string
  readonly structure?: boolean
}

/**
 * The specification a block's `FragmentSelector` conforms to: an element
 * id, as the block's rendered HTML carries it (RFC 3236).
 *
 * @since 0.10.0
 * @category constants
 */
export const fragmentSpecification = "http://tools.ietf.org/rfc/rfc3236"

interface IdentifiedBlock {
  readonly id: string
  readonly model: TextModel
}

const idOf = (node: Node<any, any>, attribute: string): Option.Option<string> =>
  Option.liftPredicate(node.attrs[attribute], Predicate.isString)

/** The innermost block with an id that holds positions `from` and `to`. */
const blockAround = (
  doc: Node<any, any>,
  from: number,
  to: number,
  attribute: string
): Option.Option<IdentifiedBlock> => {
  const $from = doc.resolveUnsafe(from)
  const shared = $from.sharedDepth(to)
  const depths = shared < 1 ? [] : Array.reverse(Array.range(1, shared))
  return Array.findFirst(depths, (depth) => {
    const node = $from.node(depth)
    return Option.map(idOf(node, attribute), (id) => ({ id, model: textModel(node, $from.start(depth)) }))
  })
}

const fragment = (id: string, attribute: string, refinedBy: TextAnchor.Selector): TextAnchor.FragmentSelector => ({
  type: "FragmentSelector",
  value: id,
  ...(attribute === defaultAttribute && { conformsTo: fragmentSpecification }),
  refinedBy
})

const pointSelector = (
  doc: Node<any, any>,
  pos: number,
  side: "start" | "end",
  attribute: string
): Option.Option<TextAnchor.FragmentSelector> =>
  Option.map(blockAround(doc, pos, pos, attribute), ({ id, model }) => {
    const at = TextAnchor.codePointOffset(model.text, indexOfPos(model, pos, side))
    return fragment(id, attribute, { type: "TextPositionSelector", start: at, end: at })
  })

const blockSelectors = (
  doc: Node<any, any>,
  range: DocRange,
  options: DescribeOptions,
  attribute: string
): ReadonlyArray<TextAnchor.Selector> =>
  Option.match(blockAround(doc, range.from, range.to, attribute), {
    onSome: ({ id, model }) => {
      const { position, quote } = TextAnchor.describe(
        model.text,
        {
          start: TextAnchor.codePointOffset(model.text, indexOfPos(model, range.from, "start")),
          end: TextAnchor.codePointOffset(model.text, indexOfPos(model, range.to, "end"))
        },
        options
      )
      return [fragment(id, attribute, quote), fragment(id, attribute, position)]
    },
    onNone: () =>
      Option.toArray(
        Option.map(
          Option.all([
            pointSelector(doc, range.from, "start", attribute),
            pointSelector(doc, range.to, "end", attribute)
          ]),
          ([startSelector, endSelector]): TextAnchor.RangeSelector => ({
            type: "RangeSelector",
            startSelector,
            endSelector
          })
        )
      )
  })

/**
 * The selectors for the text from `from` to `to` in `doc`: a
 * `TextQuoteSelector` and a `TextPositionSelector` over the document's
 * text, the selectors `TextSelection.describe` makes over the rendered
 * page. Then, unless `structure` is `false`: where both ends sit in one
 * block with an id, a `FragmentSelector` naming it for each of a quote and
 * a position inside it; where they sit in different ones, a
 * `RangeSelector` from a `FragmentSelector` for each, refined by a
 * position inside that block. `None` when the range covers no text.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { describe } from "@thomasfosterau/effect-richtext/Annotation"
 * import { withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe(withBlockIds({ nodes, marks }))
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", attrs: { id: "intro" }, content: [{ type: "text", text: "Call me Ishmael." }] }]
 * })
 * const selectors = Option.getOrThrow(describe(doc, 9, 16))
 * assert.deepStrictEqual(selectors[2], {
 *   type: "FragmentSelector",
 *   value: "intro",
 *   conformsTo: "http://tools.ietf.org/rfc/rfc3236",
 *   refinedBy: { type: "TextQuoteSelector", exact: "Ishmael", prefix: "Call me ", suffix: "." }
 * })
 * ```
 *
 * @since 0.10.0
 * @category describing
 */
export const describe = (
  doc: Node<any, any>,
  from: number,
  to: number,
  options: DescribeOptions = {}
): Option.Option<ReadonlyArray<TextAnchor.Selector>> => {
  const model = textModel(doc, 0)
  const start = indexOfPos(model, from, "start")
  const end = indexOfPos(model, to, "end")
  if (end <= start) return Option.none()
  const { position, quote } = TextAnchor.describe(
    model.text,
    { start: TextAnchor.codePointOffset(model.text, start), end: TextAnchor.codePointOffset(model.text, end) },
    options
  )
  const structural =
    options.structure === false ? [] : blockSelectors(doc, { from, to }, options, options.attribute ?? defaultAttribute)
  return Option.some([quote, position, ...structural])
}

// ---------------------------------------------------------------------------
// Anchor
// ---------------------------------------------------------------------------

/**
 * What `anchor` reads: `TextAnchor`'s thresholds and the block id
 * attribute.
 *
 * @since 0.10.0
 * @category models
 */
export interface AnchorOptions extends TextAnchor.AnchorOptions {
  readonly attribute?: string
}

/**
 * A passage found again: its document range, how it was found and its
 * score, as `TextAnchor.Anchored` reports them.
 *
 * @since 0.10.0
 * @category models
 */
export interface Anchored extends DocRange {
  readonly method: TextAnchor.Anchored["method"]
  readonly score: number
}

type Found = Result.Result<Anchored, TextAnchor.AnchorError>

const notFound: Found = Result.fail(new TextAnchor.AnchorError({ reason: "NotFound" }))
const noTextSelector: Found = Result.fail(new TextAnchor.AnchorError({ reason: "NoTextSelector" }))

/** The specifications whose fragment identifiers are element ids: HTML's, and XHTML's (RFC 3236). */
const HTML_FRAGMENT = /html|rfc3236/i

/** A block named by a selector, and the selector that refines it. */
interface BlockTarget {
  readonly id: string
  readonly refinedBy: Option.Option<TextAnchor.Selector>
}

const CSS_ID = /^#(-?[A-Za-z_][\w-]*)$/
const CSS_ID_ATTRIBUTE = /^\[id="((?:[^"\\]|\\.)*)"\]$/

/** The id an id-only CSS selector (`#intro`, `[id="1st"]`, as `TextSelection` writes them) names. */
const cssId = (value: string): Option.Option<string> =>
  Option.orElse(
    Option.map(Option.fromNullOr(CSS_ID.exec(value)), (match) => match[1]),
    () => Option.map(Option.fromNullOr(CSS_ID_ATTRIBUTE.exec(value)), (match) => match[1].replace(/\\(.)/g, "$1"))
  )

/**
 * The block a selector names: a `FragmentSelector` with an element id
 * (or no specification), or, when blocks carry their id as the HTML `id`,
 * a CSS selector of an id alone.
 */
const blockTarget = (selector: TextAnchor.Selector, attribute: string): Option.Option<BlockTarget> => {
  const refinedBy = Option.fromUndefinedOr(selector.refinedBy)
  if (selector.type === "FragmentSelector") {
    return selector.conformsTo === undefined || HTML_FRAGMENT.test(selector.conformsTo)
      ? Option.some({ id: selector.value, refinedBy })
      : Option.none()
  }
  return selector.type === "CssSelector" && attribute === defaultAttribute
    ? Option.map(cssId(selector.value), (id) => ({ id, refinedBy }))
    : Option.none()
}

const anchorIn = (model: TextModel, selectors: ReadonlyArray<TextAnchor.Selector>, options: AnchorOptions): Found =>
  Result.flatMap(TextAnchor.anchor(model.text, selectors, options), (found) =>
    Option.match(Option.all([positionIn(model, found.start, "start"), positionIn(model, found.end, "end")]), {
      // A passage in a block with no text.
      onNone: () => notFound,
      onSome: ([from, to]) => Result.succeed({ from, to, method: found.method, score: found.score })
    })
  )

const blockModel = (doc: Node<any, any>, id: string, attribute: string): Option.Option<TextModel> =>
  Option.map(find(doc, id, { attribute }), ({ node, pos }) => textModel(node, pos + 1))

/** The first block `targets` name that is in `doc`, with the selectors refining it anchored together in its text. */
const anchorTargets = (
  doc: Node<any, any>,
  targets: ReadonlyArray<BlockTarget>,
  options: AnchorOptions,
  attribute: string
): Found =>
  Option.match(
    Array.findFirst(targets, (first) =>
      Option.map(blockModel(doc, first.id, attribute), (model) => ({ id: first.id, model }))
    ),
    {
      onNone: () => notFound,
      onSome: ({ id, model }) => {
        const refinements = Array.flatMap(targets, (target) =>
          target.id === id ? Option.toArray(target.refinedBy) : []
        )
        return Array.isReadonlyArrayNonEmpty(refinements)
          ? anchorIn(model, refinements, options)
          : Option.match(Option.all([Array.head(model.segments), Array.last(model.segments)]), {
              onNone: () => notFound,
              onSome: ([first, last]) =>
                Result.succeed({ from: first.pos, to: last.pos + last.end - last.start, method: "position", score: 1 })
            })
      }
    }
  )

const anchorRange = (
  doc: Node<any, any>,
  selector: TextAnchor.RangeSelector,
  options: AnchorOptions,
  attribute: string
): Found => {
  const start = blockTarget(selector.startSelector, attribute)
  const end = blockTarget(selector.endSelector, attribute)
  if (Option.isNone(start) || Option.isNone(end)) return noTextSelector
  return Result.flatMap(anchorTargets(doc, [start.value], options, attribute), (from) =>
    Result.flatMap(anchorTargets(doc, [end.value], options, attribute), (to) =>
      from.from <= to.from
        ? Result.succeed({
            from: from.from,
            to: to.from,
            method: from.method === "position" ? to.method : from.method,
            score: Math.min(from.score, to.score)
          })
        : notFound
    )
  )
}

/** The passage the block selectors place, or `NoTextSelector` when there are none. */
const anchorStructure = (
  doc: Node<any, any>,
  selectors: ReadonlyArray<TextAnchor.Selector>,
  options: AnchorOptions,
  attribute: string
): Found => {
  const targets = Array.flatMap(selectors, (selector) => Option.toArray(blockTarget(selector, attribute)))
  const ranges = Array.filter(
    selectors,
    (selector): selector is TextAnchor.RangeSelector => selector.type === "RangeSelector"
  )
  const results: ReadonlyArray<Found> = [
    ...(Array.isReadonlyArrayNonEmpty(targets) ? [anchorTargets(doc, targets, options, attribute)] : []),
    ...Array.map(ranges, (range) => anchorRange(doc, range, options, attribute))
  ]
  return Option.getOrElse(
    Option.orElse(Array.findFirst(results, Result.isSuccess), () =>
      Array.findFirst(results, (result) => Result.isFailure(result) && result.failure.reason === "NotFound")
    ),
    () => noTextSelector
  )
}

/**
 * Finds the passage `selectors` describe in `doc`. Block selectors come
 * first: a `FragmentSelector` naming a block id (or, for blocks that keep
 * their id in `id`, a CSS selector of the id alone, as `TextSelection`
 * writes), with the text selectors that refine it anchored together in
 * that block's text, or a `RangeSelector` of those. When the block is gone or the match there is
 * only approximate, the text selectors are anchored over the whole
 * document, in `TextAnchor.anchor`'s order: an exact match there wins,
 * and of two approximate ones the better scoring, the block's on a tie. A
 * passage that is gone fails with `TextAnchor.AnchorError` (`NotFound`),
 * so the caller can show the annotation as orphaned; `NoTextSelector` when
 * nothing here describes text.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import * as Result from "effect/Result"
 * import { anchor, describe } from "@thomasfosterau/effect-richtext/Annotation"
 * import { withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe(withBlockIds({ nodes, marks }))
 * const paragraph = (id: string, text: string) => ({
 *   type: "paragraph",
 *   attrs: { id },
 *   content: [{ type: "text", text }]
 * })
 * const doc = schema.nodeFromJSONUnsafe({ type: "doc", content: [paragraph("a", "one"), paragraph("b", "one")] })
 * const selectors = Option.getOrThrow(describe(doc, 6, 9))
 * const found = Result.getOrThrow(anchor(doc, selectors))
 * assert.deepStrictEqual([found.from, found.to, found.method], [6, 9, "position"])
 * ```
 *
 * @since 0.10.0
 * @category anchoring
 */
export const anchor = (
  doc: Node<any, any>,
  selectors: TextAnchor.Selector | ReadonlyArray<TextAnchor.Selector>,
  options: AnchorOptions = {}
): Found => {
  const all = Array.ensure(selectors)
  const structural = anchorStructure(doc, all, options, options.attribute ?? defaultAttribute)
  if (Result.isSuccess(structural) && structural.success.method !== "fuzzy") return structural
  const textual = anchorIn(textModel(doc, 0), all, options)
  if (Result.isFailure(textual)) {
    return Result.isSuccess(structural) || textual.failure.reason === "NoTextSelector" ? structural : textual
  }
  // An approximate match in the block loses to an exact one anywhere, and to a better approximate one.
  return Result.isSuccess(structural) &&
    textual.success.method === "fuzzy" &&
    structural.success.score >= textual.success.score
    ? structural
    : textual
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

/**
 * Maps a range through a change (a step's map, or a transaction's
 * `mapping`, one step at a time): text inserted at either edge stays
 * outside it. `None` once a step removes all of its text, replacing it
 * included.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { mapRange } from "@thomasfosterau/effect-richtext/Annotation"
 * import { StepMap } from "@thomasfosterau/effect-richtext/Transform"
 *
 * // Two characters inserted at position 1, before the range.
 * assert.deepStrictEqual(mapRange({ from: 3, to: 6 }, new StepMap([1, 0, 2])), Option.some({ from: 5, to: 8 }))
 * // Positions 2 to 7 deleted, over the whole range.
 * assert.deepStrictEqual(mapRange({ from: 3, to: 6 }, new StepMap([2, 5, 0])), Option.none())
 * ```
 *
 * @since 0.10.0
 * @category mapping
 */
export const mapRange = (range: DocRange, mapping: Mappable): Option.Option<DocRange> =>
  mapping instanceof Mapping
    ? Array.reduce(mapping.maps.slice(mapping.from, mapping.to), Option.some(range), (current, map) =>
        Option.flatMap(current, (docRange) => mapStep(docRange, map))
      )
    : mapStep(range, mapping)

const mapStep = (range: DocRange, map: Mappable): Option.Option<DocRange> => {
  const from = map.mapResult(range.from, 1)
  const to = map.mapResult(range.to, -1)
  return from.pos < to.pos && !(from.deletedAfter && to.deletedBefore)
    ? Option.some({ from: from.pos, to: to.pos })
    : Option.none()
}

// ---------------------------------------------------------------------------
// Highlights
// ---------------------------------------------------------------------------

/**
 * An anchored annotation shown in an editor: its `id`, its range and any
 * attributes its decoration adds.
 *
 * @since 0.10.0
 * @category models
 */
export interface Highlight extends DocRange {
  readonly id: string
  readonly attrs?: DecorationAttrs
}

/**
 * The state of the `highlights` plugin: the highlights in place, the ids
 * of those whose text edits removed, and their decorations.
 *
 * @since 0.10.0
 * @category models
 */
export interface HighlightsState {
  readonly highlights: ReadonlyArray<Highlight>
  readonly removed: ReadonlyArray<string>
  readonly decorations: DecorationSet
}

/**
 * What a transaction tells the `highlights` plugin, set as its meta by
 * `setHighlights`, `addHighlights` and `removeHighlights`.
 *
 * @since 0.10.0
 * @category models
 */
export type HighlightsAction =
  | { readonly _tag: "Set"; readonly highlights: ReadonlyArray<Highlight> }
  | { readonly _tag: "Add"; readonly highlights: ReadonlyArray<Highlight> }
  | { readonly _tag: "Remove"; readonly ids: ReadonlyArray<string> }

/**
 * Options for `highlights`.
 *
 * @since 0.10.0
 * @category models
 */
export interface HighlightsOptions {
  /** The class of a highlight's decoration. Defaults to `"annotation"`. */
  readonly className?: string
  /** Highlights to show from the start. */
  readonly highlights?: ReadonlyArray<Highlight>
}

/**
 * The plugin key of `highlights`.
 *
 * @since 0.10.0
 * @category plugins
 */
export const highlightsKey: PluginKey<HighlightsState> = new PluginKey<HighlightsState>("annotationHighlights")

const decorationsOf = (doc: Node<any, any>, list: ReadonlyArray<Highlight>, className: string): DecorationSet =>
  DecorationSet.create(
    doc,
    Array.map(list, (highlight) =>
      Decoration.inline(highlight.from, highlight.to, {
        class: className,
        "data-annotation": highlight.id,
        ...highlight.attrs
      })
    )
  )

const inDoc =
  (doc: Node<any, any>) =>
  (highlight: Highlight): boolean =>
    highlight.from >= 0 && highlight.from < highlight.to && highlight.to <= doc.content.size

const applyAction = (list: ReadonlyArray<Highlight>, action: HighlightsAction): ReadonlyArray<Highlight> =>
  Match.valueTags(action, {
    Set: ({ highlights: next }) => next,
    Add: ({ highlights: added }) => {
      const ids = Array.map(added, (highlight) => highlight.id)
      return [...Array.filter(list, (highlight) => !Array.contains(ids, highlight.id)), ...added]
    },
    Remove: ({ ids }) => Array.filter(list, (highlight) => !Array.contains(ids, highlight.id))
  })

const step = (tr: Transaction<any>, current: HighlightsState, className: string): HighlightsState => {
  const action = tr.getMeta<HighlightsAction>(highlightsKey)
  if (!tr.docChanged && Option.isNone(action)) return current
  const mapped = tr.docChanged
    ? Array.map(current.highlights, (highlight) =>
        Option.map(mapRange(highlight, tr.mapping), (range) => ({ ...highlight, ...range }))
      )
    : Array.map(current.highlights, Option.some)
  const removedNow = Array.flatMap(Array.zip(current.highlights, mapped), ([highlight, range]) =>
    Option.isNone(range) ? [highlight.id] : []
  )
  const kept = Array.getSomes(mapped)
  const next = Option.match(action, {
    onNone: () => kept,
    onSome: (highlightsAction) => applyAction(kept, highlightsAction)
  })
  const valid = Array.filter(next, inDoc(tr.doc))
  const present = Array.map(valid, (highlight) => highlight.id)
  return {
    highlights: valid,
    removed: Array.dedupe([...Array.filter(current.removed, (id) => !Array.contains(present, id)), ...removedNow]),
    decorations: decorationsOf(tr.doc, valid, className)
  }
}

/**
 * Shows anchored annotations as inline decorations, with a class
 * (`"annotation"` by default) and a `data-annotation` attribute holding
 * each one's id. The plugin maps the ranges through every transaction, so
 * they follow edits without anchoring again; a highlight whose text an
 * edit removed leaves the decorations and its id joins `removed`, for the
 * caller to show the annotation as orphaned. Change the set with
 * `setHighlights`, `addHighlights` and `removeHighlights`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { Effect } from "effect"
 * import { getHighlights, highlights, removedHighlights } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", content: [{ type: "text", text: "Call me Ishmael." }] }]
 * })
 * const program = Effect.gen(function*() {
 *   const state = yield* EditorState.create({
 *     doc,
 *     plugins: [highlights({ highlights: [{ id: "a1", from: 9, to: 16 }] })]
 *   })
 *   const moved = yield* state.apply(state.tr.insertTextUnsafe("So ", 1))
 *   assert.deepStrictEqual(getHighlights(moved), [{ id: "a1", from: 12, to: 19 }])
 *   const gone = yield* moved.apply(moved.tr.deleteUnsafe(12, 19))
 *   assert.deepStrictEqual(removedHighlights(gone), ["a1"])
 * })
 * Effect.runSync(program)
 * ```
 *
 * @since 0.10.0
 * @category plugins
 */
export const highlights = (options: HighlightsOptions = {}): Plugin<HighlightsState, any> => {
  const className = options.className ?? "annotation"
  return new Plugin<HighlightsState, any>({
    key: highlightsKey,
    state: {
      init: (_config, state) => {
        const valid = Array.filter(options.highlights ?? [], inDoc(state.doc))
        return { highlights: valid, removed: [], decorations: decorationsOf(state.doc, valid, className) }
      },
      apply: (tr, current) => step(tr, current, className)
    },
    props: {
      decorations: (state) =>
        Option.match(highlightsKey.getState(state), {
          onNone: () => DecorationSet.empty,
          onSome: ({ decorations }) => decorations
        })
    }
  })
}

/**
 * Replaces the highlights, in `tr`.
 *
 * @since 0.10.0
 * @category plugins
 */
export const setHighlights = <T extends Transaction<any>>(tr: T, list: ReadonlyArray<Highlight>): T =>
  tr.setMeta(highlightsKey, { _tag: "Set", highlights: list } satisfies HighlightsAction)

/**
 * Adds highlights, in `tr`, replacing any with the same id.
 *
 * @since 0.10.0
 * @category plugins
 */
export const addHighlights = <T extends Transaction<any>>(tr: T, list: ReadonlyArray<Highlight>): T =>
  tr.setMeta(highlightsKey, { _tag: "Add", highlights: list } satisfies HighlightsAction)

/**
 * Removes the highlights with the given ids, in `tr`.
 *
 * @since 0.10.0
 * @category plugins
 */
export const removeHighlights = <T extends Transaction<any>>(tr: T, ids: ReadonlyArray<string>): T =>
  tr.setMeta(highlightsKey, { _tag: "Remove", ids } satisfies HighlightsAction)

/**
 * The highlights in place in `state`, mapped through its edits; empty
 * without the `highlights` plugin.
 *
 * @since 0.10.0
 * @category getters
 */
export const getHighlights = (state: EditorState<any, any, any>): ReadonlyArray<Highlight> =>
  Option.match(highlightsKey.getState(state), {
    onNone: () => [],
    onSome: (highlightsState) => highlightsState.highlights
  })

/**
 * The ids of the highlights whose text edits removed in `state`, until
 * they are set again.
 *
 * @since 0.10.0
 * @category getters
 */
export const removedHighlights = (state: EditorState<any, any, any>): ReadonlyArray<string> =>
  Option.match(highlightsKey.getState(state), {
    onNone: () => [],
    onSome: (highlightsState) => highlightsState.removed
  })

/**
 * What `anchorHighlights` found: the highlights it could place, and the ids
 * of the annotations it couldn't.
 *
 * @since 0.10.0
 * @category anchoring
 */
export interface AnchoredHighlights {
  readonly highlights: ReadonlyArray<Highlight>
  readonly orphans: ReadonlyArray<string>
}

/**
 * Anchors each annotation's selectors in `doc`, as highlights for
 * `highlights`, with the ids of those that did not anchor as `orphans`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { anchorHighlights } from "@thomasfosterau/effect-richtext/Annotation"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", content: [{ type: "text", text: "Call me Ishmael." }] }]
 * })
 * const { highlights, orphans } = anchorHighlights(doc, [
 *   { id: "a1", selectors: [{ type: "TextQuoteSelector", exact: "Ishmael" }] },
 *   { id: "a2", selectors: [{ type: "TextQuoteSelector", exact: "a white whale" }] }
 * ])
 * assert.deepStrictEqual(highlights, [{ id: "a1", from: 9, to: 16 }])
 * assert.deepStrictEqual(orphans, ["a2"])
 * ```
 *
 * @since 0.10.0
 * @category anchoring
 */
export const anchorHighlights = (
  doc: Node<any, any>,
  annotations: ReadonlyArray<{
    readonly id: string
    readonly selectors: TextAnchor.Selector | ReadonlyArray<TextAnchor.Selector>
    readonly attrs?: DecorationAttrs
  }>,
  options: AnchorOptions = {}
): AnchoredHighlights => {
  const [found, orphans] = Array.partition(annotations, (annotation) =>
    Result.match(anchor(doc, annotation.selectors, options), {
      onFailure: () => Result.fail(annotation.id),
      onSuccess: ({ from, to }) =>
        Result.succeed({
          id: annotation.id,
          from,
          to,
          ...(annotation.attrs !== undefined && { attrs: annotation.attrs })
        })
    })
  )
  return { highlights: found, orphans }
}
