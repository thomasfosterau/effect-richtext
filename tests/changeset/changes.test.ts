// Ported from prosemirror-changeset/test/test-changes.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Changeset from "@thomasfosterau/effect-richtext/Changeset"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { blockquote, doc, h1, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { StepMap, Transform } from "@thomasfosterau/effect-richtext/Transform"
import { getSome } from "../utils/option.ts"

type Build = (tr: Transform<any>) => Transform<any>

type Spans = ReadonlyArray<ReadonlyArray<number>>

type Expected = readonly [fromA: number, toA: number, fromB: number, toB: number, deleted?: Spans, inserted?: Spans]

const thunk = (text: string) => schema.textUnsafe(text)

const spans = (list: ReadonlyArray<Changeset.Span<number>>) => list.map(({ data, length }) => [length, data])

// `authors` gives the data of each step's changes: a number for each, or its
// index. The expected changes then list their spans too.
const testChanges =
  (
    start: Node<any>,
    build: Build | ReadonlyArray<Build>,
    expected: ReadonlyArray<Expected>,
    authors?: ReadonlyArray<number> | true
  ) =>
  () => {
    const { set } = Array.ensure(build).reduce(
      ({ current, set }, step, index) => {
        const tr = new Transform(current)
        step(tr)
        const author = authors === undefined ? 0 : authors === true ? index : authors[index]
        return { current: tr.doc, set: set.addSteps(tr.doc, tr.mapping.maps, author) }
      },
      { current: start, set: Changeset.make<number>(start) }
    )
    assert.deepStrictEqual<unknown>(
      set.changes.map(({ deleted, fromA, fromB, inserted, toA, toB }) =>
        authors === undefined ? [fromA, toA, fromB, toB] : [fromA, toA, fromB, toB, spans(deleted), spans(inserted)]
      ),
      expected
    )
  }

