// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { expectStateToEqual, keyboard, setupTestingEditor } from "./setup.ts"

describe("input rules", () => {
  const testingEditor = setupTestingEditor()

  it("can turn a paragraph into a bullet list", async () => {
    testingEditor.add(testingEditor.doc(testingEditor.p("<a>")))
    keyboard.type("- ")
    expectStateToEqual(testingEditor.editor.state, testingEditor.doc(testingEditor.bulletList(testingEditor.p("<a>"))))
  })

  it("can turn a paragraph into a task list", async () => {
    testingEditor.add(testingEditor.doc(testingEditor.p("<a>")))
    keyboard.type("- [x] ")
    expectStateToEqual(
      testingEditor.editor.state,
      testingEditor.doc(testingEditor.checkedTaskList(testingEditor.p("<a>")))
    )
  })

  it("can turn a paragraph into an ordered list", async () => {
    testingEditor.add(testingEditor.doc(testingEditor.p("<a>")))
    keyboard.type("1. ")
    expectStateToEqual(testingEditor.editor.state, testingEditor.doc(testingEditor.orderedList(testingEditor.p("<a>"))))
  })

  it("can turn a paragraph into an ordered list with a custom order counter", async () => {
    testingEditor.add(testingEditor.doc(testingEditor.p("<a>")))
    keyboard.type("99. ")
    expectStateToEqual(
      testingEditor.editor.state,
      testingEditor.doc(testingEditor.ordered99List(testingEditor.p("<a>")))
    )
  })

  it("does not turn a paragraph into an ordered list when the number fills the input rule window", async () => {
    // Input rules only see the last 500 characters before the caret, so `^`
    // matches at the start of that window, not at the start of the paragraph.
    const text = "a" + "1".repeat(499) + "."
    testingEditor.add(testingEditor.doc(testingEditor.p(`${text}<a>`)))
    keyboard.type(" ")
    expectStateToEqual(testingEditor.editor.state, testingEditor.doc(testingEditor.p(`${text} <a>`)))
  })

  it("can change list type", async () => {
    testingEditor.add(testingEditor.doc(testingEditor.uncheckedTaskList(testingEditor.p("<a>"))))
    keyboard.type("1. ")
    expectStateToEqual(testingEditor.editor.state, testingEditor.doc(testingEditor.orderedList(testingEditor.p("<a>"))))
  })

  it('can reset the attribute "collapsed" when changing list type', async () => {
    testingEditor.add(testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("<a>"))))
    expect(testingEditor.editor.state.doc.childUnsafe(0).toJSON().attrs?.collapsed).toBe(true)
    keyboard.type("1. ")
    expectStateToEqual(testingEditor.editor.state, testingEditor.doc(testingEditor.orderedList(testingEditor.p("<a>"))))
    expect(testingEditor.editor.state.doc.childUnsafe(0).toJSON().attrs?.collapsed).toBe(false)
  })

  it("can turn a paragraph into a sub-list", async () => {
    testingEditor.add(
      testingEditor.doc(
        testingEditor.bulletList(
          //
          testingEditor.p("A1"),
          testingEditor.p("<a>A1"),
          testingEditor.p("A1")
        )
      )
    )
    keyboard.type("- ")

    expectStateToEqual(
      testingEditor.editor.state,
      testingEditor.doc(
        testingEditor.bulletList(
          //
          testingEditor.p("A1"),
          testingEditor.bulletList(testingEditor.p("<a>A1")),
          testingEditor.p("A1")
        )
      )
    )
  })

  it("can ignore the input rule if it's already that list type", async () => {
    testingEditor.add(
      testingEditor.doc(
        testingEditor.bulletList(
          //
          testingEditor.p("<a>A1"),
          testingEditor.p("A1")
        )
      )
    )
    keyboard.type("- ")

    expectStateToEqual(
      testingEditor.editor.state,
      testingEditor.doc(
        testingEditor.bulletList(
          //
          testingEditor.p("- A1"),
          testingEditor.p("A1")
        )
      )
    )
  })
})
