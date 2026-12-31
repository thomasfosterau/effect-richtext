// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { createSplitListCommand, enterCommand } from "@thomasfosterau/effect-richtext/FlatList"
import { NodeSelection } from "@thomasfosterau/effect-richtext/State"
import { expectStateToEqual, keyboard, setupTestingEditor } from "./setup.ts"

describe("splitList", () => {
  const {
    add,
    doc,
    p: nodeBuilder,
    bulletList,
    blockquote,
    editor,
    markdown,
    applyCommand,
    collapsedToggleList,
    expandedToggleList,
    checkedTaskList,
    uncheckedTaskList,
    listWithAttrs
  } = setupTestingEditor()

  const starBulletList = listWithAttrs({ kind: "bullet", marker: "*" })
  const checkedStarTaskList = listWithAttrs({
    kind: "task",
    marker: "*",
    checked: true
  })
  const uncheckedStarTaskList = listWithAttrs({
    kind: "task",
    marker: "*",
    checked: false
  })

  it("can split non-empty item", () => {
    applyCommand(
      enterCommand,
      markdown`
        - 123
        - 234<a>

        paragraph
      `,
      markdown`
        - 123
        - 234
        - <a>

        paragraph
      `
    )

    applyCommand(
      enterCommand,
      markdown`
        - 123
        - 23<a>4
      `,
      markdown`
        - 123
        - 23
        - <a>4
      `
    )

    applyCommand(
      enterCommand,
      markdown`
        - 1<a>23
        - 234
      `,
      markdown`
        - 1
        - <a>23
        - 234
      `
    )
  })

  it("can split non-empty sub item", () => {
    applyCommand(
      enterCommand,
      markdown`
        - 123
          - 456<a>

        paragraph
      `,
      markdown`
        - 123
          - 456
          - <a>

        paragraph
      `
    )
  })

  it("can delete empty item", () => {
    applyCommand(
      enterCommand,
      markdown`
        - 123
        - <a>

        paragraph
      `,
      markdown`
        - 123

        <a>

        paragraph
      `
    )

    applyCommand(
      enterCommand,
      markdown`
        - 123
        - <a>
        - 456
      `,
      markdown`
        - 123

        <a>

        - 456
      `
    )

    applyCommand(
      enterCommand,
      markdown`
        - <a>
        - 123
      `,
      markdown`
        <a>

        - 123
      `
    )
  })

  it("can dedent the last empty sub item", () => {
    applyCommand(
      enterCommand,
      markdown`
        - A1
          - <a>

        paragraph
      `,
      markdown`
        - A1

        - <a>

        paragraph
      `
    )

    applyCommand(
      enterCommand,
      markdown`
        - A1
          - B1

          - <a>

        paragraph
      `,
      markdown`
        - A1
          - B1

        - <a>

        paragraph
      `
    )
  })

  it("can delete selected text", () => {
    applyCommand(
      enterCommand,
      markdown`
        - <a>123<b>
        - 456
      `,
      markdown`
        -
        - <cusror>
        - 456
      `
    )
  })

  it("can set attributes correctly", () => {
    applyCommand(
      enterCommand,
      doc(
        checkedTaskList(nodeBuilder("<a>A1")),
        uncheckedTaskList(nodeBuilder("A2")),
        uncheckedTaskList(nodeBuilder("A3"))
      ),
      doc(
        uncheckedTaskList(nodeBuilder("")),
        checkedTaskList(nodeBuilder("<a>A1")),
        uncheckedTaskList(nodeBuilder("A2")),
        uncheckedTaskList(nodeBuilder("A3"))
      )
    )

    applyCommand(
      enterCommand,
      doc(
        uncheckedTaskList(nodeBuilder("A1")),
        checkedTaskList(nodeBuilder("A2<a>")),
        uncheckedTaskList(nodeBuilder("A3"))
      ),
      doc(
        uncheckedTaskList(nodeBuilder("A1")),
        checkedTaskList(nodeBuilder("A2")),
        uncheckedTaskList(nodeBuilder("<a>")),
        uncheckedTaskList(nodeBuilder("A3"))
      )
    )

    applyCommand(
      enterCommand,
      doc(
        uncheckedTaskList(nodeBuilder("A1")),
        checkedTaskList(nodeBuilder("A<a>2")),
        uncheckedTaskList(nodeBuilder("A3"))
      ),
      doc(
        uncheckedTaskList(nodeBuilder("A1")),
        checkedTaskList(nodeBuilder("A")),
        uncheckedTaskList(nodeBuilder("<a>2")),
        uncheckedTaskList(nodeBuilder("A3"))
      )
    )
  })

  it("inherits splittable attributes", () => {
    // At the end of an item
    applyCommand(
      enterCommand,
      doc(starBulletList(nodeBuilder("A1<a>"))),
      doc(starBulletList(nodeBuilder("A1")), starBulletList(nodeBuilder("<a>")))
    )

    // In the middle of an item
    applyCommand(
      enterCommand,
      doc(starBulletList(nodeBuilder("A<a>1"))),
      doc(starBulletList(nodeBuilder("A")), starBulletList(nodeBuilder("<a>1")))
    )

    // At the start of an item
    applyCommand(
      enterCommand,
      doc(starBulletList(nodeBuilder("<a>A1"))),
      doc(starBulletList(nodeBuilder("")), starBulletList(nodeBuilder("<a>A1")))
    )
  })

  it("resets non-splittable attributes while inheriting splittable ones", () => {
    applyCommand(
      enterCommand,
      doc(checkedStarTaskList(nodeBuilder("A1<a>"))),
      doc(checkedStarTaskList(nodeBuilder("A1")), uncheckedStarTaskList(nodeBuilder("<a>")))
    )
  })

  it("escapes the item when the cursor is in the first paragraph of the item", () => {
    applyCommand(
      enterCommand,
      markdown`
        - 123<a>

          456

          789
      `,
      markdown`
        - 123

        - <a>

          456

          789
      `
    )

    // Nested list item
    applyCommand(
      enterCommand,
      markdown`
        - Parent
          - 123<a>

            456

            789
      `,
      markdown`
        - Parent
          - 123

          - <a>

            456

            789
      `
    )
  })

  it("can create new paragraph when the caret is not inside the first child of the list", async () => {
    // Cursor in the last paragraph of the item
    add(
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("456<a>")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("456"),
          nodeBuilder("<a>")
        )
      )
    )

    // Cursor in the middle paragraph of the item
    add(
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("456<a>"),
          nodeBuilder("789")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("456"),
          nodeBuilder("<a>"),
          nodeBuilder("789")
        )
      )
    )

    // Cursor in the last paragraph of the item (nested list item)
    add(
      doc(
        bulletList(
          nodeBuilder("parent"),
          bulletList(
            //
            nodeBuilder("123"),
            nodeBuilder("<a>456")
          )
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        bulletList(
          nodeBuilder("parent"),
          bulletList(
            //
            nodeBuilder("123"),
            nodeBuilder(""),
            nodeBuilder("<a>456")
          )
        )
      )
    )

    add(
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("<a>")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder(""),
          nodeBuilder("<a>")
        )
      )
    )

    add(
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder("<a>"),
          nodeBuilder("456")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        bulletList(
          //
          nodeBuilder("123"),
          nodeBuilder(""),
          nodeBuilder("<a>"),
          nodeBuilder("456")
        )
      )
    )
  })

  it("can skip collapsed content", async () => {
    // Cursor in the last paragraph of the item
    add(
      doc(
        collapsedToggleList(
          //
          nodeBuilder("1<a>23<b>"),
          nodeBuilder("456")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        collapsedToggleList(
          //
          nodeBuilder("1"),
          nodeBuilder("456")
        ),
        expandedToggleList(
          //
          nodeBuilder("<a>")
        )
      )
    )
  })

  it("won't effect non-list document", async () => {
    applyCommand(
      enterCommand,
      markdown`
        # h1

        1<a>23
      `,
      null
    )

    applyCommand(
      enterCommand,
      markdown`
        # h1

        123

        > 4<a>56
      `,
      null
    )

    add(
      doc(
        blockquote(
          nodeBuilder("123"),
          blockquote(
            //
            nodeBuilder("4<a>56")
          )
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        blockquote(
          nodeBuilder("123"),
          blockquote(
            //
            nodeBuilder("4"),
            nodeBuilder("<a>56")
          )
        )
      )
    )
  })

  it("can split list node for a block node selection", async () => {
    add(markdown`
      # h1

      1. ***
    `)

    let hrPos = -1
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "horizontal_rule") {
        hrPos = pos
      }
      return true
    })

    expect(hrPos > -1).toBe(true)
    const nodeSelection = NodeSelection.createUnsafe(editor.state.doc, hrPos)
    editor.view.dispatch(editor.view.state.tr.setSelectionUnsafe(nodeSelection))
    expect(editor.view.state.selection.toJSON()).toMatchInlineSnapshot(`
      {
        "anchor": 5,
        "type": "node",
      }
    `)

    keyboard.press("Enter")

    expectStateToEqual(
      editor.state,
      markdown`
        # h1

        1. ***
        2. <a>\n
      `
    )
  })

  it("can dedent the last empty sub item in strict mode", () => {
    const splitList = createSplitListCommand({ strict: true })

    applyCommand(
      splitList,
      markdown`
        - A1
          - <a>

        paragraph
      `,
      markdown`
        - A1

        - <a>

        paragraph
      `
    )

    applyCommand(
      splitList,
      markdown`
        - A1
          - B1

          - <a>

        paragraph
      `,
      markdown`
        - A1
          - B1

        - <a>

        paragraph
      `
    )

    applyCommand(
      splitList,
      doc(
        bulletList(
          nodeBuilder("A1"),
          bulletList(nodeBuilder("<a>"), bulletList(nodeBuilder("B1"))),
          bulletList(nodeBuilder("B2"))
        )
      ),
      doc(
        bulletList(nodeBuilder("A1"), nodeBuilder("<a>"), bulletList(nodeBuilder("B1")), bulletList(nodeBuilder("B2")))
      )
    )
  })
})
