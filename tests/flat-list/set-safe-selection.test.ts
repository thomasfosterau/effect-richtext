// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { getSafeSelection, setSafeSelection } from "@thomasfosterau/effect-richtext/FlatList"
import { TextSelection } from "@thomasfosterau/effect-richtext/State"
import { setupTestingEditor, syncCommand } from "./setup.ts"

describe("setSafeSelection", () => {
  const {
    doc,
    p: nodeBuilder,
    collapsedToggleList,
    expandedToggleList,
    bulletList,
    applyCommand
  } = setupTestingEditor()

  const command = syncCommand((state, dispatch) => {
    dispatch?.(setSafeSelection(state.tr))
    return true
  })

  it("can move cursor outside of collapsed content", () => {
    applyCommand(
      command,
      doc(
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("45<a>6")
        )
      ),
      doc(
        collapsedToggleList(
          //
          nodeBuilder("123<a>"),
          nodeBuilder("456")
        )
      )
    )
  })

  it("can move cursor outside of collapsed and deep sub list", () => {
    applyCommand(
      command,
      doc(
        bulletList(
          bulletList(
            bulletList(
              collapsedToggleList(
                //
                nodeBuilder("123"),
                nodeBuilder("45<a>6")
              )
            )
          )
        )
      ),
      doc(
        bulletList(
          bulletList(
            bulletList(
              collapsedToggleList(
                //
                nodeBuilder("123<a>"),
                nodeBuilder("456")
              )
            )
          )
        )
      )
    )
  })

  it("does not change if the cursor is visible", () => {
    applyCommand(
      command,
      doc(
        collapsedToggleList(
          //
          nodeBuilder("12<a>3"),
          nodeBuilder("456")
        )
      ),
      doc(
        collapsedToggleList(
          //
          nodeBuilder("12<a>3"),
          nodeBuilder("456")
        )
      )
    )
  })

  it("can handle from position", () => {
    applyCommand(
      command,
      doc(
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("45<a>6")
        ),
        expandedToggleList(
          //
          nodeBuilder("12<b>3"),
          nodeBuilder("456")
        )
      ),
      doc(
        collapsedToggleList(
          //
          nodeBuilder("123<a>"),
          nodeBuilder("456")
        ),
        expandedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("456")
        )
      )
    )
  })

  it("can handle to position", () => {
    applyCommand(
      command,
      doc(
        expandedToggleList(
          //
          nodeBuilder("1<a>23"),
          nodeBuilder("456")
        ),
        collapsedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("4<b>56")
        )
      ),
      doc(
        expandedToggleList(
          //
          nodeBuilder("123"),
          nodeBuilder("456")
        ),
        collapsedToggleList(
          //
          nodeBuilder("123<a>"),
          nodeBuilder("456")
        )
      )
    )
  })
})

describe("getSafeSelection", () => {
  const { doc, p: nodeBuilder, collapsedToggleList, applyCommand } = setupTestingEditor()

  const command = syncCommand((state, dispatch) => {
    dispatch?.(state.tr.setSelectionUnsafe(getSafeSelection(state.selection)))
    return true
  })

  it("can move cursor outside of collapsed content", () => {
    applyCommand(
      command,
      doc(collapsedToggleList(nodeBuilder("123"), nodeBuilder("45<a>6"))),
      doc(collapsedToggleList(nodeBuilder("123<a>"), nodeBuilder("456")))
    )
  })

  it("can keep the visible part of a range selection", () => {
    applyCommand(
      command,
      doc(collapsedToggleList(nodeBuilder("1<a>23"), nodeBuilder("45<b>6"))),
      doc(collapsedToggleList(nodeBuilder("1<a>23<b>"), nodeBuilder("456")))
    )
  })

  it("can return the same selection outside of collapsed content", () => {
    const node = doc(collapsedToggleList(nodeBuilder("1<a>23"), nodeBuilder("456")))
    const selection = TextSelection.createUnsafe(node, 3)
    expect(getSafeSelection(selection)).toBe(selection)
  })
})
