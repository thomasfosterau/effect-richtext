// Ported from prosemirror-model/test/test-diff.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { blockquote, doc, em, h1, h2, p, strong, tagsOf } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

function start(left: Node, right: Node) {
  ist(Option.getOrUndefined(left.content.findDiffStart(right.content)), tagsOf(left).a)
}

function end(left: Node, right: Node) {
  const found = Option.getOrUndefined(left.content.findDiffEnd(right.content))
  ist(found && found.a, tagsOf(left).a)
}

describe("Fragment", () => {
  describe("findDiffStart", () => {
    it("returns null for identical nodes", () =>
      start(
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye"))),
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")))
      ))

    it("notices when one node is longer", () =>
      start(
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")), "<a>"),
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")), p("oops"))
      ))

    it("notices when one node is shorter", () =>
      start(
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")), "<a>", p("oops")),
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")))
      ))

    it("notices differing marks", () => start(doc(p("a<a>", em("b"))), doc(p("a", strong("b")))))

    it("stops at longer text", () => start(doc(p("foo<a>bar", em("b"))), doc(p("foo", em("b")))))

    it("stops at a different character", () => start(doc(p("foo<a>bar")), doc(p("foocar"))))

    it("stops at a different node type", () => start(doc(p("a"), "<a>", p("b")), doc(p("a"), h1("b"))))

    it("works when the difference is at the start", () => start(doc("<a>", p("b")), doc(h1("b"))))

    it("notices a different attribute", () => start(doc(p("a"), "<a>", h1("foo")), doc(p("a"), h2("foo"))))

    // prosemirror-model 1.25.8: U+1F600 / U+1F601 share their high surrogate.
    it("doesn't point into a surrogate pair", () => start(doc(p("x<a>\u{1F600}")), doc(p("x\u{1F601}"))))
  })

  describe("findDiffEnd", () => {
    it("returns null when there is no difference", () =>
      end(
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye"))),
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")))
      ))

    it("notices when the second doc is longer", () =>
      end(
        doc("<a>", p("a", em("b")), p("hello"), blockquote(h1("bye"))),
        doc(p("oops"), p("a", em("b")), p("hello"), blockquote(h1("bye")))
      ))

    it("notices when the second doc is shorter", () =>
      end(
        doc(p("oops"), "<a>", p("a", em("b")), p("hello"), blockquote(h1("bye"))),
        doc(p("a", em("b")), p("hello"), blockquote(h1("bye")))
      ))

    it("notices different styles", () => end(doc(p("a", em("b"), "<a>c")), doc(p("a", strong("b"), "c"))))

    it("spots longer text", () => end(doc(p("bar<a>foo", em("b"))), doc(p("foo", em("b")))))

    it("spots different text", () => end(doc(p("foob<a>ar")), doc(p("foocar"))))

    it("notices different nodes", () => end(doc(p("a"), "<a>", p("b")), doc(h1("a"), p("b"))))

    it("notices a difference at the end", () => end(doc(p("b"), "<a>"), doc(h1("b"))))

    it("handles a similar start", () => end(doc("<a>", p("hello")), doc(p("hey"), p("hello"))))

    // U+1F600 / U+1D600 share their low surrogate.
    it("doesn't point into a surrogate pair", () => end(doc(p("x\u{1F600}<a>")), doc(p("x\u{1D600}"))))
  })
})
