// Modelled on prosemirror-tables/test/test-commands.ts (MIT, Marijn Haverbeke and others).
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  CellSelection,
  deleteCellSelection,
  deleteColumn,
  deleteRow,
  deleteTable,
  goToNextCell,
  mergeCells,
  moveTableColumn,
  moveTableRow,
  setCellAttr,
  splitCell,
  toggleHeader,
  toggleHeaderCell,
  toggleHeaderColumn,
  toggleHeaderRow
} from "@thomasfosterau/effect-richtext/Tables"
import ist from "../utils/ist.ts"
import {
  c,
  c11,
  cAnchor,
  cCursor,
  cEmpty,
  cHead,
  doc,
  h11,
  hCursor,
  hEmpty,
  mkState,
  p,
  run,
  table,
  td,
  test,
  th,
  tr
} from "./build.ts"

const selectionIn = (state: ReturnType<typeof mkState>) =>
  state.doc.resolveUnsafe(state.selection.from).parent.textContent

const cell = (text: string) => td(p(text))

describe("addColumnAfter", () => {
  it("can add a plain column", () =>
    test(
      doc(table(tr(c11, c11, c11), tr(c11, cCursor, c11), tr(c11, c11, c11))),
      addColumnAfter,
      doc(table(tr(c11, c11, cEmpty, c11), tr(c11, c11, cEmpty, c11), tr(c11, c11, cEmpty, c11)))
    ))

  it("can add a column at the right of the table", () =>
    test(
      doc(table(tr(c11, c11, cCursor), tr(c11, c11, c11), tr(c11, c11, c11))),
      addColumnAfter,
      doc(table(tr(c11, c11, c11, cEmpty), tr(c11, c11, c11, cEmpty), tr(c11, c11, c11, cEmpty)))
    ))

  it("can add a second cell", () => test(doc(table(tr(cCursor))), addColumnAfter, doc(table(tr(c11, cEmpty)))))

  it("can grow a colspan cell", () =>
    test(doc(table(tr(cCursor, c11), tr(c(2, 1)))), addColumnAfter, doc(table(tr(c11, cEmpty, c11), tr(c(3, 1))))))

  it("places new cells in the right spot when there's row spans", () =>
    test(
      doc(table(tr(c11, c(1, 2), c(1, 2)), tr(c11), tr(c11, cCursor, c11))),
      addColumnAfter,
      doc(table(tr(c11, c(1, 2), cEmpty, c(1, 2)), tr(c11, cEmpty), tr(c11, c11, cEmpty, c11)))
    ))

  it("can place new cells into an empty row", () =>
    test(
      doc(table(tr(c(1, 2), c(1, 2)), tr(), tr(cCursor, c11))),
      addColumnAfter,
      doc(table(tr(c(1, 2), cEmpty, c(1, 2)), tr(cEmpty), tr(c11, cEmpty, c11)))
    ))

  it("will skip ahead when growing a rowspan cell", () =>
    test(
      doc(table(tr(c(2, 2), c11), tr(c11), tr(cCursor, c11, c11))),
      addColumnAfter,
      doc(table(tr(c(3, 2), c11), tr(c11), tr(c11, cEmpty, c11, c11)))
    ))

  it("will use the right side of a single cell selection", () =>
    test(
      doc(table(tr(cAnchor, c11), tr(c11, c11))),
      addColumnAfter,
      doc(table(tr(c11, cEmpty, c11), tr(c11, cEmpty, c11)))
    ))

  it("will use the right side of a bigger cell selection", () =>
    test(
      doc(table(tr(cHead, c11, c11), tr(c11, cAnchor, c11))),
      addColumnAfter,
      doc(table(tr(c11, c11, cEmpty, c11), tr(c11, c11, cEmpty, c11)))
    ))

  it("properly handles a cell node selection", () =>
    test(
      doc(table(tr("<node>", c11, c11), tr(c11, c11))),
      addColumnAfter,
      doc(table(tr(c11, cEmpty, c11), tr(c11, cEmpty, c11)))
    ))

  it("preserves header rows", () =>
    test(
      doc(table(tr(h11, h11), tr(c11, cCursor))),
      addColumnAfter,
      doc(table(tr(h11, h11, hEmpty), tr(c11, c11, cEmpty)))
    ))

  it("uses column after as reference when header column before", () =>
    test(
      doc(table(tr(h11, h11), tr(hCursor, c11))),
      addColumnAfter,
      doc(table(tr(h11, hEmpty, h11), tr(h11, cEmpty, c11)))
    ))

  it("creates regular cells when only next to a header column", () =>
    test(
      doc(table(tr(c11, h11), tr(c11, hCursor))),
      addColumnAfter,
      doc(table(tr(c11, h11, cEmpty), tr(c11, h11, cEmpty)))
    ))

  it("does nothing outside of a table", () => test(doc(p("foo<cursor>")), addColumnAfter))

  it("preserves column widths", () =>
    test(
      doc(table(tr(cAnchor, c11), tr(td({ colwidth: [100] }, p("x")), c11))),
      addColumnAfter,
      doc(table(tr(c11, cEmpty, c11), tr(td({ colwidth: [100] }, p("x")), cEmpty, c11)))
    ))
})