describe("Changeset", () => {
  it(
    "finds a single insertion",
    testChanges(doc(p("hello")), (tr) => tr.insertUnsafe(3, thunk("XY")), [[3, 3, 3, 5]])
  )

  it(
    "finds a single deletion",
    testChanges(doc(p("hello")), (tr) => tr.deleteUnsafe(3, 5), [[3, 5, 3, 3]])
  )

  it(
    "identifies a replacement",
    testChanges(doc(p("hello")), (tr) => tr.replaceWithUnsafe(3, 5, thunk("juj")), [[3, 5, 3, 6]])
  )

  it(
    "merges adjacent canceling edits",
    testChanges(doc(p("hello")), (tr) => tr.deleteUnsafe(3, 5).insertUnsafe(3, thunk("ll")), [])
  )

  it(
    "doesn't crash when cancelling edits are followed by others",
    testChanges(doc(p("hello")), (tr) => tr.deleteUnsafe(2, 3).insertUnsafe(2, thunk("e")).deleteUnsafe(5, 6), [
      [5, 6, 5, 5]
    ])
  )

  it(
    "stops handling an inserted span after collapsing it",
    testChanges(
      doc(p("abcba")),
      (tr) => tr.insertUnsafe(2, thunk("b")).insertUnsafe(6, thunk("b")).deleteUnsafe(3, 6),
      [[3, 4, 3, 3]]
    )
  )

  it(
    "partially merges insert at start",
    testChanges(doc(p("helLo")), (tr) => tr.deleteUnsafe(3, 5).insertUnsafe(3, thunk("l")), [[4, 5, 4, 4]])
  )

  it(
    "partially merges insert at end",
    testChanges(doc(p("helLo")), (tr) => tr.deleteUnsafe(3, 5).insertUnsafe(3, thunk("L")), [[3, 4, 3, 3]])
  )

  it(
    "partially merges delete at start",
    testChanges(doc(p("abc")), (tr) => tr.insertUnsafe(3, thunk("xyz")).deleteUnsafe(3, 4), [[3, 3, 3, 5]])
  )

  it(
    "partially merges delete at end",
    testChanges(doc(p("abc")), (tr) => tr.insertUnsafe(3, thunk("xyz")).deleteUnsafe(5, 6), [[3, 3, 3, 5]])
  )

  it(
    "finds multiple insertions",
    testChanges(doc(p("abc")), (tr) => tr.insertUnsafe(1, thunk("x")).insertUnsafe(5, thunk("y")), [
      [1, 1, 1, 2],
      [4, 4, 5, 6]
    ])
  )

  it(
    "finds multiple deletions",
    testChanges(doc(p("xyz")), (tr) => tr.deleteUnsafe(1, 2).deleteUnsafe(2, 3), [
      [1, 2, 1, 1],
      [3, 4, 2, 2]
    ])
  )

  it(
    "identifies a deletion between insertions",
    testChanges(doc(p("zyz")), (tr) => tr.insertUnsafe(2, thunk("A")).insertUnsafe(4, thunk("B")).deleteUnsafe(3, 4), [
      [2, 3, 2, 4]
    ])
  )

  it(
    "can add a deletion in a new addStep call",
    testChanges(
      doc(p("hello")),
      [(tr) => tr.deleteUnsafe(1, 2), (tr) => tr.deleteUnsafe(2, 3)],
      [
        [1, 2, 1, 1],
        [3, 4, 2, 2]
      ]
    )
  )

  it(
    "merges delete/insert from different addStep calls",
    testChanges(doc(p("hello")), [(tr) => tr.deleteUnsafe(3, 5), (tr) => tr.insertUnsafe(3, thunk("ll"))], [])
  )

  it(
    "revert a deletion by inserting the character again",
    testChanges(
      doc(p("bar")),
      [
        (tr) => tr.deleteUnsafe(2, 3), // br
        (tr) => tr.insertUnsafe(2, thunk("x")), // bxr
        (tr) => tr.insertUnsafe(2, thunk("a")) // baxr
      ],
      [[3, 3, 3, 4]]
    )
  )

  it(
    "insert character before changed character",
    testChanges(
      doc(p("bar")),
      [
        (tr) => tr.deleteUnsafe(2, 3), // br
        (tr) => tr.insertUnsafe(2, thunk("x")), // bxr
        (tr) => tr.insertUnsafe(2, thunk("x")) // bxxr
      ],
      [[2, 3, 2, 4]]
    )
  )

  it(
    "partially merges delete/insert from different addStep calls",
    testChanges(
      doc(p("heljo")),
      [(tr) => tr.deleteUnsafe(3, 5), (tr) => tr.insertUnsafe(3, thunk("ll"))],
      [[4, 5, 4, 5]]
    )
  )

  it(
    "merges insert/delete from different addStep calls",
    testChanges(doc(p("ok")), [(tr) => tr.insertUnsafe(2, thunk("--")), (tr) => tr.deleteUnsafe(2, 4)], [])
  )

  it(
    "partially merges insert/delete from different addStep calls",
    testChanges(doc(p("ok")), [(tr) => tr.insertUnsafe(2, thunk("--")), (tr) => tr.deleteUnsafe(2, 3)], [[2, 2, 2, 3]])
  )

  it(
    "maps deletions forward",
    testChanges(
      doc(p("foobar")),
      [(tr) => tr.deleteUnsafe(5, 6), (tr) => tr.insertUnsafe(1, thunk("OKAY"))],
      [
        [1, 1, 1, 5],
        [5, 6, 9, 9]
      ]
    )
  )

  it(
    "can incrementally undo then redo",
    testChanges(
      doc(p("bar")),
      [(tr) => tr.deleteUnsafe(2, 3), (tr) => tr.insertUnsafe(2, thunk("a")), (tr) => tr.deleteUnsafe(2, 3)],
      [[2, 3, 2, 2]]
    )
  )

  it(
    "can map through complicated changesets",
    testChanges(
      doc(p("12345678901234")),
      [
        (tr) => tr.deleteUnsafe(9, 12).insertUnsafe(6, thunk("xyz")).replaceWithUnsafe(2, 3, thunk("uv")),
        (tr) => tr.deleteUnsafe(14, 15).insertUnsafe(13, thunk("90")).deleteUnsafe(8, 9)
      ],
      [
        [2, 3, 2, 4],
        [6, 6, 7, 9],
        [11, 12, 14, 14],
        [13, 14, 15, 15]
      ]
    )
  )

  it(
    "computes a proper diff of the changes",
    testChanges(doc(p("abcd"), p("efgh")), (tr) => tr.deleteUnsafe(2, 10).insertUnsafe(2, thunk("cdef")), [
      [2, 3, 2, 2],
      [5, 7, 4, 4],
      [9, 10, 6, 6]
    ])
  )

  it(
    "handles re-adding content step by step",
    testChanges(
      doc(p("one two three")),
      [
        (tr) => tr.deleteUnsafe(1, 14),
        (tr) => tr.insertUnsafe(1, thunk("two")),
        (tr) => tr.insertUnsafe(4, thunk(" ")),
        (tr) => tr.insertUnsafe(5, thunk("three"))
      ],
      [[1, 5, 1, 1]]
    )
  )

  it(
    "doesn't get confused by split deletions",
    testChanges(
      doc(blockquote(h1("one"), p("two four"))),
      [(tr) => tr.deleteUnsafe(7, 11), (tr) => tr.replaceWithUnsafe(0, 13, blockquote(h1("one"), p("four")))],
      [[7, 11, 7, 7, [[4, 0]], []]],
      true
    )
  )

  it(
    "doesn't get confused by multiply split deletions",
    testChanges(
      doc(blockquote(h1("one"), p("two three"))),
      [
        (tr) => tr.deleteUnsafe(14, 16),
        (tr) => tr.deleteUnsafe(7, 11),
        (tr) => tr.deleteUnsafe(3, 5),
        (tr) => tr.replaceWithUnsafe(0, 10, blockquote(h1("o"), p("thr")))
      ],
      [
        [3, 5, 3, 3, [[2, 2]], []],
        [
          8,
          12,
          6,
          6,
          [
            [3, 1],
            [1, 3]
          ],
          []
        ],
        [14, 16, 8, 8, [[2, 0]], []]
      ],
      true
    )
  )

  it(
    "won't lose the order of overlapping changes",
    testChanges(
      doc(p("12345")),
      [
        (tr) => tr.deleteUnsafe(4, 5),
        (tr) => tr.replaceWithUnsafe(2, 2, thunk("a")),
        (tr) => tr.deleteUnsafe(1, 6),
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("1a235"))
      ],
      [
        [2, 2, 2, 3, [], [[1, 1]]],
        [4, 5, 5, 5, [[1, 0]], []]
      ],
      [0, 0, 1, 1]
    )
  )

  it(
    "properly maps deleted positions",
    testChanges(
      doc(p("jTKqvPrzApX")),
      [
        (tr) => tr.deleteUnsafe(8, 11),
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("MPu")),
        (tr) => tr.deleteUnsafe(2, 12),
        (tr) => tr.replaceWithUnsafe(2, 2, thunk("PujTKqvPrX"))
      ],
      [
        [1, 1, 1, 4, [], [[3, 2]]],
        [8, 11, 11, 11, [[3, 1]], []]
      ],
      [1, 2, 2, 2]
    )
  )

  it(
    "fuzz issue 1",
    testChanges(
      doc(p("hzwiKqBPzn")),
      [
        (tr) => tr.deleteUnsafe(3, 7),
        (tr) => tr.replaceWithUnsafe(5, 5, thunk("LH")),
        (tr) => tr.replaceWithUnsafe(6, 6, thunk("uE")),
        (tr) => tr.deleteUnsafe(1, 6),
        (tr) => tr.deleteUnsafe(3, 6)
      ],
      [
        [
          1,
          11,
          1,
          3,
          [
            [2, 1],
            [4, 0],
            [2, 1],
            [2, 0]
          ],
          [[2, 0]]
        ]
      ],
      [0, 1, 0, 1, 0]
    )
  )

  it(
    "fuzz issue 2",
    testChanges(
      doc(p("eAMISWgauf")),
      [
        (tr) => tr.deleteUnsafe(5, 10),
        (tr) => tr.replaceWithUnsafe(5, 5, thunk("KkM")),
        (tr) => tr.replaceWithUnsafe(3, 3, thunk("UDO")),
        (tr) => tr.deleteUnsafe(1, 12),
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("eAUDOMIKkMf")),
        (tr) => tr.deleteUnsafe(5, 8),
        (tr) => tr.replaceWithUnsafe(3, 3, thunk("qX"))
      ],
      [
        [
          3,
          10,
          3,
          10,
          [
            [2, 0],
            [5, 2]
          ],
          [[7, 0]]
        ]
      ],
      [2, 0, 0, 0, 0, 0, 0]
    )
  )

  it(
    "fuzz issue 3",
    testChanges(
      doc(p("hfxjahnOuH")),
      [
        (tr) => tr.deleteUnsafe(1, 5),
        (tr) => tr.replaceWithUnsafe(3, 3, thunk("X")),
        (tr) => tr.deleteUnsafe(1, 8),
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("ahXnOuH")),
        (tr) => tr.deleteUnsafe(2, 4),
        (tr) => tr.replaceWithUnsafe(2, 2, thunk("tn")),
        (tr) => tr.deleteUnsafe(5, 7),
        (tr) => tr.deleteUnsafe(1, 6),
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("atnnH")),
        (tr) => tr.deleteUnsafe(2, 6)
      ],
      [
        [
          1,
          11,
          1,
          2,
          [
            [4, 1],
            [1, 0],
            [1, 1],
            [1, 0],
            [2, 1],
            [1, 0]
          ],
          [[1, 0]]
        ]
      ],
      [1, 0, 1, 1, 1, 1, 1, 0, 0, 0]
    )
  )

  it(
    "correctly handles steps with multiple map entries",
    testChanges(
      doc(p()),
      [
        (tr) => tr.replaceWithUnsafe(1, 1, thunk("ab")),
        (tr) => tr.wrapUnsafe(getSome(tr.doc.resolveUnsafe(1).blockRange()), [{ type: schema.nodes.blockquote }])
      ],
      [
        [0, 0, 0, 1],
        [1, 1, 2, 4],
        [2, 2, 5, 6]
      ]
    )
  )
})

describe("Changeset.addSteps", () => {
  it("handles maps with more than two ranges", () => {
    const start = doc(p("abcdef"))
    const end = doc(p("xabyycdef"))
    const map = new StepMap([1, 0, 1, 3, 0, 2, 6, 1, 1])
    assert.deepStrictEqual(
      Changeset.make<number>(start)
        .addSteps(end, [map], 0)
        .changes.map(({ fromA, fromB, toA, toB }) => [fromA, toA, fromB, toB]),
      [
        [1, 1, 1, 2],
        [3, 3, 4, 6]
      ]
    )
  })
})
