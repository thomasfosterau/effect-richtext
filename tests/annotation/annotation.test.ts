import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import { assert, describe, expect, it } from "vite-plus/test"
import type * as TextAnchor from "@thomasfosterau/effect-ext/TextAnchor"
import * as TextSelection from "@thomasfosterau/effect-platform-browser/TextSelection"
import * as Annotation from "@thomasfosterau/effect-richtext/Annotation"
import * as BlockId from "@thomasfosterau/effect-richtext/BlockId"
import { joinBackward, splitBlock } from "@thomasfosterau/effect-richtext/Commands"
import { toHTML } from "@thomasfosterau/effect-richtext/Html"
import { DocSchema, type Node, type NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { EditorState, TextSelection as EditorSelection } from "@thomasfosterau/effect-richtext/State"
import { run } from "../commands/apply.ts"

const schema = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }))

const t = (text: string): NodeJSON => ({ type: "text", text })
const p = (id: string, ...content: ReadonlyArray<NodeJSON>): NodeJSON => ({ type: "paragraph", attrs: { id }, content })
/** A paragraph without an id. */
const bare = (...content: ReadonlyArray<NodeJSON>): NodeJSON => ({ type: "paragraph", content })
const doc = (...content: ReadonlyArray<NodeJSON>): Node<any> => schema.nodeFromJSONUnsafe({ type: "doc", content })

const some = <A>(option: Option.Option<A>): A => Option.getOrElse(option, () => assert.fail("expected Some"))
const ok = <A, E>(result: Result.Result<A, E>): A => Result.getOrElse(result, () => assert.fail("expected Success"))

const between = (d: Node<any>, found: Annotation.Anchored): string =>
  d.textBetween(found.from, found.to, "\n", (leaf) => (leaf.type.name === "hard_break" ? "\n" : ""))

const anchored = (d: Node<any>, selectors: ReadonlyArray<TextAnchor.Selector>): Annotation.Anchored =>
  ok(Annotation.anchor(d, selectors))

const ishmael = () => doc(p("a", t("Chapter one")), p("b", t("Call me Ishmael. Some years ago.")))

/** The position of the first occurrence of `text` in `d`. */
const at = (d: Node<any>, text: string): number => {
  let found = -1
  d.descendants((node, pos) => {
    if (found < 0 && node.isTextNode() && node.text.includes(text)) found = pos + node.text.indexOf(text)
    return found < 0
  })
  return found
}

describe("text", () => {
  it("separates blocks and hard breaks with one newline, and skips empty blocks", () => {
    const d = doc(
      { type: "heading", attrs: { id: null, level: 1 }, content: [t("Title")] },
      bare(),
      {
        type: "blockquote",
        attrs: { id: null },
        content: [bare(t("One"), { type: "hard_break" }, t("two")), bare(t("three"))]
      },
      { type: "horizontal_rule", attrs: { id: null } },
      { type: "code_block", attrs: { id: null }, content: [t("a\nb")] },
      bare({ type: "image", attrs: { src: "https://example.com/x.png" } }, t("after"))
    )
    expect(Annotation.text(d)).toBe("Title\nOne\ntwo\nthree\na\nb\nafter")
  })

  it("starts with no separator before leading empty blocks", () => {
    expect(Annotation.text(doc(bare(), bare(t("x"))))).toBe("x")
    expect(Annotation.text(doc(bare()))).toBe("")
  })

  it("is the text TextSelection reads from the rendered page", () => {
    const d = doc(
      { type: "heading", attrs: { id: "h", level: 2 }, content: [t("Heading")] },
      p("a", t("One "), { type: "text", text: "two", marks: [{ type: "em" }] }, { type: "hard_break" }, t("three")),
      bare(),
      {
        type: "blockquote",
        attrs: { id: null },
        content: [{ type: "blockquote", attrs: { id: null }, content: [bare(t("deep"))] }]
      },
      { type: "code_block", attrs: { id: "c" }, content: [t("x = 1\ny = 2")] }
    )
    const root = document.createElement("article")
    root.innerHTML = toHTML(d)
    expect(TextSelection.text(root)).toBe(Annotation.text(d))
  })
})

