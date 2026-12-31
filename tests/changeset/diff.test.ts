// Ported from prosemirror-changeset/test/test-diff.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import type { Change } from "@thomasfosterau/effect-richtext/Changeset"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { doc, em, h1, h2, p, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
import { diffChange } from "../../src/changeset/changeset.ts"

const docChange = (left: Node<any>, right: Node<any>): Change<number> => ({
  fromA: 0,
  toA: left.content.size,
  fromB: 0,
  toB: right.content.size,
  deleted: [{ length: left.content.size, data: 0 }],
  inserted: [{ length: right.content.size, data: 0 }]
})

const ranges = (changes: ReadonlyArray<Change<number>>) =>
  changes.map(({ fromA, fromB, toA, toB }) => [fromA, toA, fromB, toB])

const testDiff = (firstNode: Node<any>, secondNode: Node<any>, ...expected: ReadonlyArray<ReadonlyArray<number>>) =>
  assert.deepStrictEqual<unknown>(ranges(diffChange(firstNode, secondNode, docChange(firstNode, secondNode))), expected)

describe("diffChange", () => {
  it("returns an empty diff for identical documents", () => testDiff(doc(p("foo"), p("bar")), doc(p("foo"), p("bar"))))

  it("finds single-letter changes", () => testDiff(doc(p("foo"), p("bar")), doc(p("foa"), p("bar")), [3, 4, 3, 4]))

  it("finds simple structure changes", () => testDiff(doc(p("foo"), p("bar")), doc(p("foobar")), [4, 6, 4, 4]))

  it("finds multiple changes", () =>
    testDiff(doc(p("foo"), p("---bar")), doc(p("fgo"), p("---bur")), [2, 4, 2, 4], [10, 11, 10, 11]))

  it("ignores single-letter unchanged parts", () => testDiff(doc(p("abcdef")), doc(p("axydzf")), [2, 6, 2, 6]))

  it("ignores matching substrings in longer diffs", () =>
    testDiff(
      doc(p("One two three")),
      doc(p("One"), p("And another long paragraph that has wo and ee in it")),
      [4, 14, 4, 57]
    ))

  it("finds deletions", () => testDiff(doc(p("abc"), p("def")), doc(p("ac"), p("d")), [2, 3, 2, 2], [7, 9, 6, 6]))

  it("ignores marks", () => testDiff(doc(p("abc")), doc(p(em("a"), strong("bc")))))

  it("ignores marks in diffing", () =>
    testDiff(doc(p("abcdefghi")), doc(p(em("x"), strong("bc"), "defgh", em("y"))), [1, 2, 1, 2], [9, 10, 9, 10]))

  it("ignores attributes", () => testDiff(doc(h1("x")), doc(h2("x"))))

  it("finds huge deletions", () => {
    const xs = "x".repeat(200),
      bs = "b".repeat(20)
    testDiff(doc(p("a" + bs + "c")), doc(p("a" + xs + bs + xs + "c")), [2, 2, 2, 202], [22, 22, 222, 422])
  })

  it("finds huge insertions", () => {
    const xs = "x".repeat(200),
      bs = "b".repeat(20)
    testDiff(doc(p("a" + xs + bs + xs + "c")), doc(p("a" + bs + "c")), [2, 202, 2, 2], [222, 422, 22, 22])
  })

  it("can handle ambiguous diffs", () => testDiff(doc(p("abcbcd")), doc(p("abcd")), [4, 6, 4, 4]))

  it("sees the difference between different closing tokens", () => testDiff(doc(p("a")), doc(h1("oo")), [0, 3, 0, 4]))

  it("finds no changes on unchanged content", () => testDiff(doc(p("abc")), doc(p("abc"))))

  it("can compute a diff for a big change with unchanged prefix/suffix", () =>
    testDiff(
      doc(p("x".repeat(6000) + "a" + "y".repeat(6000))),
      doc(p("x".repeat(6000) + "b" + "y".repeat(6000))),
      [6001, 6002, 6001, 6002]
    ))

  it("handles huge identical sections", () => testDiff(doc(p("x".repeat(11000))), doc(p("x".repeat(11000)))))

  it("doesn't try to diff changes beyond what it can handle", () => {
    testDiff(
      doc(p("x".repeat(2000) + "a" + "x".repeat(2000))),
      doc(p("y".repeat(2000) + "a" + "y".repeat(2000))),
      [1, 4002, 1, 4002]
    )
  })

  it("does a basic prefix/suffix reduction on huge changes", () => {
    testDiff(
      doc(p("x".repeat(2000) + "a" + "x".repeat(2000))),
      doc(p("x".repeat(2000) + "b" + "x".repeat(2000))),
      [2001, 2002, 2001, 2002]
    )
  })

  it("can handle huge changes starting inside nodes", () => {
    const start = doc(p("aaaa"), p("x".repeat(6000)), p("y".repeat(6000)), p("bbbb"))
    const size = start.content.size
    const change = { ...docChange(start, start), fromA: 3, toA: size - 3, fromB: 3, toB: 4 }
    assert.deepStrictEqual(ranges(diffChange(start, doc(p("aazbb")), change)), [[3, 12_013, 3, 4]])
  })

  it("allows configuring max size", () => {
    const firstTaggedNode = p("x".repeat(750) + "a".repeat(1000) + "x".repeat(750))
    const secondTaggedNode = p("y".repeat(750) + "a".repeat(1000) + "y".repeat(750))
    assert.deepStrictEqual(
      ranges(
        diffChange(firstTaggedNode, secondTaggedNode, docChange(firstTaggedNode, secondTaggedNode), undefined, 5000)
      ),
      [
        [0, 750, 0, 750],
        [1750, 2500, 1750, 2500]
      ]
    )
  })
})
