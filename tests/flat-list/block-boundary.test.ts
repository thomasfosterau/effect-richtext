// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { atEndBlockBoundary, atStartBlockBoundary } from "../../src/flat-list/utils.ts"
import { setupTestingEditor } from "./setup.ts"

describe("boundary", () => {
  const testingEditor = setupTestingEditor()

  const doc = testingEditor.doc(
    /*0*/
    testingEditor.bulletList(
      /*1*/
      testingEditor.p(/*2*/ "A1" /*4*/),
      /*5*/
      testingEditor.p(/*6*/ "A2" /*8*/)
      /*9*/
    ),
    /*10*/
    testingEditor.bulletList(
      /*11*/
      testingEditor.bulletList(
        /*12*/
        testingEditor.p(/*13*/ "B1" /*15*/)
        /*16*/
      )
    )
  )

  it("atStartBoundary", () => {
    expect(atStartBlockBoundary(doc.resolveUnsafe(14), 3)).toBe(true)
    expect(atStartBlockBoundary(doc.resolveUnsafe(14), 2)).toBe(true)
    expect(atStartBlockBoundary(doc.resolveUnsafe(14), 1)).toBe(true)
    expect(atStartBlockBoundary(doc.resolveUnsafe(14), 0)).toBe(false)

    expect(atStartBlockBoundary(doc.resolveUnsafe(8), 2)).toBe(true)
    expect(atStartBlockBoundary(doc.resolveUnsafe(8), 1)).toBe(false)
    expect(atStartBlockBoundary(doc.resolveUnsafe(8), 0)).toBe(false)
  })

  it("atEndBoundary", () => {
    expect(atEndBlockBoundary(doc.resolveUnsafe(14), 3)).toBe(true)
    expect(atEndBlockBoundary(doc.resolveUnsafe(14), 2)).toBe(true)
    expect(atEndBlockBoundary(doc.resolveUnsafe(14), 1)).toBe(true)
    expect(atEndBlockBoundary(doc.resolveUnsafe(14), 0)).toBe(true)

    expect(atEndBlockBoundary(doc.resolveUnsafe(6), 2)).toBe(true)
    expect(atEndBlockBoundary(doc.resolveUnsafe(6), 1)).toBe(true)
    expect(atEndBlockBoundary(doc.resolveUnsafe(6), 0)).toBe(false)
  })
})
