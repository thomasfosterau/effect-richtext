// How tableEditing normalizes selections, cell bookmarks, and the
// table queries.
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { EditorState, NodeSelection, type Selection, TextSelection } from "@thomasfosterau/effect-richtext/State"
import {
  CellSelection,
  findCellPos,
  findCellRange,
  findTable,
  getCellsInColumn,
  getCellsInRow,
  tableEditing
} from "@thomasfosterau/effect-richtext/Tables"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf } from "../utils/present.ts"
import { doc, p, table, td, tr } from "./build.ts"

// Cells at 2, 7 (first row) and 14, 19 (second row); text at 4, 9, 16, 21.
const grid = doc(table(tr(td(p("a")), td(p("b"))), tr(td(p("c")), td(p("d")))))

const select = (selection: (d: typeof grid) => Selection<any>, allowTableNodeSelection = false) => {
  const state = EditorState.createUnsafe({ doc: grid, plugins: [tableEditing({ allowTableNodeSelection })] })
  return state.applyTransactionUnsafe(state.tr.setSelectionUnsafe(selection(grid))).state.selection
}

describe("tableEditing's selection normalization", () => {
  it("turns a selected cell into a cell selection", () => {
    const sel = instanceOf(
      CellSelection,
      select((taggedNode) => NodeSelection.createUnsafe(taggedNode, 7))
    )
    ist(sel.$anchorCell.pos, 7)
    ist(sel.$headCell.pos, 7)
  })

  it("turns a selected row into a row selection", () => {
    const sel = instanceOf(
      CellSelection,
      select((taggedNode) => NodeSelection.createUnsafe(taggedNode, 13))
    )
    ist(sel.isRowSelection(), true)
    ist(sel.ranges.length, 2)
  })

  it("turns a selected table into a selection of all its cells", () => {
    const sel = instanceOf(
      CellSelection,
      select((taggedNode) => NodeSelection.createUnsafe(taggedNode, 0))
    )
    ist(sel.ranges.length, 4)
  })

  it("keeps a selected table with allowTableNodeSelection", () =>
    ist(select((taggedNode) => NodeSelection.createUnsafe(taggedNode, 0), true) instanceof NodeSelection, true))

  it("collapses a text selection across a cell boundary", () => {
    const sel = select((taggedNode) => TextSelection.createUnsafe(taggedNode, 5, 9))
    ist(sel.from, 5)
    ist(sel.empty, true)
  })

  it("narrows a text selection that ends at the start of another cell", () => {
    const sel = select((taggedNode) => TextSelection.createUnsafe(taggedNode, 4, 16))
    ist(sel.from, 4)
    ist(sel.to, 5)
  })
})

describe("CellBookmark", () => {
  const withPara = doc(p("x"), table(tr(td(p("a")), td(p("b")))))
  const tableStart = 3

  it("maps through changes and resolves to a cell selection", () => {
    const sel = CellSelection.createUnsafe(withPara, tableStart + 2, tableStart + 7)
    const state = EditorState.createUnsafe({ doc: withPara })
    const tr = state.tr.insertTextUnsafe("yy", 1)
    const restored = instanceOf(CellSelection, sel.getBookmark().map(tr.mapping).resolve(tr.doc))
    ist(restored.$anchorCell.pos, tableStart + 4)
    ist(restored.$headCell.pos, tableStart + 9)
  })

  it("resolves to a nearby selection once the cells are gone", () => {
    const sel = CellSelection.createUnsafe(withPara, tableStart + 2, tableStart + 7)
    const state = EditorState.createUnsafe({ doc: withPara })
    const tr = state.tr.deleteUnsafe(tableStart, withPara.content.size)
    const restored = sel.getBookmark().map(tr.mapping).resolve(tr.doc)
    ist(restored instanceof CellSelection, false)
  })
})

describe("table queries", () => {
  it("finds the table around a position", () => {
    const found = getSome(findTable(grid.resolveUnsafe(4)))
    ist(found.pos, 0)
    ist(found.start, 1)
    ist(found.depth, 1)
    ist(Option.isNone(findTable(doc(p("x")).resolveUnsafe(1))), true)
  })

  it("finds the cell at or near a position", () => {
    ist(getSome(findCellPos(grid, 4)).pos, 2)
    // Before the first row: the first cell after it.
    ist(getSome(findCellPos(grid, 1)).pos, 2)
    // After the last row: the last cell before it.
    ist(getSome(findCellPos(grid, 25)).pos, 19)
  })

  it("finds the cells of a selection or of hit points", () => {
    const text = TextSelection.createUnsafe(grid, 4)
    const [$anchor, $head] = getSome(findCellRange(text, 4, 21))
    ist($anchor.pos, 2)
    ist($head.pos, 19)
    const cells = CellSelection.createUnsafe(grid, 7, 14)
    const [$a, $h] = getSome(findCellRange(cells))
    ist($a.pos, 7)
    ist($h.pos, 14)
  })

  it("lists the cells in a column or row", () => {
    const sel = TextSelection.createUnsafe(grid, 4)
    ist(
      getSome(getCellsInColumn(0, sel))
        .map((cell) => cell.pos)
        .join(),
      "2,14"
    )
    ist(
      getSome(getCellsInRow(1, sel))
        .map((cell) => cell.pos)
        .join(),
      "14,19"
    )
    ist(Option.isNone(getCellsInRow(2, sel)), true)
  })
})
