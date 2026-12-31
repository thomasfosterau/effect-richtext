// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, it } from "@effect/vitest"
import { createToggleListCommand } from "@thomasfosterau/effect-richtext/FlatList"
import { setupTestingEditor } from "./setup.ts"

describe("toggleList", () => {
  const testingEditor = setupTestingEditor()
  const { doc, p: nodeBuilder, orderedList, bulletList, uncheckedTaskList } = testingEditor
  const toggleList = createToggleListCommand({ kind: "ordered" })

  it("can toggle list", () => {
    const doc1 = doc(nodeBuilder("P1<a>"), nodeBuilder("P2"))
    const doc2 = doc(orderedList(nodeBuilder("P1<a>")), nodeBuilder("P2"))

    testingEditor.applyCommand(toggleList, doc1, doc2)
    testingEditor.applyCommand(toggleList, doc2, doc1)
  })

  it("can toggle list with multiple selected paragraphs", () => {
    const doc1 = doc(nodeBuilder("P1"), nodeBuilder("<a>P2"), nodeBuilder("P3<b>"), nodeBuilder("P4"))
    const doc2 = doc(
      nodeBuilder("P1"),
      orderedList(nodeBuilder("<a>P2")),
      orderedList(nodeBuilder("P3<b>")),
      nodeBuilder("P4")
    )

    testingEditor.applyCommand(toggleList, doc1, doc2)
    testingEditor.applyCommand(toggleList, doc2, doc1)
  })

  it("can toggle a list to another kind", () => {
    const toggleBullet = createToggleListCommand({ kind: "bullet" })
    const toggleTask = createToggleListCommand({ kind: "task" })

    const doc1 = doc(nodeBuilder("P1<a>"), nodeBuilder("P2"))
    const doc2 = doc(uncheckedTaskList(nodeBuilder("P1<a>")), nodeBuilder("P2"))
    const doc3 = doc(bulletList(nodeBuilder("P1<a>")), nodeBuilder("P2"))

    testingEditor.applyCommand(toggleTask, doc1, doc2)
    testingEditor.applyCommand(toggleBullet, doc2, doc3)
    testingEditor.applyCommand(toggleTask, doc3, doc2)
    testingEditor.applyCommand(toggleTask, doc2, doc1)
  })
})
