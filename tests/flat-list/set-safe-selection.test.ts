// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { getSafeSelection, setSafeSelection } from "@thomasfosterau/effect-richtext/FlatList"
import { TextSelection } from "@thomasfosterau/effect-richtext/State"
import { setupTestingEditor, syncCommand } from "./setup.ts"

describe("setSafeSelection", () => {
  const { doc, p, collapsedToggleList, expandedToggleList, bulletList, applyCommand } = setupTestingEditor()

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
          p("123"),
          p("45<a>6")
        )
      ),
      doc(
        collapsedToggleList(
          //
          p("123<a>"),
          p("456")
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
                p("123"),
                p("45<a>6")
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
                p("123<a>"),
                p("456")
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
          p("12<a>3"),
          p("456")
        )
      ),
      doc(
        collapsedToggleList(
          //
          p("12<a>3"),
          p("456")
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
          p("123"),
          p("45<a>6")
        ),
        expandedToggleList(
          //
          p("12<b>3"),
          p("456")
        )
      ),
      doc(
        collapsedToggleList(
          //
          p("123<a>"),
          p("456")
        ),
        expandedToggleList(
          //
          p("123"),
          p("456")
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
          p("1<a>23"),
          p("456")
        ),
        collapsedToggleList(
          //
          p("123"),
          p("4<b>56")
        )
      ),
      doc(
        expandedToggleList(
          //
          p("123"),
          p("456")
        ),
        collapsedToggleList(
          //
          p("123<a>"),
          p("456")
        )
      )
    )
  })
})

describe("getSafeSelection", () => {
  const { doc, p, collapsedToggleList, applyCommand } = setupTestingEditor()

  const command = syncCommand((state, dispatch) => {
    dispatch?.(state.tr.setSelectionUnsafe(getSafeSelection(state.selection)))
    return true
  })

  it("can move cursor outside of collapsed content", () => {
    applyCommand(
      command,
      doc(collapsedToggleList(p("123"), p("45<a>6"))),
      doc(collapsedToggleList(p("123<a>"), p("456")))
    )
  })

  it("can keep the visible part of a range selection", () => {
    applyCommand(
      command,
      doc(collapsedToggleList(p("1<a>23"), p("45<b>6"))),
      doc(collapsedToggleList(p("1<a>23<b>"), p("456")))
    )
  })

  it("can return the same selection outside of collapsed content", () => {
    const node = doc(collapsedToggleList(p("1<a>23"), p("456")))
    const selection = TextSelection.createUnsafe(node, 3)
    expect(getSafeSelection(selection)).toBe(selection)
  })
})