describe("offsetOf and positionOf", () => {
  const d = doc(bare(t("🎉 one")), bare(t("two")))

  it("count code points, with one for each separator", () => {
    expect(Annotation.offsetOf(d, 1)).toBe(0)
    expect(Annotation.offsetOf(d, 4)).toBe(2)
    expect(Annotation.offsetOf(d, 9)).toBe(6)
    expect(Annotation.positionOf(d, 2)).toEqual(Option.some(4))
    expect(Annotation.positionOf(d, 6)).toEqual(Option.some(9))
  })

  it("take a position between texts from the side asked for", () => {
    // Position 7 is the end of the first paragraph: its text from the end side, the next text from the start.
    expect(Annotation.offsetOf(d, 7, "end")).toBe(5)
    expect(Annotation.offsetOf(d, 7)).toBe(6)
    expect(Annotation.offsetOf(d, 8)).toBe(6)
    expect(Annotation.offsetOf(d, 8, "end")).toBe(5)
    expect(Annotation.offsetOf(d, 0, "end")).toBe(0)
    expect(Annotation.offsetOf(d, d.content.size)).toBe(9)
    // The separator's offset is the start of the next text, or the end of the previous one.
    expect(Annotation.positionOf(d, 5)).toEqual(Option.some(9))
    expect(Annotation.positionOf(d, 5, "end")).toEqual(Option.some(7))
    expect(Annotation.positionOf(d, 9)).toEqual(Option.some(12))
    expect(Annotation.positionOf(d, 0, "end")).toEqual(Option.some(1))
  })

  it("refuse offsets past the text and documents without text", () => {
    expect(Annotation.positionOf(d, 10)).toEqual(Option.none())
    expect(Annotation.positionOf(d, -1)).toEqual(Option.none())
    expect(Annotation.positionOf(doc(bare()), 0)).toEqual(Option.none())
  })
})

describe("Annotation.describe", () => {
  it("is None for a range with no text", () => {
    const d = ishmael()
    expect(Annotation.describe(d, 5, 5)).toEqual(Option.none())
    // From the end of one paragraph to the start of the next covers only the separator.
    expect(Annotation.describe(d, 12, 14)).toEqual(Option.none())
  })

  it("quotes the document, then names the block around the range", () => {
    const d = ishmael()
    const from = at(d, "Ishmael")
    const selectors = some(Annotation.describe(d, from, from + 7, { context: 8 }))
    expect(selectors).toEqual([
      { type: "TextQuoteSelector", exact: "Ishmael", prefix: "Call me ", suffix: ". Some y" },
      { type: "TextPositionSelector", start: 20, end: 27 },
      {
        type: "FragmentSelector",
        value: "b",
        conformsTo: Annotation.fragmentSpecification,
        refinedBy: { type: "TextQuoteSelector", exact: "Ishmael", prefix: "Call me ", suffix: ". Some y" }
      },
      {
        type: "FragmentSelector",
        value: "b",
        conformsTo: Annotation.fragmentSpecification,
        refinedBy: { type: "TextPositionSelector", start: 8, end: 15 }
      }
    ])
  })

  it("spans blocks with a range of block positions", () => {
    const d = ishmael()
    const selectors = some(Annotation.describe(d, at(d, "one"), at(d, " me")))
    expect(selectors[0]).toMatchObject({ type: "TextQuoteSelector", exact: "one\nCall" })
    expect(selectors[2]).toEqual({
      type: "RangeSelector",
      startSelector: {
        type: "FragmentSelector",
        value: "a",
        conformsTo: Annotation.fragmentSpecification,
        refinedBy: { type: "TextPositionSelector", start: 8, end: 8 }
      },
      endSelector: {
        type: "FragmentSelector",
        value: "b",
        conformsTo: Annotation.fragmentSpecification,
        refinedBy: { type: "TextPositionSelector", start: 4, end: 4 }
      }
    })
  })

  it("leaves the block selectors out without ids, or when asked to", () => {
    const plain = doc(bare(t("one two")))
    expect(some(Annotation.describe(plain, 1, 4))).toHaveLength(2)
    expect(some(Annotation.describe(ishmael(), 14, 18, { structure: false }))).toHaveLength(2)
    // One end in a block with an id and the other not: no range.
    const mixed = doc(p("a", t("one")), bare(t("two")))
    expect(some(Annotation.describe(mixed, 1, 8))).toHaveLength(2)
  })

  it("names the block by another attribute without claiming an HTML id", () => {
    const custom = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }, { attribute: "block" }))
    const d = custom.nodeFromJSONUnsafe({
      type: "doc",
      content: [{ type: "paragraph", attrs: { block: "x" }, content: [t("one two")] }]
    })
    const selectors = some(Annotation.describe(d, 5, 8, { attribute: "block" }))
    expect(selectors[2]).toEqual({
      type: "FragmentSelector",
      value: "x",
      refinedBy: { type: "TextQuoteSelector", exact: "two", prefix: "one ", suffix: "" }
    })
    expect(ok(Annotation.anchor(d, Arr.drop(selectors, 2), { attribute: "block" }))).toMatchObject({
      from: 5,
      to: 8
    })
  })
})

