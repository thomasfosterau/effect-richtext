// Table maps, cell selections, fixing tables, pasting and the cell specs.
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { DOMParser, DOMSerializer } from "@thomasfosterau/effect-richtext/Model"
import { Selection, TextSelection } from "@thomasfosterau/effect-richtext/State"
import {
  CellSelection,
  clipCells,
  fixTables,
  pastedCells,
  TableMap,
  tableNodeTypes
} from "@thomasfosterau/effect-richtext/Tables"
import { eq, tagsOf } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf } from "../utils/present.ts"
import { c, c11, cAnchor, cEmpty, cHead, doc, mkState, p, schema, table, td, th, tr } from "./build.ts"

const fix = (taggedNode: ReturnType<typeof doc>) => fixTables(mkState(taggedNode)).pipe(Option.map((tr) => tr.doc))

const cellSel = (taggedNode: ReturnType<typeof doc>) => instanceOf(CellSelection, mkState(taggedNode).selection)

describe("TableMap", () => {
  it("maps a simple table", () => {
    const map = TableMap.get(table(tr(c11, c11), tr(c11, c11)))
    ist(map.width, 2)
    ist(map.height, 2)
    ist(map.map.join(), "1,6,13,18")
    ist(map.problems.length, 0)
  })

  it("maps spanning cells to each slot they cover", () => {
    const map = TableMap.get(table(tr(c(2, 1)), tr(c11, c11)))
    ist(map.map.join(), "1,1,8,13")
    assert.deepStrictEqual(map.findCell(1), { left: 0, top: 0, right: 2, bottom: 1 })
    assert.deepStrictEqual(map.findCell(13), { left: 1, top: 1, right: 2, bottom: 2 })
  })

  it("finds the cells in a rectangle, leaving out those that start outside it", () => {
    const map = TableMap.get(table(tr(c(2, 1), c11), tr(c11, c11, c11)))
    ist(map.cellsInRect({ left: 1, top: 0, right: 3, bottom: 2 }).join(), "6,18,23")
  })

  it("moves between cells", () => {
    const map = TableMap.get(table(tr(c11, c11), tr(c11, c11)))
    ist(getSome(map.nextCell(1, "horiz", 1)), 6)
    ist(getSome(map.nextCell(1, "vert", 1)), 13)
    ist(Option.isNone(map.nextCell(1, "horiz", -1)), true)
  })

  it("reports missing cells and overlong rowspans", () => {
    assert.deepStrictEqual(TableMap.get(table(tr(c11), tr(c11, c11))).problems, [{ type: "missing", row: 0, n: 1 }])
    ist(TableMap.get(table(tr(c(1, 3), c11), tr(c11))).problems[0].type, "overlong_rowspan")
  })

  it("caches maps per table node", () => {
    const taggedNode = table(tr(c11))
    ist(TableMap.get(taggedNode), TableMap.get(taggedNode))
  })
})

describe("fixTables", () => {
  it("adds missing cells at the end of a row", () =>
    ist(
      getSome(fix(doc(table(tr(c11, c11), tr(c11), tr(c11, c11))))),
      doc(table(tr(c11, c11), tr(c11, cEmpty), tr(c11, c11))),
      eq
    ))

  it("adds missing cells at the start of a short first row, as if a bite was taken out", () =>
    ist(getSome(fix(doc(table(tr(c11), tr(c11, c11))))), doc(table(tr(cEmpty, c11), tr(c11, c11))), eq))

  it("shortens overlong rowspans", () =>
    ist(getSome(fix(doc(table(tr(c(1, 3), c11), tr(c11))))), doc(table(tr(c(1, 2), c11), tr(c11))), eq))

  it("leaves well-formed tables alone", () => ist(Option.isNone(fix(doc(table(tr(c11, c11), tr(c(2, 1)))))), true))
})