describe("addColumnBefore", () => {
  it("can add a plain column", () =>
    test(
      doc(table(tr(c11, c11, c11), tr(c11, cCursor, c11), tr(c11, c11, c11))),
      addColumnBefore,
      doc(table(tr(c11, cEmpty, c11, c11), tr(c11, cEmpty, c11, c11), tr(c11, cEmpty, c11, c11)))
    ))

  it("can add a column at the left of the table", () =>
    test(
      doc(table(tr(cCursor, c11), tr(c11, c11))),
      addColumnBefore,
      doc(table(tr(cEmpty, c11, c11), tr(cEmpty, c11, c11)))
    ))

  it("will use the left side of a single cell selection", () =>
    test(
      doc(table(tr(cAnchor, c11), tr(c11, c11))),
      addColumnBefore,
      doc(table(tr(cEmpty, c11, c11), tr(cEmpty, c11, c11)))
    ))

  it("will use the left side of a bigger cell selection", () =>
    test(
      doc(table(tr(c11, cHead, c11), tr(c11, c11, cAnchor))),
      addColumnBefore,
      doc(table(tr(c11, cEmpty, c11, c11), tr(c11, cEmpty, c11, c11)))
    ))

  it("preserves header rows", () =>
    test(
      doc(table(tr(h11, h11), tr(cCursor, c11))),
      addColumnBefore,
      doc(table(tr(hEmpty, h11, h11), tr(cEmpty, c11, c11)))
    ))
})

describe("deleteColumn", () => {
  it("can delete a plain column", () =>
    test(
      doc(table(tr(cEmpty, c11, c11), tr(c11, cCursor, c11), tr(c11, c11, cEmpty))),
      deleteColumn,
      doc(table(tr(cEmpty, c11), tr(c11, c11), tr(c11, cEmpty)))
    ))

  it("can delete the first column", () =>
    test(
      doc(table(tr(cCursor, cEmpty, c11), tr(c11, c11, c11))),
      deleteColumn,
      doc(table(tr(cEmpty, c11), tr(c11, c11)))
    ))

  it("can delete the last column", () =>
    test(
      doc(table(tr(c11, cEmpty, cCursor), tr(c11, c11, c11))),
      deleteColumn,
      doc(table(tr(c11, cEmpty), tr(c11, c11)))
    ))

  it("can reduce a cell's colspan", () =>
    test(doc(table(tr(cCursor, c11), tr(c(2, 1)))), deleteColumn, doc(table(tr(c11), tr(c11)))))

  it("will skip rows after a rowspan", () =>
    test(doc(table(tr(c11, cCursor), tr(c11, c(1, 2)), tr(c11))), deleteColumn, doc(table(tr(c11), tr(c11), tr(c11)))))

  it("will delete all columns under a colspan cell", () =>
    test(
      doc(table(tr(c11, td({ colspan: 2 }, p("<cursor>"))), tr(cEmpty, c11, c11))),
      deleteColumn,
      doc(table(tr(c11), tr(cEmpty)))
    ))

  it("deletes a cell-selected column", () =>
    test(doc(table(tr(cEmpty, cAnchor), tr(c11, cHead))), deleteColumn, doc(table(tr(cEmpty), tr(c11)))))

  it("deletes multiple cell-selected columns", () =>
    test(
      doc(table(tr(c(1, 2), cAnchor, c11), tr(c11, cEmpty), tr(cHead, c11, c11))),
      deleteColumn,
      doc(table(tr(c11), tr(cEmpty), tr(c11)))
    ))

  it("leaves column widths intact", () =>
    test(
      doc(table(tr(c11, cAnchor, c11), tr(td({ colspan: 3, colwidth: [100, 200, 300] }, p("y"))))),
      deleteColumn,
      doc(table(tr(c11, c11), tr(td({ colspan: 2, colwidth: [100, 300] }, p("y")))))
    ))

  it("resets column width when all zeroes", () =>
    test(
      doc(table(tr(c11, cAnchor, c11), tr(td({ colspan: 3, colwidth: [0, 200, 0] }, p("y"))))),
      deleteColumn,
      doc(table(tr(c11, c11), tr(td({ colspan: 2 }, p("y")))))
    ))
})