const selectorsFor = (d: Node<any>, text: string) => {
  const from = at(d, text)
  return some(Annotation.describe(d, from, from + text.length))
}

const cursor = (state: EditorState<any>, pos: number) =>
  state.applyUnsafe(state.tr.setSelectionUnsafe(EditorSelection.createUnsafe(state.doc, pos)))

const isRange = (selector: TextAnchor.Selector): selector is TextAnchor.RangeSelector =>
  selector.type === "RangeSelector"

describe("anchor", () => {
  it("finds the passage after edits before, inside and after it", () => {
    const original = ishmael()
    const selectors = selectorsFor(original, "Ishmael")
    const before = doc(
      p("z", t("Preface")),
      p("a", t("Chapter one")),
      p("b", t("So, call me Ishmael. Some years ago."))
    )
    expect(between(before, anchored(before, selectors))).toBe("Ishmael")
    const after = doc(p("a", t("Chapter one")), p("b", t("Call me Ishmael. Some years ago, never mind.")))
    expect(anchored(after, selectors)).toMatchObject({ method: "position" })
    const inside = doc(p("a", t("Chapter one")), p("b", t("Call me Ishmail. Some years ago.")))
    const fuzzy = anchored(inside, selectors)
    expect([between(inside, fuzzy), fuzzy.method]).toEqual(["Ishmail", "fuzzy"])
  })

  it("follows the block when the same text is elsewhere", () => {
    const d = doc(p("a", t("one")), p("b", t("one")))
    const selectors = some(Annotation.describe(d, 6, 9))
    const moved = doc(p("x", t("new")), p("a", t("one, edited")), p("b", t("and one")))
    expect(anchored(moved, selectors)).toMatchObject({ from: 23, to: 26 })
  })

  it("falls back to the document when the block is gone", () => {
    const selectors = selectorsFor(ishmael(), "Ishmael")
    const d = doc(p("c", t("Call me Ishmael.")))
    expect(between(d, anchored(d, selectors))).toBe("Ishmael")
  })

  it("prefers an exact match in the document to an approximate one in the block", () => {
    const selectors = selectorsFor(ishmael(), "Ishmael")
    const d = doc(p("a", t("Chapter one")), p("b", t("Call me Ishmail.")), p("c", t("Call me Ishmael.")))
    expect(anchored(d, selectors)).toMatchObject({ method: "quote", from: at(d, "Ishmael") })
  })

  it("keeps the block's approximate match when the document has no better one", () => {
    const selectors = selectorsFor(ishmael(), "Ishmael")
    const d = doc(p("b", t("Call me Ishmail.")), p("a", t("Chapter one")))
    expect(anchored(d, selectors)).toMatchObject({ method: "fuzzy", from: at(d, "Ishmail") })
  })

  it("survives the block being split and merged", () => {
    const counter = (() => {
      let n = 0
      return () => `new${++n}`
    })()
    const start = EditorState.createUnsafe({ doc: ishmael(), plugins: [BlockId.blockIdPlugin({ generate: counter })] })
    const selectors = selectorsFor(start.doc, "Ishmael")
    // Split before the passage: it moves to a block with a new id.
    const split = run(cursor(start, at(start.doc, "me Ishmael")), splitBlock)
    expect(between(split.doc, anchored(split.doc, selectors))).toBe("Ishmael")
    // Merge it back into the block before the first paragraph's.
    const merged = run(cursor(split, at(split.doc, "me Ishmael")), joinBackward)
    expect(between(merged.doc, anchored(merged.doc, selectors))).toBe("Ishmael")
    // Split inside the passage: what is left is approximate.
    const inside = run(cursor(start, at(start.doc, "mael")), splitBlock)
    const found = anchored(inside.doc, selectors)
    expect([between(inside.doc, found), found.method]).toEqual(["Ish\nmael", "fuzzy"])
  })

  it("follows a block range", () => {
    const d = ishmael()
    const selectors = Arr.drop(some(Annotation.describe(d, at(d, "one"), at(d, " me"))), 2)
    expect(between(d, anchored(d, selectors))).toBe("one\nCall")
    const range = some(Arr.findFirst(selectors, isRange))
    const reversed: TextAnchor.RangeSelector = {
      type: "RangeSelector",
      startSelector: range.endSelector,
      endSelector: range.startSelector
    }
    expect(Result.getFailure(Annotation.anchor(d, reversed)).pipe(Option.map((e) => e.reason))).toEqual(
      Option.some("NotFound")
    )
    // A range of quotes is the document's.
    const quotes: TextAnchor.RangeSelector = {
      type: "RangeSelector",
      startSelector: { type: "TextQuoteSelector", exact: "Call" },
      endSelector: { type: "TextQuoteSelector", exact: "." }
    }
    expect(between(d, anchored(d, [quotes]))).toBe("Call me Ishmael")
  })

  it("takes a bare block fragment as the block's text", () => {
    const d = ishmael()
    const fragment: TextAnchor.FragmentSelector = { type: "FragmentSelector", value: "a" }
    expect(between(d, anchored(d, [fragment]))).toBe("Chapter one")
    const empty = doc(p("e"))
    expect(Result.isFailure(Annotation.anchor(empty, [fragment]))).toBe(true)
    expect(Result.isFailure(Annotation.anchor(empty, [{ type: "FragmentSelector", value: "e" }]))).toBe(true)
  })

  it("reports what it could not follow", () => {
    const d = ishmael()
    const reason = (selectors: ReadonlyArray<TextAnchor.Selector>) =>
      Result.getFailure(Annotation.anchor(d, selectors)).pipe(Option.map((e) => e.reason))
    expect(reason([{ type: "CssSelector", value: "p.a" }])).toEqual(Option.some("NoTextSelector"))
    expect(reason([{ type: "CssSelector", value: "#gone" }])).toEqual(Option.some("NotFound"))
    expect(
      reason([{ type: "FragmentSelector", value: "page=2", conformsTo: "http://tools.ietf.org/rfc/rfc3778" }])
    ).toEqual(Option.some("NoTextSelector"))
    expect(
      reason([{ type: "FragmentSelector", value: "gone", refinedBy: { type: "TextQuoteSelector", exact: "x" } }])
    ).toEqual(Option.some("NotFound"))
    expect(reason([{ type: "TextQuoteSelector", exact: "a white whale" }])).toEqual(Option.some("NotFound"))
    expect(
      reason([
        {
          type: "RangeSelector",
          startSelector: { type: "CssSelector", value: "p.a" },
          endSelector: { type: "FragmentSelector", value: "b" }
        }
      ])
    ).toEqual(Option.some("NoTextSelector"))
  })
})

