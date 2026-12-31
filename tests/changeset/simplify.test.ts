// Ported from prosemirror-changeset/test/test-simplify.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import { type Change, simplify, type Span } from "@thomasfosterau/effect-richtext/Changeset"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { doc, img, p } from "@thomasfosterau/effect-richtext/TestBuilder"

type Range = readonly [number, number] | readonly [number, number, number, number]

const range = ([fromA, toA, fromB = fromA, toB = toA]: Range, author = 0): Change<number> => ({
  fromA,
  toA,
  fromB,
  toB,
  deleted: [{ length: toA - fromA, data: author }],
  inserted: [{ length: toB - fromB, data: author }]
})

const spans = (list: ReadonlyArray<Span<number>>) => list.map(({ data, length }) => [length, data])

const testSimplify = (changes: ReadonlyArray<Range>, node: Node<any>, expected: ReadonlyArray<Range>) => {
  const simplified = simplify(
    changes.map((item) => range(item)),
    node
  )
  assert.deepStrictEqual<unknown>(
    simplified.map(({ fromA, fromB, toA, toB }, index) =>
      expected[index]?.length === 4 ? [fromA, toA, fromB, toB] : [fromB, toB]
    ),
    expected
  )
}

describe("simplify", () => {
  it("doesn't change insertion-only changes", () =>
    testSimplify(
      [
        [1, 1, 1, 2],
        [2, 2, 3, 4]
      ],
      doc(p("hello")),
      [
        [1, 1, 1, 2],
        [2, 2, 3, 4]
      ]
    ))

  it("doesn't change deletion-only changes", () =>
    testSimplify(
      [
        [1, 2, 1, 1],
        [3, 4, 2, 2]
      ],
      doc(p("hello")),
      [
        [1, 2, 1, 1],
        [3, 4, 2, 2]
      ]
    ))

  it("doesn't change single-letter-replacements", () => testSimplify([[1, 2, 1, 2]], doc(p("hello")), [[1, 2, 1, 2]]))

  it("does expand multiple-letter replacements", () => testSimplify([[2, 4, 2, 4]], doc(p("hello")), [[1, 6, 1, 6]]))

  it("does combine changes within the same word", () =>
    testSimplify(
      [
        [1, 3, 1, 1],
        [5, 5, 3, 4]
      ],
      doc(p("hello")),
      [[1, 7, 1, 6]]
    ))

  it("expands changes to cover full words", () => testSimplify([[7, 10]], doc(p("one two three four")), [[5, 14]]))

  it("doesn't expand across non-word text", () => testSimplify([[7, 10]], doc(p("one two ----- four")), [[5, 10]]))

  it("doesn't expand replacements across bracket characters", () =>
    testSimplify([[7, 10]], doc(p("one two [SFX] four")), [[5, 10]]))

  it("treats leaf nodes as non-words", () =>
    testSimplify(
      [
        [2, 3],
        [6, 7]
      ],
      doc(p("one", img(), "two")),
      [
        [2, 3],
        [6, 7]
      ]
    ))

  it("treats node boundaries as non-words", () =>
    testSimplify(
      [
        [2, 3],
        [7, 8]
      ],
      doc(p("one"), p("two")),
      [
        [2, 3],
        [7, 8]
      ]
    ))

  it("can merge stretches of changes", () =>
    testSimplify(
      [
        [2, 3],
        [4, 6],
        [8, 10],
        [15, 16]
      ],
      doc(p("foo bar baz bug ugh")),
      [
        [1, 12],
        [15, 16]
      ]
    ))

  it("handles realistic word updates", () =>
    testSimplify(
      [
        [8, 8, 8, 11],
        [10, 15, 13, 17]
      ],
      doc(p("chonic condition")),
      [[8, 15, 8, 17]]
    ))

  it("works when after significant content", () =>
    testSimplify(
      [[63, 80, 63, 83]],
      doc(p("one long paragraph -----"), p("two long paragraphs ------"), p("a vote against the government")),
      [[62, 81, 62, 84]]
    ))

  it("joins changes that grow together when simplifying", () =>
    testSimplify(
      [
        [1, 5, 1, 5],
        [7, 13, 7, 9],
        [20, 21, 16, 16]
      ],
      doc(p("and his co-star")),
      [
        [1, 13, 1, 9],
        [20, 21, 16, 16]
      ]
    ))

  it("properly fills in metadata", () => {
    const [first, ...rest] = simplify(
      [range([2, 3], 0), range([4, 6], 1), range([8, 9, 8, 8], 2)],
      doc(p("1234567890"))
    )
    assert.strictEqual(rest.length, 0)
    assert.deepStrictEqual(spans(first.deleted), [
      [3, 0],
      [4, 1],
      [4, 2]
    ])
    assert.deepStrictEqual(spans(first.inserted), [
      [3, 0],
      [4, 1],
      [3, 2]
    ])
  })

  it("keeps missing data", () => {
    const deleted = [{ length: 2, data: undefined }]
    const [first] = simplify([{ fromA: 2, toA: 4, fromB: 2, toB: 4, deleted, inserted: deleted }], doc(p("hello")))
    assert.deepStrictEqual(first.deleted, [{ length: 5, data: undefined }])
  })
})