describe("addRowAfter", () => {
  it("can add a simple row", () =>
    test(
      doc(table(tr(cEmpty, cEmpty, c11), tr(c11, cCursor, c11), tr(c11, cEmpty, c11))),
      addRowAfter,
      doc(table(tr(cEmpty, cEmpty, c11), tr(c11, c11, c11), tr(cEmpty, cEmpty, cEmpty), tr(c11, cEmpty, c11)))
    ))

  it("can add a row at the end", () =>
    test(doc(table(tr(c11), tr(cCursor))), addRowAfter, doc(table(tr(c11), tr(c11), tr(cEmpty)))))

  it("increases rowspan when needed", () =>
    test(doc(table(tr(cCursor, c(1, 2)), tr(c11))), addRowAfter, doc(table(tr(c11, c(1, 3)), tr(cEmpty), tr(c11)))))

  it("skips columns for colspan cells", () =>
    test(doc(table(tr(cCursor, c(2, 2)), tr(c11))), addRowAfter, doc(table(tr(c11, c(2, 3)), tr(cEmpty), tr(c11)))))

  it("picks the row after a cell selection", () =>
    test(
      doc(table(tr(cHead, c11, c11), tr(c11, cAnchor, c11), tr(c(3, 1)))),
      addRowAfter,
      doc(table(tr(c11, c11, c11), tr(c11, c11, c11), tr(cEmpty, cEmpty, cEmpty), tr(c(3, 1))))
    ))

  it("preserves header columns", () =>
    test(
      doc(table(tr(c11, hCursor), tr(c11, h11))),
      addRowAfter,
      doc(table(tr(c11, h11), tr(cEmpty, hEmpty), tr(c11, h11)))
    ))

  it("uses next row as reference when row before is a header", () =>
    test(
      doc(table(tr(h11, hCursor), tr(c11, h11))),
      addRowAfter,
      doc(table(tr(h11, h11), tr(cEmpty, hEmpty), tr(c11, h11)))
    ))

  it("creates regular cells when no reference row is available", () =>
    test(doc(table(tr(h11, hCursor))), addRowAfter, doc(table(tr(h11, h11), tr(cEmpty, cEmpty)))))
})

describe("addRowBefore", () => {
  it("can add a simple row", () =>
    test(
      doc(table(tr(cCursor, cEmpty, cEmpty))),
      addRowBefore,
      doc(table(tr(cEmpty, cEmpty, cEmpty), tr(c11, cEmpty, cEmpty)))
    ))

  it("can add a row in the middle", () =>
    test(doc(table(tr(c11), tr(cCursor))), addRowBefore, doc(table(tr(c11), tr(cEmpty), tr(c11)))))

  it("increases rowspan when needed", () =>
    test(doc(table(tr(c11, c(1, 2)), tr(cCursor))), addRowBefore, doc(table(tr(c11, c(1, 3)), tr(cEmpty), tr(c11)))))

  it("skips columns for colspan cells", () =>
    test(doc(table(tr(c(2, 2), c11), tr(cCursor))), addRowBefore, doc(table(tr(c(2, 3), c11), tr(cEmpty), tr(c11)))))

  it("uses the first row in a cell selection", () =>
    test(
      doc(table(tr(c11, c11, c11), tr(cAnchor, c11, c11), tr(c11, cHead, c11))),
      addRowBefore,
      doc(table(tr(c11, c11, c11), tr(cEmpty, cEmpty, cEmpty), tr(c11, c11, c11), tr(c11, c11, c11)))
    ))
})

describe("deleteRow", () => {
  it("can delete a simple row", () =>
    test(
      doc(table(tr(cEmpty, c11), tr(cCursor, c11), tr(c11, cEmpty))),
      deleteRow,
      doc(table(tr(cEmpty, c11), tr(c11, cEmpty)))
    ))

  it("can delete the first row", () =>
    test(doc(table(tr(c11, cCursor), tr(cEmpty, c11))), deleteRow, doc(table(tr(cEmpty, c11)))))

  it("can delete the last row", () =>
    test(doc(table(tr(cEmpty, c11), tr(c11, cCursor))), deleteRow, doc(table(tr(cEmpty, c11)))))

  it("can shrink rowspan cells", () =>
    test(
      doc(table(tr(c(1, 2), c11, c(1, 3)), tr(cCursor), tr(c11, c11))),
      deleteRow,
      doc(table(tr(c11, c11, c(1, 2)), tr(c11, c11)))
    ))

  it("can move cells that start in the deleted row", () =>
    test(doc(table(tr(c(1, 2), cCursor), tr(cEmpty))), deleteRow, doc(table(tr(c11, cEmpty)))))

  it("can delete a cell selection", () =>
    test(doc(table(tr(cAnchor, c11), tr(c11, cEmpty))), deleteRow, doc(table(tr(c11, cEmpty)))))

  it("will delete all rows in the cell selection", () =>
    test(
      doc(table(tr(c11, cEmpty), tr(cAnchor, c11), tr(c11, cHead), tr(cEmpty, c11))),
      deleteRow,
      doc(table(tr(c11, cEmpty), tr(cEmpty, c11)))
    ))
})