describe("with the rendered page", () => {
  const d = doc(
    p("a", t("Chapter one")),
    p(
      "b",
      t("Call me "),
      { type: "text", text: "Ishmael", marks: [{ type: "strong" }] },
      t(". Some"),
      { type: "hard_break" },
      t("years ago.")
    )
  )
  const rendered = () => {
    const root = document.createElement("article")
    root.innerHTML = toHTML(d)
    return root
  }

  it("anchors the page's selectors in the document", () => {
    const root = rendered()
    const range = document.createRange()
    range.selectNodeContents(some(Option.fromNullishOr(root.querySelector("strong"))))
    const selectors = some(TextSelection.describe(root, range))
    expect(between(d, anchored(d, selectors))).toBe("Ishmael")
    const across = document.createRange()
    across.setStart(some(Option.fromNullishOr(root.querySelector("#a")?.firstChild)), 8)
    across.setEnd(some(Option.fromNullishOr(root.querySelector("#b")?.lastChild)), 5)
    const spanning = some(TextSelection.describe(root, across))
    expect(between(d, anchored(d, spanning))).toBe("one\nCall me Ishmael. Some\nyears")
    expect(between(d, anchored(d, Arr.drop(spanning, 2)))).toBe("one\nCall me Ishmael. Some\nyears")
  })

  it("anchors the document's selectors in the page", () => {
    const from = at(d, "Ishmael")
    const selectors = some(Annotation.describe(d, from, at(d, "ago")))
    const root = rendered()
    expect(ok(TextSelection.anchor(root, selectors)).range.toString()).toBe("Ishmael. Someyears ")
    expect(ok(TextSelection.anchor(root, Arr.drop(selectors, 2))).range.toString()).toBe("Ishmael. Someyears ")
  })
})

