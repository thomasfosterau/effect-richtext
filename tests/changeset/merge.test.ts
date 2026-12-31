// Ported from prosemirror-changeset/test/test-merge.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import type { Change } from "@thomasfosterau/effect-richtext/Changeset"
import { mergeChanges } from "../../src/changeset/change.ts"

type Range = readonly [number, number] | readonly [number, number, number, number]

const range = ([fromA, toA, fromB = fromA, toB = toA]: Range, author = 0): Change<number> => ({
  fromA,
  toA,
  fromB,
  toB,
  deleted: [{ length: toA - fromA, data: author }],
  inserted: [{ length: toB - fromB, data: author }]
})

const testMerge = (
  firstRanges: ReadonlyArray<Range>,
  secondRanges: ReadonlyArray<Range>,
  expected: ReadonlyArray<Range>
) => {
  const merged = mergeChanges(
    firstRanges.map((item) => range(item)),
    secondRanges.map((item) => range(item)),
    (author) => Option.some(author)
  )
  assert.deepStrictEqual<unknown>(
    merged.map(({ fromA, fromB, toA, toB }) => [fromA, toA, fromB, toB]),
    expected
  )
}

describe("mergeChanges", () => {
  it("can merge simple insertions", () => testMerge([[1, 1, 1, 2]], [[1, 1, 1, 2]], [[1, 1, 1, 3]]))

  it("can merge simple deletions", () => testMerge([[1, 2, 1, 1]], [[1, 2, 1, 1]], [[1, 3, 1, 1]]))

  it("can merge insertion before deletion", () =>
    testMerge(
      [[2, 3, 2, 2]],
      [[1, 1, 1, 2]],
      [
        [1, 1, 1, 2],
        [2, 3, 3, 3]
      ]
    ))

  it("can merge insertion after deletion", () => testMerge([[2, 3, 2, 2]], [[2, 2, 2, 3]], [[2, 3, 2, 3]]))

  it("can merge deletion before insertion", () => testMerge([[2, 2, 2, 3]], [[1, 2, 1, 1]], [[1, 2, 1, 2]]))

  it("can merge deletion after insertion", () => testMerge([[2, 2, 2, 3]], [[3, 4, 3, 3]], [[2, 3, 2, 3]]))

  it("can merge deletion of insertion", () => testMerge([[2, 2, 2, 3]], [[2, 3, 2, 2]], []))

  it("can merge insertion after replace", () => testMerge([[2, 3, 2, 3]], [[3, 3, 3, 4]], [[2, 3, 2, 4]]))

  it("can merge insertion before replace", () => testMerge([[2, 3, 2, 3]], [[2, 2, 2, 3]], [[2, 3, 2, 4]]))

  it("can merge replace after insert", () => testMerge([[2, 2, 2, 3]], [[2, 3, 2, 3]], [[2, 2, 2, 3]]))
})