describe("mergeCells", () => {
  it("doesn't do anything when only one cell is selected", () => test(doc(table(tr(cAnchor, c11))), mergeCells))

  it("doesn't do anything when the selection cuts across spanning cells", () =>
    test(doc(table(tr(cAnchor, c(2, 1)), tr(c11, cHead, c11))), mergeCells))

  it("can merge two cells in a column", () =>
    test(doc(table(tr(cAnchor, cHead, c11))), mergeCells, doc(table(tr(td({ colspan: 2 }, p("x"), p("x")), c11)))))

  it("can merge two cells in a row", () =>
    test(
      doc(table(tr(cAnchor, c11), tr(cHead, c11))),
      mergeCells,
      doc(table(tr(td({ rowspan: 2 }, p("x"), p("x")), c11), tr(c11)))
    ))

  it("can merge a rectangular selection, skipping empty cells", () =>
    test(
      doc(table(tr(cAnchor, cEmpty, c11), tr(c11, cHead, c11))),
      mergeCells,
      doc(table(tr(td({ colspan: 2, rowspan: 2 }, p("x"), p("x"), p("x")), c11), tr(c11)))
    ))

  it("keeps the column width of the first col", () =>
    test(
      doc(table(tr(td({ colwidth: [100] }, p("x<anchor>")), c11), tr(c11, cHead))),
      mergeCells,
      doc(table(tr(td({ colspan: 2, rowspan: 2, colwidth: [100, 0] }, p("x"), p("x"), p("x"), p("x"))), tr()))
    ))
})

describe("splitCell", () => {
  it("does nothing when the cursor is in a 1x1 cell", () => test(doc(table(tr(cCursor, c11))), splitCell))

  it("can split when a col-spanning cell is selected", () =>
    test(
      doc(table(tr(td({ colspan: 2 }, p("foo<cursor>")), c11))),
      splitCell,
      doc(table(tr(td(p("foo")), cEmpty, c11)))
    ))

  it("can split when a row-spanning cell is selected", () =>
    test(
      doc(table(tr(td({ rowspan: 2 }, p("foo<cursor>")), c11), tr(c11))),
      splitCell,
      doc(table(tr(td(p("foo")), c11), tr(cEmpty, c11)))
    ))

  it("does nothing for a multi-cell selection", () => test(doc(table(tr(cAnchor, cHead, c11))), splitCell))

  it("splits when a cell selection holds a single cell", () =>
    test(
      doc(table(tr(td({ colspan: 2 }, p("foo<anchor>")), c11))),
      splitCell,
      doc(table(tr(td(p("foo")), cEmpty, c11)))
    ))

  it("splits a rectangular cell", () =>
    test(
      doc(table(tr(td({ colspan: 2, rowspan: 2 }, p("foo<cursor>")), c11), tr(c11))),
      splitCell,
      doc(table(tr(td(p("foo")), cEmpty, c11), tr(cEmpty, cEmpty, c11)))
    ))

  it("respects headers", () =>
    test(
      doc(table(tr(th({ colspan: 2 }, p("foo<cursor>")), c11))),
      splitCell,
      doc(table(tr(th(p("foo")), hEmpty, c11)))
    ))

  it("keeps column widths", () =>
    test(
      doc(table(tr(td({ colspan: 3, colwidth: [100, 0, 200] }, p("a<cursor>"))))),
      splitCell,
      doc(table(tr(td({ colwidth: [100] }, p("a")), cEmpty, td({ colwidth: [200] }, p()))))
    ))
})

