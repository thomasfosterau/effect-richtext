// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, it } from "@effect/vitest"
import { createMoveListCommand } from "@thomasfosterau/effect-richtext/FlatList"
import { setupTestingEditor } from "./setup.ts"

describe("moveList", () => {
  const testingEditor = setupTestingEditor()
  const markdown = testingEditor.markdown
  const moveUp = createMoveListCommand("up")
  const moveDown = createMoveListCommand("down")

  it("can move up list nodes", () => {
    testingEditor.applyCommand(
      moveUp,
      markdown`
        - A1
        - A2<a>
        - A3<b>
      `,
      markdown`
        - A2<a>
        - A3<b>
        - A1
      `
    )
  })

  it("can move up and dedent list nodes to parent list", () => {
    testingEditor.applyCommand(
      moveUp,
      markdown`
        - A1
        - A2
          - B1<a>
          - B2<b>
          - B3
      `,
      markdown`
        - A1
        - B1<a>
        - B2<b>
        - A2
          - B3
      `
    )
  })

  it("can move down list nodes", () => {
    testingEditor.applyCommand(
      moveDown,
      markdown`
        - A1<a>
        - A2<b>
        - A3
      `,
      markdown`
        - A3
        - A1<a>
        - A2<b>
      `
    )
  })

  it("can move down and dedent list nodes to parent list", () => {
    testingEditor.applyCommand(
      moveDown,
      markdown`
        - A1
        - A2
          - B1<a>
          - B2<b>
        - A3
      `,
      markdown`
        - A1
        - A2
        - A3
        - B1<a>
        - B2<b>
      `
    )
  })
})
