// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import * as Record from "effect/Record"
import { backspaceCommand, createListKeymap, listKeymap } from "@thomasfosterau/effect-richtext/FlatList"
import { expectStateToEqual, keyboard, setupTestingEditor } from "./setup.ts"

describe("Keymap", () => {
  const testingEditor = setupTestingEditor()
  const markdown = testingEditor.markdown

  describe("Backspace", () => {
    it("should delete the empty paragraph between two list nodes", () => {
      testingEditor.applyCommand(
        backspaceCommand,
        testingEditor.doc(
          testingEditor.bulletList(testingEditor.p("A1")),
          testingEditor.p("<a>"),
          testingEditor.bulletList(testingEditor.p("A2"))
        ),
        testingEditor.doc(
          testingEditor.bulletList(testingEditor.p("A1")),
          testingEditor.bulletList(testingEditor.p("A2"))
        )
      )
    })

    it("can handle nested list", async () => {
      const doc1 = markdown`
        - A1
          - B1

          - <a>B2
      `
      const doc2 = markdown`
        - A1
          - B1

          <a>B2
      `
      const doc3 = markdown`
        - A1
          - B1

        <a>B2
      `
      const doc4 = markdown`
        - A1
          - B1<a>B2
      `

      testingEditor.add(doc1)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc2)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc3)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc4)
    })

    it("can handle nested list with multiple children", async () => {
      const doc1 = markdown`
        - A1
          - B1

          - <a>B2a

            B2b

            B2c
      `
      const doc2 = markdown`
        - A1
          - B1

          <a>B2a

          B2b

          B2c
      `
      const doc3 = markdown`
        - A1
          - B1<a>B2a

          B2b

          B2c
      `

      testingEditor.add(doc1)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc2)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc3)
    })

    it("can handle cursor in the middle child", async () => {
      const doc1 = markdown`
        - A1
          - B1

          - B2a

            <a>B2b

            B2c
      `
      const doc2 = markdown`
        - A1
          - B1

          - B2a<a>B2b

            B2c
      `
      testingEditor.add(doc1)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc2)
    })

    it("can handle cursor in the last child", async () => {
      const doc1 = markdown`
        - A1
          - B1

          - B2a

            B2b

            <a>B2c
      `
      const doc2 = markdown`
        - A1
          - B1

          - B2a

            B2b

          <a>B2c
      `
      const doc3 = markdown`
        - A1
          - B1

          - B2a

            B2b

        <a>B2c
      `
      testingEditor.add(doc1)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc2)
      keyboard.press("Backspace")
      expectStateToEqual(testingEditor.editor.state, doc3)
    })

    it("can skip collapsed content", () => {
      testingEditor.applyCommand(
        backspaceCommand,
        testingEditor.doc(
          testingEditor.collapsedToggleList(
            //
            testingEditor.p("A1"),
            testingEditor.bulletList(testingEditor.p("B1"))
          ),
          testingEditor.p("<a>A2")
        ),
        testingEditor.doc(
          testingEditor.collapsedToggleList(
            //
            testingEditor.p("A1<a>A2"),
            testingEditor.bulletList(testingEditor.p("B1"))
          )
        )
      )

      testingEditor.applyCommand(
        backspaceCommand,
        testingEditor.doc(
          testingEditor.collapsedToggleList(
            //
            testingEditor.p("A1"),
            testingEditor.bulletList(testingEditor.p("B1"))
          ),
          testingEditor.blockquote(testingEditor.p("<a>A2"))
        ),
        testingEditor.doc(
          testingEditor.collapsedToggleList(
            //
            testingEditor.p("A1<a>A2"),
            testingEditor.bulletList(testingEditor.p("B1"))
          )
        )
      )
    })
  })

  describe("createListKeymap", () => {
    const strictKeymap = createListKeymap({ strict: true })

    it("has the same keys as the default keymap", () => {
      expect(Record.keys(strictKeymap)).toEqual(Record.keys(listKeymap))
    })

    it("passes the strict option to the indent command", () => {
      const before = markdown`
        - A1<a>
        - A2
      `
      testingEditor.applyCommand(
        listKeymap["Mod-]"],
        before,
        markdown`
          - - A1<a>
          - A2
        `
      )
      testingEditor.applyCommand(strictKeymap["Mod-]"], before, null)
    })

    it("passes the strict option to the dedent command", () => {
      const before = markdown`
        - A1
          - B1<a>
            - C1
          - B2
      `
      testingEditor.applyCommand(
        listKeymap["Mod-["],
        before,
        markdown`
          - A1

          - B1<a>
            - - C1
            - B2
        `
      )
      testingEditor.applyCommand(
        strictKeymap["Mod-["],
        before,
        markdown`
          - A1

          - B1<a>
            - C1
            - B2
        `
      )
    })

    it("passes the strict option to the split command", () => {
      const before = markdown`
        - A1
          - <a>

        paragraph
      `
      const after = markdown`
        - A1

        - <a>

        paragraph
      `
      testingEditor.applyCommand(listKeymap.Enter, before, after)
      testingEditor.applyCommand(strictKeymap.Enter, before, after)
    })
  })
})