describe("setCellAttr", () => {
  const cAttr = td({ test: "value" }, p("x"))

  it("can set an attribute on a parent cell", () =>
    test(doc(table(tr(cCursor, c11))), setCellAttr("test", "value"), doc(table(tr(cAttr, c11)))))

  it("does nothing when the attribute is already there", () =>
    test(doc(table(tr(td({ test: "value" }, p("x<cursor>")), c11))), setCellAttr("test", "value")))

  it("will set attributes on the cells that start in a cell selection", () =>
    test(
      doc(table(tr(c11, cAnchor, c11), tr(c(2, 1), cHead), tr(c11, c11, c11))),
      setCellAttr("test", "value"),
      doc(table(tr(c11, cAttr, cAttr), tr(c(2, 1), cAttr), tr(c11, c11, c11)))
    ))
})

describe("toggleHeader", () => {
  it("turns a non-header row into a header row", () =>
    test(doc(table(tr(cCursor, c11), tr(c11, c11))), toggleHeader("row"), doc(table(tr(h11, h11), tr(c11, c11)))))

  it("turns a header row back into regular cells", () =>
    test(doc(table(tr(hCursor, h11), tr(c11, c11))), toggleHeader("row"), doc(table(tr(c11, c11), tr(c11, c11)))))

  it("toggles a header column", () =>
    test(doc(table(tr(cCursor, c11), tr(c11, c11))), toggleHeaderColumn, doc(table(tr(h11, c11), tr(h11, c11)))))

  it("toggles the first row, wherever the selection is", () =>
    test(doc(table(tr(c11, c11), tr(cCursor, c11))), toggleHeader("row"), doc(table(tr(h11, h11), tr(c11, c11)))))

  it("toggles the selected row with toggleHeaderRow", () =>
    test(doc(table(tr(c11, c11), tr(cCursor, c11))), toggleHeaderRow, doc(table(tr(c11, c11), tr(h11, h11)))))

  it("toggles a single cell", () => {
    test(doc(table(tr(cCursor, c11))), toggleHeaderCell, doc(table(tr(h11, c11))))
    test(doc(table(tr(hCursor, c11))), toggleHeaderCell, doc(table(tr(c11, c11))))
  })

  it("does nothing outside of a table", () => test(doc(p("foo<cursor>")), toggleHeader("row")))
})

describe("deleteTable", () => {
  it("deletes the table around the selection", () =>
    test(doc(p("a"), table(tr(cCursor, c11)), p("b")), deleteTable, doc(p("a"), p("b"))))

  it("does nothing outside of a table", () => test(doc(p("foo<cursor>")), deleteTable))
})

describe("deleteCellSelection", () => {
  it("clears the selected cells", () =>
    test(doc(table(tr(cAnchor, cHead, c11))), deleteCellSelection, doc(table(tr(cEmpty, cEmpty, c11)))))

  it("does nothing without a cell selection", () => test(doc(table(tr(cCursor, c11))), deleteCellSelection))
})

describe("goToNextCell", () => {
  it("moves to the next and previous cell", () => {
    const start = mkState(doc(table(tr(cCursor, td(p("y"))), tr(td(p("z")), c11))))
    const [moved, next] = run(start, goToNextCell(1))
    ist(moved, true)
    ist(selectionIn(next), "y")
    const [, down] = run(next, goToNextCell(1))
    ist(selectionIn(down), "z")
    const [, back] = run(down, goToNextCell(-1))
    ist(selectionIn(back), "y")
  })

  it("does nothing past the last cell", () => test(doc(table(tr(c11, cCursor))), goToNextCell(1)))
})

describe("moveTableRow / moveTableColumn", () => {
  it("moves a row", () =>
    test(
      doc(table(tr(td(p("a<cursor>")), cell("b")), tr(cell("c"), cell("d")), tr(cell("e"), cell("f")))),
      moveTableRow({ from: 0, to: 2 }),
      doc(table(tr(cell("c"), cell("d")), tr(cell("e"), cell("f")), tr(cell("a"), cell("b"))))
    ))

  it("moves a column", () =>
    test(
      doc(table(tr(td(p("a<cursor>")), cell("b"), cell("c")), tr(cell("d"), cell("e"), cell("f")))),
      moveTableColumn({ from: 2, to: 0 }),
      doc(table(tr(cell("c"), cell("a"), cell("b")), tr(cell("f"), cell("d"), cell("e"))))
    ))

  it("selects the moved row", () => {
    const [, state] = run(mkState(doc(table(tr(td(p("a<cursor>"))), tr(cell("b"))))), moveTableRow({ from: 0, to: 1 }))
    ist(state.selection instanceof CellSelection, true)
    ist(
      Option.isSome(
        Option.liftPredicate(state.selection, (sel) => sel instanceof CellSelection && sel.isRowSelection())
      ),
      true
    )
  })
})
