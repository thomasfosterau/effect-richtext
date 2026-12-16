// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { inCollapsedList } from "../../src/flat-list/utils.ts"
import { setupTestingEditor } from "./setup.ts"

describe("inCollapsedList", () => {
  const t = setupTestingEditor()

  it("returns false in a normal paragraph", () => {
    t.add(t.doc(t.p("Hello world<a>")))
    expect(inCollapsedList(t.view.state.selection.$from)).toBe(false)
  })

  it("returns true in a collapsed list node", () => {
    t.add(t.doc(t.collapsedToggleList(t.p("Visible content<a>"), t.p("Hidden content"))))
    expect(inCollapsedList(t.view.state.selection.$from)).toBe(true)
  })

  it("returns false in a expanded list node", () => {
    t.add(t.doc(t.expandedToggleList(t.p("Visible content"), t.p("Visible content<a>"))))
    expect(inCollapsedList(t.view.state.selection.$from)).toBe(false)
  })
})
