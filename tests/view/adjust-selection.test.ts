// The `adjustSelectionFromDOM` prop (prosemirror-view 1.43), on the core view
// and through the compat facade.
import { describe, expect, it } from "@effect/vitest"
import { Selection as PMSelection } from "@thomasfosterau/effect-richtext/compat/state"
import { doc as pmDoc, p as pmP } from "@thomasfosterau/effect-richtext/compat/test-builder"
import { Plugin, Selection, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { doc, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import { present } from "../utils/present.ts"
import { getSome } from "../utils/option.ts"
import * as Compat from "./compat-view.ts"
import { findTextNode, flush, tempEditor } from "./helpers.ts"

// Puts the DOM selection at `offset` in `text`.
const setDOMSel = (text: Text, offset: number) => {
  const range = document.createRange()
  range.setStart(text, offset)
  range.setEnd(text, offset)
  const sel = present(window.getSelection())
  sel.removeAllRanges()
  sel.addRange(range)
}

describe("adjustSelectionFromDOM", () => {
  it("adjusts a selection read from the DOM, each handler after the one before", () => {
    const calls: Array<number> = []
    const view = tempEditor({
      doc: doc(p("one"), p("two")),
      adjustSelectionFromDOM: (_view, selection) => {
        calls.push(selection.head)
        return Selection.atStart(selection.$head.doc)
      },
      plugins: [
        new Plugin({
          props: {
            adjustSelectionFromDOM: (_view, selection) => {
              calls.push(selection.head)
              return TextSelection.createUnsafe(selection.$head.doc, 3)
            }
          }
        })
      ]
    })
    view.focus()
    setDOMSel(getSome(findTextNode(view.dom, "two")), 2)
    flush(view)

    // The direct prop runs first, then the plugin's, given its result.
    expect(calls.slice(0, 2)).toEqual([8, 1])
    expect(view.state.selection.head).toBe(3)
  })

  it("works through the compat facade", () => {
    const view = Compat.tempEditor({
      doc: pmDoc(pmP("one"), pmP("two")),
      adjustSelectionFromDOM: (_view, selection) => PMSelection.atEnd(selection.$head.doc)
    })
    view.focus()
    setDOMSel(present(Compat.findTextNode(view.dom, "one")), 1)
    Compat.flush(view)

    expect(view.state.selection.head).toBe(9)
  })
})