describe("mapRange", () => {
  it("keeps edits at the edges outside the range, and drops a range whose text is gone", () => {
    const state = EditorState.createUnsafe({ doc: ishmael() })
    const from = at(state.doc, "Ishmael")
    const range = { from, to: from + 7 }
    expect(Annotation.mapRange(range, state.tr.insertTextUnsafe("X", from).mapping)).toEqual(
      Option.some({ from: from + 1, to: from + 8 })
    )
    expect(Annotation.mapRange(range, state.tr.insertTextUnsafe("X", from + 7).mapping)).toEqual(Option.some(range))
    expect(Annotation.mapRange(range, state.tr.insertTextUnsafe("X", from + 3).mapping)).toEqual(
      Option.some({ from, to: from + 8 })
    )
    expect(Annotation.mapRange(range, state.tr.insertTextUnsafe("Ahab", from, from + 7).mapping)).toEqual(Option.none())
  })
})

const withHighlights = (initial: ReadonlyArray<Annotation.Highlight>, options: Annotation.HighlightsOptions = {}) =>
  EditorState.createUnsafe({ doc: ishmael(), plugins: [Annotation.highlights({ ...options, highlights: initial })] })

const decorated = (state: EditorState<any>) =>
  some(Annotation.highlightsKey.getState(state))
    .decorations.find()
    .map((decoration) => [decoration.from, decoration.to])

