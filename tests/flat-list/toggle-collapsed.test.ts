// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, it } from "@effect/vitest"
import { createToggleCollapsedCommand } from "@thomasfosterau/effect-richtext/FlatList"
import { setupTestingEditor } from "./setup.ts"

describe("toggleCollapsed", () => {
  const testingEditor = setupTestingEditor()

  it("can toggle collapsed attribute", () => {
    testingEditor.applyCommand(
      createToggleCollapsedCommand(),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )

    testingEditor.applyCommand(
      createToggleCollapsedCommand(),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )
  })

  it("can set collapsed value", () => {
    testingEditor.applyCommand(
      createToggleCollapsedCommand({ collapsed: true }),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )

    testingEditor.applyCommand(
      createToggleCollapsedCommand({ collapsed: true }),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )

    testingEditor.applyCommand(
      createToggleCollapsedCommand({ collapsed: false }),
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )

    testingEditor.applyCommand(
      createToggleCollapsedCommand({ collapsed: false }),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1"))),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A1")))
    )
  })

  it("can skip non-collapsed node", () => {
    testingEditor.applyCommand(
      createToggleCollapsedCommand(),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>"))),
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1<a>")))
    )

    testingEditor.applyCommand(
      createToggleCollapsedCommand(),
      testingEditor.doc(
        testingEditor.expandedToggleList(testingEditor.p("A1"), testingEditor.orderedList(testingEditor.p("B1<a>")))
      ),
      testingEditor.doc(
        testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.orderedList(testingEditor.p("B1")))
      )
    )
  })
})
