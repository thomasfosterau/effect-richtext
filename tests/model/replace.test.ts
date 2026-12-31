// Ported from prosemirror-model/test/test-replace.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { Fragment, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import { blockquote, doc, eq, h1, hr, li, p, tagsOf, ul } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

const sliceOf = (insert: Node | Slice): Slice =>
  insert instanceof Slice ? insert : insert.sliceUnsafe(tagsOf(insert).a, tagsOf(insert).b)

function rpl(doc: Node, insert: Node | Slice, expected: Node) {
  ist(doc.replaceUnsafe(tagsOf(doc).a, tagsOf(doc).b, sliceOf(insert)), expected, eq)
}

function bad(doc: Node, insert: Node | Slice, pattern: string) {
  ist.throws(() => doc.replaceUnsafe(tagsOf(doc).a, tagsOf(doc).b, sliceOf(insert)), new RegExp(pattern, "i"))
}

function badEffect(doc: Node, insert: Node | Slice, pattern: RegExp) {
  return Effect.gen(function* () {
    const err = yield* Effect.flip(doc.replace(tagsOf(doc).a, tagsOf(doc).b, sliceOf(insert)))
    assert.strictEqual(err._tag, "ReplaceError")
    assert.match(err.message, pattern)
  })
}

describe("Node", () => {
  describe("replace", () => {
    it("joins on delete", () => rpl(doc(p("on<a>e"), p("t<b>wo")), Slice.empty, doc(p("onwo"))))

    it("merges matching blocks", () =>
      rpl(doc(p("on<a>e"), p("t<b>wo")), doc(p("xx<a>xx"), p("yy<b>yy")), doc(p("onxx"), p("yywo"))))

    it("merges when adding text", () => rpl(doc(p("on<a>e"), p("t<b>wo")), doc(p("<a>H<b>")), doc(p("onHwo"))))

    it("can insert text", () =>
      rpl(doc(p("before"), p("on<a><b>e"), p("after")), doc(p("<a>H<b>")), doc(p("before"), p("onHe"), p("after"))))

    it("doesn't merge non-matching blocks", () =>
      rpl(doc(p("on<a>e"), p("t<b>wo")), doc(h1("<a>H<b>")), doc(p("onHwo"))))

    it("can merge a nested node", () =>
      rpl(
        doc(blockquote(blockquote(p("on<a>e"), p("t<b>wo")))),
        doc(p("<a>H<b>")),
        doc(blockquote(blockquote(p("onHwo"))))
      ))

    it("can replace within a block", () =>
      rpl(doc(blockquote(p("a<a>bc<b>d"))), doc(p("x<a>y<b>z")), doc(blockquote(p("ayd")))))

    it("can insert a lopsided slice", () =>
      rpl(
        doc(blockquote(blockquote(p("on<a>e"), p("two"), "<b>", p("three")))),
        doc(blockquote(p("aa<a>aa"), p("bb"), p("cc"), "<b>", p("dd"))),
        doc(blockquote(blockquote(p("onaa"), p("bb"), p("cc"), p("three"))))
      ))

    it("can insert a deep, lopsided slice", () =>
      rpl(
        doc(blockquote(blockquote(p("on<a>e"), p("two"), p("three")), "<b>", p("x"))),
        doc(blockquote(p("aa<a>aa"), p("bb"), p("cc")), "<b>", p("dd")),
        doc(blockquote(blockquote(p("onaa"), p("bb"), p("cc")), p("x")))
      ))

    it("can merge multiple levels", () =>
      rpl(
        doc(blockquote(blockquote(p("hell<a>o"))), blockquote(blockquote(p("<b>a")))),
        Slice.empty,
        doc(blockquote(blockquote(p("hella"))))
      ))

    it("can merge multiple levels while inserting", () =>
      rpl(
        doc(blockquote(blockquote(p("hell<a>o"))), blockquote(blockquote(p("<b>a")))),
        doc(p("<a>i<b>")),
        doc(blockquote(blockquote(p("hellia"))))
      ))

    it("can insert a split", () => rpl(doc(p("foo<a><b>bar")), doc(p("<a>x"), p("y<b>")), doc(p("foox"), p("ybar"))))

    it("can insert a deep split", () =>
      rpl(
        doc(blockquote(p("foo<a>x<b>bar"))),
        doc(blockquote(p("<a>x")), blockquote(p("y<b>"))),
        doc(blockquote(p("foox")), blockquote(p("ybar")))
      ))

    it("can add a split one level up", () =>
      rpl(
        doc(blockquote(p("foo<a>u"), p("v<b>bar"))),
        doc(blockquote(p("<a>x")), blockquote(p("y<b>"))),
        doc(blockquote(p("foox")), blockquote(p("ybar")))
      ))

    it("keeps the node type of the left node", () =>
      rpl(doc(h1("foo<a>bar"), "<b>"), doc(p("foo<a>baz"), "<b>"), doc(h1("foobaz"))))

    it("keeps the node type even when empty", () =>
      rpl(doc(h1("<a>bar"), "<b>"), doc(p("foo<a>baz"), "<b>"), doc(h1("baz"))))

    it("doesn't allow the left side to be too deep", () =>
      bad(doc(p("<a><b>")), doc(blockquote(p("<a>")), "<b>"), "deeper"))

    it("doesn't allow a depth mismatch", () => bad(doc(p("<a><b>")), doc("<a>", p("<b>")), "inconsistent"))

    it("rejects a bad fit", () => bad(doc("<a><b>"), doc(p("<a>foo<b>")), "invalid content"))

    it("rejects unjoinable content", () =>
      bad(doc(ul(li(p("a")), "<a>"), "<b>"), doc(p("foo", "<a>"), "<b>"), "cannot join"))

    it("rejects an unjoinable delete", () =>
      bad(doc(blockquote(p("a"), "<a>"), ul("<b>", li(p("b")))), Slice.empty, "cannot join"))

    it("check content validity", () =>
      bad(doc(blockquote("<a>", p("hi")), "<b>"), doc(blockquote("hi", "<a>"), "<b>"), "invalid content"))
  })

  describe("replace (Effect)", () => {
    it.effect("succeeds for valid replacements", () =>
      Effect.gen(function* () {
        const taggedNode = doc(p("on<a>e"), p("t<b>wo"))
        const result = yield* taggedNode.replace(tagsOf(taggedNode).a, tagsOf(taggedNode).b, Slice.empty)
        ist(result, doc(p("onwo")), eq)
      })
    )

    it.effect("fails with ReplaceError for too-deep slices", () =>
      badEffect(doc(p("<a><b>")), doc(blockquote(p("<a>")), "<b>"), /deeper/i)
    )

    it.effect("fails with ReplaceError for inconsistent depths", () =>
      badEffect(doc(p("<a><b>")), doc("<a>", p("<b>")), /inconsistent/i)
    )

    it.effect("fails with ReplaceError for a bad fit", () =>
      badEffect(doc("<a><b>"), doc(p("<a>foo<b>")), /invalid content/i)
    )

    it.effect("fails with ReplaceError for unjoinable content", () =>
      badEffect(doc(blockquote(p("a"), "<a>"), ul("<b>", li(p("b")))), Slice.empty, /cannot join/i)
    )

    it.effect("names the content a failed replace would have produced", () =>
      Effect.gen(function* () {
        const err = yield* Effect.flip(doc(p("ab")).replace(2, 2, new Slice(Fragment.from(hr()), 0, 0)))
        assert.strictEqual(err._tag, "ReplaceError")
        assert.match(err.message, /^Invalid content for node paragraph: <.+>/)
      })
    )

    it.effect("fails with PositionError for out-of-range positions", () =>
      Effect.gen(function* () {
        const taggedNode = doc(p("abc"))
        const err = yield* Effect.flip(taggedNode.replace(0, 100, Slice.empty))
        assert.strictEqual(err._tag, "PositionError")
      })
    )
  })
})
