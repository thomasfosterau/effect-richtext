// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { protectCollapsed } from "@thomasfosterau/effect-richtext/FlatList"
import { AllSelection } from "@thomasfosterau/effect-richtext/State"
import { expectStateToEqual, keyboard, setupTestingEditor } from "./setup.ts"

describe("protectCollapsed", () => {
  const {
    add,
    doc,
    p: nodeBuilder,
    editor,
    view,
    dispatchCommand,
    collapsedToggleList,
    expandedToggleList
  } = setupTestingEditor()

  const selectAll = () => {
    view.dispatch(view.state.tr.setSelectionUnsafe(new AllSelection(view.state.doc)))
  }

  it("can skip collapsed content", async () => {
    add(
      doc(
        collapsedToggleList(
          //
          nodeBuilder("1<a>23"),
          nodeBuilder("456")
        ),
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("4<b>56")
        )
      )
    )
    keyboard.press("Enter")
    expectStateToEqual(
      editor.state,
      doc(
        expandedToggleList(
          //
          nodeBuilder("1<a>23"),
          nodeBuilder("456")
        ),
        expandedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("4<b>56")
        )
      )
    )
  })

  it("does not protect an explicit select-all", () => {
    add(
      doc(
        nodeBuilder("above"),
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("456")
        ),
        nodeBuilder("below")
      )
    )
    selectAll()
    expect(dispatchCommand(protectCollapsed)).toBe(false)
    expect(view.state.doc.childUnsafe(1).attrs["collapsed"]).toBe(true)
  })

  it("deletes collapsed content on Backspace after an explicit select-all", async () => {
    add(
      doc(
        nodeBuilder("above"),
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("456")
        ),
        nodeBuilder("below")
      )
    )
    selectAll()
    keyboard.press("Backspace")
    expectStateToEqual(editor.state, doc(nodeBuilder()))
  })
})
