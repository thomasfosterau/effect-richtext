// Ported from prosemirror-model/test/test-slice.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"
import * as Hash from "effect/Hash"
import { Fragment, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import { a, blockquote, doc, em, li, p, schema, tagsOf, ul } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

function t(doc: Node, expect: Node, openStart: number, openEnd: number) {
  const slice = doc.sliceUnsafe(tagsOf(doc).a || 0, tagsOf(doc).b)
  ist(slice.content.eq(expect.content))
  ist(slice.openStart, openStart)
  ist(slice.openEnd, openEnd)
}

describe("Node", () => {
  describe("slice", () => {
    it("can cut half a paragraph", () => t(doc(p("hello<b> world")), doc(p("hello")), 0, 1))

    it("can cut to the end of a pragraph", () => t(doc(p("hello<b>")), doc(p("hello")), 0, 1))

    it("leaves off extra content", () => t(doc(p("hello<b> world"), p("rest")), doc(p("hello")), 0, 1))

    it("preserves styles", () => t(doc(p("hello ", em("WOR<b>LD"))), doc(p("hello ", em("WOR"))), 0, 1))

    it("can cut multiple blocks", () => t(doc(p("a"), p("b<b>")), doc(p("a"), p("b")), 0, 1))

    it("can cut to a top-level position", () => t(doc(p("a"), "<b>", p("b")), doc(p("a")), 0, 0))

    it("can cut to a deep position", () =>
      t(doc(blockquote(ul(li(p("a")), li(p("b<b>"))))), doc(blockquote(ul(li(p("a")), li(p("b"))))), 0, 4))

    it("can cut everything after a position", () => t(doc(p("hello<a> world")), doc(p(" world")), 1, 0))

    it("can cut from the start of a textblock", () => t(doc(p("<a>hello")), doc(p("hello")), 1, 0))

    it("leaves off extra content before", () => t(doc(p("foo"), p("bar<a>baz")), doc(p("baz")), 1, 0))

    it("preserves styles after cut", () =>
      t(doc(p("a sentence with an ", em("emphasized ", a("li<a>nk")), " in it")), doc(p(em(a("nk")), " in it")), 1, 0))

    it("preserves styles started after cut", () =>
      t(doc(p("a ", em("sentence"), " wi<a>th ", em("text"), " in it")), doc(p("th ", em("text"), " in it")), 1, 0))

    it("can cut from a top-level position", () => t(doc(p("a"), "<a>", p("b")), doc(p("b")), 0, 0))

    it("can cut from a deep position", () =>
      t(doc(blockquote(ul(li(p("a")), li(p("<a>b"))))), doc(blockquote(ul(li(p("b"))))), 4, 0))

    it("can cut part of a text node", () => t(doc(p("hell<a>o wo<b>rld")), p("o wo"), 0, 0))

    it("can cut across paragraphs", () => t(doc(p("on<a>e"), p("t<b>wo")), doc(p("e"), p("t")), 1, 1))

    it("can cut part of marked text", () =>
      t(doc(p("here's noth<a>ing and ", em("here's e<b>m"))), p("ing and ", em("here's e")), 0, 0))

    it("can cut across different depths", () =>
      t(
        doc(ul(li(p("hello")), li(p("wo<a>rld")), li(p("x"))), p(em("bo<b>o"))),
        doc(ul(li(p("rld")), li(p("x"))), p(em("bo"))),
        3,
        1
      ))

    it("can cut between deeply nested nodes", () =>
      t(
        doc(blockquote(p("foo<a>bar"), ul(li(p("a")), li(p("b"), "<b>", p("c"))), p("d"))),
        blockquote(p("bar"), ul(li(p("a")), li(p("b")))),
        1,
        2
      ))

    it("can include parents", () => {
      const taggedNode = doc(blockquote(p("fo<a>o"), p("bar<b>")))
      const slice = taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b, true)
      ist(slice.toString(), '<blockquote(paragraph("o"), paragraph("bar"))>(2,2)')
    })

    // -------------------------------------------------------------------------
    // @thomasfosterau/effect-richtext specific
    // -------------------------------------------------------------------------

    it.effect("fails with a PositionError for out-of-range positions", () =>
      Effect.gen(function* () {
        const taggedNode = doc(p("abc"))
        const err = yield* Effect.flip(taggedNode.slice(0, 100))
        assert.strictEqual(err._tag, "PositionError")
        ist.throws(() => taggedNode.sliceUnsafe(-1, 2), /out of range/)
        const ok = yield* taggedNode.slice(1, 3)
        assert.strictEqual(ok.size, 2)
      })
    )

    it("implements Equal", () => {
      const taggedNode = doc(p("on<a>e"), p("t<b>wo"))
      const s1 = taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b),
        s2 = taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b)
      assert.isTrue(Equal.equals(s1, s2))
      assert.strictEqual(Hash.hash(s1), Hash.hash(s2))
      assert.isFalse(Equal.equals(s1, new Slice(s1.content, 0, 1)))
      assert.isFalse(Equal.equals(s1, taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b - 1)))
      assert.isTrue(Equal.equals(Slice.empty, taggedNode.sliceUnsafe(2, 2)))
    })

    it("round-trips JSON", () => {
      const taggedNode = doc(blockquote(p("fo<a>o"), p("b", em("a"), "r<b>")))
      const slice = taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b)
      const json = slice.toJSON()
      assert.deepStrictEqual(
        { openStart: json.openStart, openEnd: json.openEnd },
        {
          openStart: 1,
          openEnd: 1
        }
      )
      ist(Slice.fromJSONUnsafe(schema, json), slice, (left, right) => left.eq(right))
      assert.deepStrictEqual(Slice.empty.toJSON(), { content: [] })

      assert.isTrue(Slice.fromJSONUnsafe(schema, null).eq(Slice.empty))
    })

    it("computes maxOpen", () => {
      const frag = doc(blockquote(p("a")), p("b")).content
      const slice = Slice.maxOpen(frag)
      assert.strictEqual(slice.openStart, 2)
      assert.strictEqual(slice.openEnd, 1)
      assert.isTrue(Slice.maxOpen(Fragment.empty).eq(Slice.empty))
    })
  })
})
