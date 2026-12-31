// Ported from prosemirror-transform/test/test-mapping.ts (MIT, Marijn Haverbeke and others)
import * as Record from "effect/Record"
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { Mapping, StepMap } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"

function testMapping(mapping: Mapping, ...cases: Array<[number, number, number?, boolean?]>) {
  const inverted = mapping.invert()
  cases.forEach(([from, to, bias = 1, lossy]) => {
    ist(mapping.map(from, bias), to)
    if (!lossy) ist(inverted.map(to, bias), from)
  })
}

function testDel(mapping: Mapping, pos: number, side: number, flags: string) {
  const mapResult = mapping.mapResult(pos, side)
  let found = ""
  if (mapResult.deleted) found += "d"
  if (mapResult.deletedBefore) found += "b"
  if (mapResult.deletedAfter) found += "a"
  if (mapResult.deletedAcross) found += "x"
  ist(found, flags)
}

function mk(...args: Array<Array<number> | { [from: number]: number }>) {
  const mapping = new Mapping()
  args.forEach((arg) => {
    if (Array.isArray(arg)) mapping.appendMap(new StepMap(arg))
    else Record.toEntries(arg).forEach(([from, to]) => mapping.setMirror(+from, to))
  })
  return mapping
}

describe("Mapping", () => {
  it("can map through a single insertion", () => {
    testMapping(mk([2, 0, 4]), [0, 0], [2, 6], [2, 2, -1], [3, 7])
  })

  it("can map through a single deletion", () => {
    testMapping(mk([2, 4, 0]), [0, 0], [2, 2, -1], [3, 2, 1, true], [6, 2, 1], [6, 2, -1, true], [7, 3])
  })

  it("can map through a single replace", () => {
    testMapping(mk([2, 4, 4]), [0, 0], [2, 2, 1], [4, 6, 1, true], [4, 2, -1, true], [6, 6, -1], [8, 8])
  })

  it("can map through a mirrorred delete-insert", () => {
    testMapping(mk([2, 4, 0], [2, 0, 4], { 0: 1 }), [0, 0], [2, 2], [4, 4], [6, 6], [7, 7])
  })

  it("cap map through a mirrorred insert-delete", () => {
    testMapping(mk([2, 0, 4], [2, 4, 0], { 0: 1 }), [0, 0], [2, 2], [3, 3])
  })

  it("can map through an delete-insert with an insert in between", () => {
    testMapping(mk([2, 4, 0], [1, 0, 1], [3, 0, 4], { 0: 2 }), [0, 0], [1, 2], [4, 5], [6, 7], [7, 8])
  })

  it("assigns the correct deleted flags when deletions happen before", () => {
    testDel(mk([0, 2, 0]), 2, -1, "db")
    testDel(mk([0, 2, 0]), 2, 1, "b")
    testDel(mk([0, 2, 2]), 2, -1, "db")
    testDel(mk([0, 1, 0], [0, 1, 0]), 2, -1, "db")
    testDel(mk([0, 1, 0]), 2, -1, "")
  })

  it("assigns the correct deleted flags when deletions happen after", () => {
    testDel(mk([2, 2, 0]), 2, -1, "a")
    testDel(mk([2, 2, 0]), 2, 1, "da")
    testDel(mk([2, 2, 2]), 2, 1, "da")
    testDel(mk([2, 1, 0], [2, 1, 0]), 2, 1, "da")
    testDel(mk([3, 2, 0]), 2, -1, "")
  })

  it("assigns the correct deleted flags when deletions happen across", () => {
    testDel(mk([0, 4, 0]), 2, -1, "dbax")
    testDel(mk([0, 4, 0]), 2, 1, "dbax")
    testDel(mk([0, 4, 0]), 2, 1, "dbax")
    testDel(mk([0, 1, 0], [4, 1, 0], [0, 3, 0]), 2, 1, "dbax")
  })

  it("assigns the correct deleted flags when deletions happen around", () => {
    testDel(mk([4, 1, 0], [0, 1, 0]), 2, -1, "")
    testDel(mk([2, 1, 0], [0, 2, 0]), 2, -1, "dba")
    testDel(mk([2, 1, 0], [0, 1, 0]), 2, -1, "a")
    testDel(mk([3, 1, 0], [0, 2, 0]), 2, -1, "db")
  })

  it("sets no deletion flags for pure insertions (transform 1.12.2)", () => {
    testDel(mk([2, 0, 3]), 2, -1, "")
    testDel(mk([2, 0, 3]), 2, 1, "")
    testDel(mk([2, 0, 3], [0, 0, 1]), 5, -1, "")
  })

  it("exposes mirrors as options", () => {
    const mapping = mk([2, 4, 0], [2, 0, 4], { 0: 1 })
    ist(getSome(mapping.getMirror(0)), 1)
    ist(getSome(mapping.getMirror(1)), 0)
    ist(Option.isNone(mapping.getMirror(2)))
  })

  it("can create offset maps", () => {
    ist(StepMap.offset(0), StepMap.empty)
    ist(StepMap.offset(3).map(1), 4)
    ist(StepMap.offset(-2).map(5), 3)
  })
})