describe("CellSelection", () => {
  it("selects the cells in a rectangle", () => {
    const sel = cellSel(doc(table(tr(cAnchor, c11, c11), tr(c11, cHead, c11))))
    ist(sel.ranges.length, 4)
    let cells = 0
    sel.forEachCell(() => cells++)
    ist(cells, 4)
    ist(sel.isRowSelection(), false)
    ist(sel.isColSelection(), true)
  })

  it("builds row and column selections", () => {
    const taggedNode = doc(table(tr(c11, c11), tr(c11, c11)))
    const $cell = taggedNode.resolveUnsafe(2)
    const row = CellSelection.rowSelection($cell)
    ist(row.isRowSelection(), true)
    ist(row.ranges.length, 2)
    const col = CellSelection.colSelection($cell)
    ist(col.isColSelection(), true)
    ist(col.$headCell.pos, 14)
  })

  it("copies its cells as table rows", () => {
    const sel = cellSel(doc(table(tr(c11, cAnchor), tr(c11, cHead))))
    const slice = sel.content()
    ist(slice.openStart, 1)
    ist(slice.content.childCount, 2)
    ist(getSome(slice.content.firstChild).childCount, 1)
  })

  it("round-trips through JSON", () => {
    const taggedNode = doc(table(tr(cAnchor, c11), tr(c11, cHead)))
    const sel = mkState(taggedNode).selection
    const json = sel.toJSON()
    ist(json.type, "cell")
    const restored = Selection.fromJSONUnsafe(taggedNode, json)
    ist(restored instanceof CellSelection, true)
    ist(restored.eq(sel), true)
  })

  it("maps through changes outside the table", () => {
    const taggedNode = doc(p("ab"), table(tr(cAnchor, cHead)))
    const state = mkState(taggedNode)
    const next = state.applyUnsafe(state.tr.insertTextUnsafe("xyz", 1))
    ist(next.selection instanceof CellSelection, true)
    ist(next.selection.from, state.selection.from + 3)
  })

  it("becomes a text selection when its table is deleted", () => {
    const taggedNode = doc(p("ab"), table(tr(cAnchor, cHead)), p("cd"))
    const state = mkState(taggedNode)
    const tablePos = 4
    const next = state.applyUnsafe(
      state.tr.deleteUnsafe(tablePos, tablePos + getSome(taggedNode.nodeAt(tablePos)).nodeSize)
    )
    ist(next.selection instanceof CellSelection, false)
    ist(next.selection instanceof TextSelection, true)
  })
})

describe("pastedCells / clipCells", () => {
  it("reads the cells of a slice of a table", () => {
    const taggedNode = doc(table(tr(td(p("<a>a")), td(p("b"))), tr(td(p("c")), td(p("d<b>")))))
    const tags = tagsOf(taggedNode)
    const area = getSome(pastedCells(taggedNode.sliceUnsafe(tags.a - 2, tags.b + 2)))
    ist(area.width, 2)
    ist(area.height, 2)
  })

  it("ignores slices that aren't table cells", () =>
    ist(Option.isNone(pastedCells(doc(p("abc")).sliceUnsafe(1, 3))), true))

  it("repeats cells to fill a larger area", () => {
    const area = clipCells({ width: 1, height: 1, rows: [tr(c11).content] }, 2, 3)
    ist(area.width, 2)
    ist(area.height, 3)
    ist(area.rows.map((row) => row.childCount).join(), "2,2,2")
  })

  it("clips spanning cells at the edge", () => {
    const area = clipCells({ width: 2, height: 1, rows: [tr(c(2, 1)).content] }, 1, 1)
    ist(area.rows[0].childCount, 1)
    ist(area.rows[0].childUnsafe(0).attrs.colspan, 1)
  })
})

describe("tableNodes", () => {
  it("names the node types by role", () => {
    const types = tableNodeTypes(schema)
    ist(types.table.name, "table")
    ist(types.row.name, "table_row")
    ist(types.cell.name, "table_cell")
    ist(types.header_cell.name, "table_header")
  })

  it("stores cells in prosemirror-tables' JSON", () => {
    const cell = td({ colspan: 2, colwidth: [100, 200] }, p("x"))
    assert.deepStrictEqual(cell.toJSON(), {
      type: "table_cell",
      attrs: { colspan: 2, rowspan: 1, colwidth: [100, 200], test: "default" },
      content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }]
    })
  })

  it("parses and serializes cell attributes", () => {
    const dom = document.createElement("div")
    dom.innerHTML = '<table><tr><td colspan="2" data-colwidth="100,200">x</td><th>y</th></tr></table>'
    const parsed = DOMParser.fromSchema(schema).parseUnsafe(dom)
    ist(parsed, doc(table(tr(td({ colspan: 2, colwidth: [100, 200] }, p("x")), th(p("y"))))), eq)
    const out = document.createElement("div")
    out.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(parsed.content))
    ist(
      out.innerHTML,
      '<table><tbody><tr><td colspan="2" data-colwidth="100,200"><p>x</p></td><th><p>y</p></th></tr></tbody></table>'
    )
  })
})
