// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { createUnwrapListCommand } from "@thomasfosterau/effect-richtext/FlatList"
import { NodeSelection } from "@thomasfosterau/effect-richtext/State"
import { expectStateToEqual, setupTestingEditor } from "./setup.ts"

describe("unwrapList", () => {
  const testingEditor = setupTestingEditor()
  const { doc, p: nodeBuilder, bulletList, orderedList, checkedTaskList } = testingEditor
  const unwrapList = createUnwrapListCommand()

  it("can unwrap a list node selection", () => {
    const doc1 = doc(bulletList(nodeBuilder("P1"), nodeBuilder("P2")))
    const doc2 = doc(nodeBuilder("P1"), nodeBuilder("P2"))

    testingEditor.add(doc1)
    const selection = new NodeSelection(testingEditor.view.state.doc.resolveUnsafe(0))
    expect(selection.node.type.name).toEqual("list")
    testingEditor.view.dispatch(testingEditor.view.state.tr.setSelectionUnsafe(selection))

    expect(testingEditor.dispatchCommand(unwrapList)).toEqual(true)
    expectStateToEqual(testingEditor.editor.state, doc2)
  })

  it("can unwrap a list node selection in a nested list", () => {
    const doc1 = doc(orderedList(checkedTaskList(nodeBuilder("P1"), nodeBuilder("P2"))))
    const doc2 = doc(orderedList(nodeBuilder("P1"), nodeBuilder("P2")))

    testingEditor.add(doc1)
    const selection = new NodeSelection(testingEditor.view.state.doc.resolveUnsafe(1))
    expect(selection.node.type.name).toEqual("list")
    const attrs = selection.node.toJSON().attrs ?? {}
    expect(attrs.kind).toEqual("task")
    testingEditor.view.dispatch(testingEditor.view.state.tr.setSelectionUnsafe(selection))

    expect(testingEditor.dispatchCommand(unwrapList)).toEqual(true)
    expectStateToEqual(testingEditor.editor.state, doc2)
  })

  it("can unwrap a paragraph inside a list node", () => {
    const doc1 = doc(orderedList(nodeBuilder("P<a>1")))
    const doc2 = doc(nodeBuilder("P<a>1"))
    testingEditor.applyCommand(unwrapList, doc1, doc2)
  })

  it("can unwrap all paragraphs inside a list node event only part of them are selected", () => {
    const doc1 = doc(orderedList(nodeBuilder("P1"), nodeBuilder("P2<a>"), nodeBuilder("P3")))
    const doc2 = doc(nodeBuilder("P1"), nodeBuilder("P2<a>"), nodeBuilder("P3"))
    testingEditor.applyCommand(unwrapList, doc1, doc2)
  })

  it("can unwrap all paragraphs inside a list node", () => {
    const doc1 = doc(orderedList(nodeBuilder("<a>P1"), nodeBuilder("P2"), nodeBuilder("P3<b>")))
    const doc2 = doc(nodeBuilder("<a>P1"), nodeBuilder("P2"), nodeBuilder("P3<b>"))
    testingEditor.applyCommand(unwrapList, doc1, doc2)
  })

  it("can unwrap multiple lists", () => {
    const doc1 = doc(
      nodeBuilder("P1"),
      orderedList(nodeBuilder("P2<a>")),
      orderedList(nodeBuilder("P3")),
      orderedList(nodeBuilder("P4<b>"), nodeBuilder("P5")),
      orderedList(nodeBuilder("P6"))
    )
    const doc2 = doc(
      nodeBuilder("P1"),
      nodeBuilder("P2<a>"),
      nodeBuilder("P3"),
      nodeBuilder("P4<b>"),
      nodeBuilder("P5"),
      orderedList(nodeBuilder("P6"))
    )
    testingEditor.applyCommand(unwrapList, doc1, doc2)
  })
})
