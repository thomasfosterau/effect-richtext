// Tables find their node types by role, so a schema with its own names
// (here ProseKit's) works with /Tables' commands as long as its types
// play the table roles.
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { type Attrs, Content, DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { addColumnAfter, TableMap, tableNodeTypes } from "@thomasfosterau/effect-richtext/Tables"
import { builders } from "@thomasfosterau/effect-richtext/TestBuilder"
import { getSome } from "../utils/option.ts"
import { run, mkState } from "./build.ts"

const cellAttrs = {
  colspan: { schema: Schema.Finite, default: 1 },
  rowspan: { schema: Schema.Finite, default: 1 },
  colwidth: { schema: Schema.NullOr(Schema.Array(Schema.Finite)), default: null }
}

const readCell = (attrs: Attrs) => ({
  colspan: attrs.colspan,
  rowspan: attrs.rowspan,
  colwidth: Option.fromNullOr(attrs.colwidth)
})

const schema = DocSchema.makeUnsafe({
  nodes: {
    ...nodes,
    table: {
      group: "block",
      content: Content.oneOrMore("tableRow"),
      isolating: true,
      roles: [Role.play(Role.table)]
    },
    tableRow: {
      content: Content.zeroOrMore(Content.choice("tableCell", "tableHeaderCell")),
      roles: [Role.play(Role.tableRow)]
    },
    tableCell: {
      content: Content.oneOrMore("block"),
      attrs: cellAttrs,
      isolating: true,
      roles: [Role.play(Role.tableCell, { get: readCell })]
    },
    tableHeaderCell: {
      content: Content.oneOrMore("block"),
      attrs: cellAttrs,
      isolating: true,
      roles: [Role.play(Role.tableHeader, { get: readCell })]
    }
  },
  marks
})

const { doc, p: nodeBuilder, table, tableCell: td, tableRow: tr } = builders(schema, { p: { nodeType: "paragraph" } })

describe("tables by role", () => {
  it("finds a schema's table node types by role", () => {
    const types = tableNodeTypes(schema)
    assert.deepStrictEqual(
      [types.table.name, types.row.name, types.cell.name, types.header_cell.name],
      ["table", "tableRow", "tableCell", "tableHeaderCell"]
    )
  })

  it("maps and edits tables whose types only declare roles", () => {
    const start = doc(table(tr(td(nodeBuilder("a<cursor>")), td(nodeBuilder("b")))))
    assert.strictEqual(TableMap.get(start.childUnsafe(0)).width, 2)
    const [applied, after] = run(mkState(start), addColumnAfter)
    assert.isTrue(applied)
    assert.strictEqual(TableMap.get(after.doc.childUnsafe(0)).width, 3)
    assert.strictEqual(getSome(after.doc.childUnsafe(0).firstChild).childCount, 3)
  })

  it("reads a tableRole spec as playing the table roles", () => {
    const types = tableNodeTypes(
      DocSchema.makeUnsafe({
        nodes: {
          doc: { content: Content.oneOrMore("table") },
          table: { content: Content.oneOrMore("row"), tableRole: "table" },
          row: { content: Content.oneOrMore("cell"), tableRole: "row" },
          cell: { content: Content.zeroOrMore("text"), attrs: cellAttrs, tableRole: "cell" },
          text: {}
        }
      })
    )
    assert.strictEqual(types.row.name, "row")
    assert.deepStrictEqual(getSome(Role.get(types.cell.createUnsafe({ colspan: 2 }), Role.tableCell)), {
      colspan: 2,
      rowspan: 1,
      colwidth: Option.none()
    })
  })
})