describe("highlights", () => {
  it("decorates the highlights it starts with, leaving out ranges outside the document", () => {
    const state = withHighlights(
      [
        { id: "a", from: 1, to: 8, attrs: { title: "note" } },
        { id: "bad", from: 5, to: 500 },
        { id: "empty", from: 3, to: 3 }
      ],
      { className: "note" }
    )
    expect(Annotation.getHighlights(state).map((h) => h.id)).toEqual(["a"])
    const [decoration] = some(Annotation.highlightsKey.getState(state)).decorations.find()
    expect(decoration.type).toMatchObject({ attrs: { class: "note", "data-annotation": "a", title: "note" } })
  })

  it("maps the highlights through edits and reports those whose text is gone", () => {
    const state = withHighlights([
      { id: "a", from: 1, to: 8 },
      { id: "b", from: 22, to: 29 }
    ])
    const edited = state.applyUnsafe(state.tr.insertTextUnsafe("New ", 1))
    expect(Annotation.getHighlights(edited)).toEqual([
      { id: "a", from: 5, to: 12 },
      { id: "b", from: 26, to: 33 }
    ])
    expect(decorated(edited)).toEqual([
      [5, 12],
      [26, 33]
    ])
    const deleted = edited.applyUnsafe(edited.tr.deleteUnsafe(4, 13))
    expect(Annotation.getHighlights(deleted).map((h) => h.id)).toEqual(["b"])
    expect(Annotation.removedHighlights(deleted)).toEqual(["a"])
    // Setting it again takes it off the removed list.
    const restored = deleted.applyUnsafe(Annotation.addHighlights(deleted.tr, [{ id: "a", from: 1, to: 4 }]))
    expect(Annotation.removedHighlights(restored)).toEqual([])
  })

  it("sets, adds and removes highlights by id", () => {
    const state = withHighlights([{ id: "a", from: 1, to: 8 }])
    const added = state.applyUnsafe(
      Annotation.addHighlights(state.tr, [
        { id: "a", from: 2, to: 8 },
        { id: "b", from: 15, to: 18 }
      ])
    )
    expect(Annotation.getHighlights(added)).toEqual([
      { id: "a", from: 2, to: 8 },
      { id: "b", from: 15, to: 18 }
    ])
    const removed = added.applyUnsafe(Annotation.removeHighlights(added.tr, ["a"]))
    expect(Annotation.getHighlights(removed).map((h) => h.id)).toEqual(["b"])
    const set = removed.applyUnsafe(Annotation.setHighlights(removed.tr, [{ id: "c", from: 1, to: 2 }]))
    expect(Annotation.getHighlights(set).map((h) => h.id)).toEqual(["c"])
  })

  it("keeps its state through transactions that change nothing it tracks", () => {
    const state = withHighlights([{ id: "a", from: 1, to: 8 }])
    const moved = state.applyUnsafe(state.tr.setSelectionUnsafe(EditorSelection.createUnsafe(state.doc, 3)))
    expect(Annotation.highlightsKey.getState(moved)).toEqual(Annotation.highlightsKey.getState(state))
  })

  it("reads as empty without the plugin", () => {
    const state = EditorState.createUnsafe({ doc: ishmael() })
    expect(Annotation.getHighlights(state)).toEqual([])
    expect(Annotation.removedHighlights(state)).toEqual([])
  })

  it("anchors annotations as highlights, keeping their attributes", () => {
    const d = ishmael()
    const { highlights, orphans } = Annotation.anchorHighlights(d, [
      { id: "a", selectors: [{ type: "TextQuoteSelector", exact: "Ishmael" }], attrs: { title: "x" } },
      { id: "b", selectors: { type: "TextQuoteSelector", exact: "Chapter" } },
      { id: "c", selectors: [{ type: "TextQuoteSelector", exact: "a white whale" }] }
    ])
    expect(highlights).toEqual([
      { id: "a", from: at(d, "Ishmael"), to: at(d, "Ishmael") + 7, attrs: { title: "x" } },
      { id: "b", from: 1, to: 8 }
    ])
    expect(orphans).toEqual(["c"])
  })
})
