// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { inCollapsedList } from "../../src/flat-list/utils.ts"
import { setupTestingEditor } from "./setup.ts"

describe("inCollapsedList", () => {
  const testingEditor = setupTestingEditor()

  it("returns false in a normal paragraph", () => {
    testingEditor.add(testingEditor.doc(testingEditor.p("Hello world<a>")))
    expect(inCollapsedList(testingEditor.view.state.selection.$from)).toBe(false)
  })

  it("returns true in a collapsed list node", () => {
    testingEditor.add(
      testingEditor.doc(
        testingEditor.collapsedToggleList(testingEditor.p("Visible content<a>"), testingEditor.p("Hidden content"))
      )
    )
    expect(inCollapsedList(testingEditor.view.state.selection.$from)).toBe(true)
  })

  it("returns false in a expanded list node", () => {
    testingEditor.add(
      testingEditor.doc(
        testingEditor.expandedToggleList(testingEditor.p("Visible content"), testingEditor.p("Visible content<a>"))
      )
    )
    expect(inCollapsedList(testingEditor.view.state.selection.$from)).toBe(false)
  })
})
