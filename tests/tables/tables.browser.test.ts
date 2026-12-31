// The table plugins in a live view: cell selection from the mouse and
// keyboard, pasting cells, fixing tables, and column resizing.
import { afterEach, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { EditorState, type Plugin, type Transaction } from "@thomasfosterau/effect-richtext/State"
import {
  CellSelection,
  columnResizing,
  columnResizingPluginKey,
  handlePaste,
  tableEditing,
  tablesCSS
} from "@thomasfosterau/effect-richtext/Tables"
import { eq } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import { injectCSSUnsafe } from "@thomasfosterau/effect-richtext/ViewCss"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { workspace } from "../view/helpers.ts"
import { c11, cEmpty, doc, p, schema, selectionFor, table, td, tr } from "./build.ts"

let current = Option.none<EditorView<any, any, any>>()

afterEach(() => {
  Option.map(current, (view) => view.destroy())
  current = Option.none()
})

function mount(
  taggedNode: ReturnType<typeof doc>,
  plugins: ReadonlyArray<Plugin<any, any, any>>
): EditorView<any, any, any> {
  injectCSSUnsafe(document, tablesCSS)
  const state = EditorState.createUnsafe({ schema, doc: taggedNode, selection: selectionFor(taggedNode), plugins })
  const view = EditorView.makeUnsafe(workspace(), { state })
  current = Option.some(view)
  return view
}

const cells = (view: EditorView<any, any, any>) => Array.from(view.dom.querySelectorAll("td, th"))

const center = (el: Element) => {
  const rect = el.getBoundingClientRect()
  return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
}

describe("tableEditing", () => {
  it("selects cells by dragging the mouse across them", () => {
    const view = mount(doc(table(tr(td(p("a")), td(p("b"))), tr(td(p("c")), td(p("d"))))), [tableEditing()])
    const [first, , , last] = cells(view)
    first.dispatchEvent(new MouseEvent("mousedown", { ...center(first), button: 0, bubbles: true }))
    last.dispatchEvent(new MouseEvent("mousemove", { ...center(last), bubbles: true }))
    last.dispatchEvent(new MouseEvent("mouseup", { ...center(last), bubbles: true }))
    const sel = view.state.selection
    ist(sel instanceof CellSelection, true)
    ist(sel.ranges.length, 4)
  })

  it("draws a cell selection", () => {
    const view = mount(doc(table(tr(td(p("x<anchor>")), td(p("x<head>")), c11))), [tableEditing()])
    ist(view.state.selection instanceof CellSelection, true)
    ist(view.dom.querySelectorAll(".selectedCell").length, 2)
  })

  it("extends a selection into a cell selection with shift-arrow", () => {
    const view = mount(doc(table(tr(td(p("ab<cursor>")), td(p("cd"))))), [tableEditing()])
    view.focus()
    const event = new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true, cancelable: true })
    view.dom.dispatchEvent(event)
    ist(view.state.selection instanceof CellSelection, true)
    ist(view.state.selection.ranges.length, 2)
  })

  it("moves to the next cell with an arrow key at the end of a cell", () => {
    const view = mount(doc(table(tr(td(p("ab<cursor>")), td(p("cd"))))), [tableEditing()])
    view.focus()
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }))
    ist(view.state.selection.head, 10)
  })

  it("leaves the table with an arrow key in its last row", () => {
    const view = mount(doc(table(tr(td(p("ab<cursor>")))), p("after")), [tableEditing()])
    view.focus()
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }))
    ist(view.state.selection.$head.parent.textContent, "after")
  })

  it("clears selected cells on backspace", () => {
    const view = mount(doc(table(tr(td(p("x<anchor>")), td(p("x<head>")), c11))), [tableEditing()])
    view.focus()
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }))
    ist(view.state.doc, doc(table(tr(cEmpty, cEmpty, c11))), eq)
  })

  it("pastes cells over the cells at the cursor", () => {
    const view = mount(doc(table(tr(td(p("a<cursor>")), td(p("b"))), tr(td(p("c")), td(p("d"))))), [tableEditing()])
    const source = doc(table(tr(td(p("1")), td(p("2")))))
    ist(handlePaste(view, new ClipboardEvent("paste"), source.sliceUnsafe(2, source.content.size - 2)), true)
    ist(view.state.doc, doc(table(tr(td(p("1")), td(p("2"))), tr(td(p("c")), td(p("d"))))), eq)
  })

  it("keeps tables rectangular after changes", () => {
    const view = mount(doc(table(tr(c11, c11), tr(c11, c11))), [tableEditing()])
    // Delete the last cell of the second row.
    const cellPos = 19
    const node = getSome(view.state.doc.nodeAt(cellPos))
    const tr_: Transaction<any> = view.state.tr.deleteUnsafe(cellPos, cellPos + node.nodeSize)
    view.dispatchUnsafe(tr_)
    ist(view.state.doc, doc(table(tr(c11, c11), tr(c11, cEmpty))), eq)
  })
})

describe("columnResizing", () => {
  it("renders tables with a colgroup and the cells' widths", () => {
    const view = mount(doc(table(tr(td({ colwidth: [120] }, p("a")), td(p("b"))))), [columnResizing(), tableEditing()])
    ist(view.dom.querySelectorAll(".tableWrapper").length, 1)
    const cols = Array.from(view.dom.querySelectorAll("col"))
    ist(cols.length, 2)
    ist(cols[0] instanceof HTMLElement && cols[0].style.width, "120px")
  })

  it("resizes a column by dragging its edge", () => {
    const view = mount(doc(table(tr(td({ colwidth: [120] }, p("a")), td({ colwidth: [120] }, p("b"))))), [
      columnResizing(),
      tableEditing()
    ])
    const [first] = cells(view)
    const rect = first.getBoundingClientRect()
    const edge = { clientX: rect.right - 2, clientY: rect.top + rect.height / 2 }
    first.dispatchEvent(new MouseEvent("mousemove", { ...edge, bubbles: true }))
    ist(getSome(columnResizingPluginKey.getState(view.state)).activeHandle > -1, true)
    ist(view.dom.querySelectorAll(".column-resize-handle").length, 1)
    first.dispatchEvent(new MouseEvent("mousedown", { ...edge, button: 0, bubbles: true }))
    const to = { clientX: edge.clientX + 40, clientY: edge.clientY }
    window.dispatchEvent(new MouseEvent("mousemove", { ...to, buttons: 1, bubbles: true }))
    window.dispatchEvent(new MouseEvent("mouseup", { ...to, bubbles: true }))
    ist(getSome(view.state.doc.nodeAt(2)).attrs.colwidth?.[0], 160)
  })

  it("resizes a column without a width from its rendered width", () => {
    const view = mount(doc(table(tr(td(p("a")), td(p("b"))))), [columnResizing(), tableEditing()])
    const [first] = cells(view)
    const rect = first.getBoundingClientRect()
    const edge = { clientX: rect.right - 2, clientY: rect.top + rect.height / 2 }
    first.dispatchEvent(new MouseEvent("mousemove", { ...edge, bubbles: true }))
    first.dispatchEvent(new MouseEvent("mousedown", { ...edge, button: 0, bubbles: true }))
    const to = { clientX: edge.clientX + 30, clientY: edge.clientY }
    window.dispatchEvent(new MouseEvent("mousemove", { ...to, buttons: 1, bubbles: true }))
    window.dispatchEvent(new MouseEvent("mouseup", { ...to, bubbles: true }))
    ist(getSome(view.state.doc.nodeAt(2)).attrs.colwidth?.[0], Math.round(rect.width) + 30)
  })
})
