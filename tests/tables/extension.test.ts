// defineTable with `/Extensions`' editors.
import { describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Record from "effect/Record"
import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
import { CellSelection, defineTable } from "@thomasfosterau/effect-richtext/Tables"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import ist from "../utils/ist.ts"

// The cell at `row`, `col` of the document's first table.
const cellOf = (doc: Node<any>, row: number, col: number): Node<any> =>
  doc.childUnsafe(0).childUnsafe(row).childUnsafe(col)

const jsonCell = (text: string) => ({
  type: "table_cell",
  attrs: { colspan: 1, rowspan: 1, colwidth: [80] },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }]
})

const make = () => createEditorUnsafe(union(defineBasicExtension(), defineTable()), { doc: "<p>x</p>" })

describe("defineTable", () => {
  it("adds the table nodes to the schema", () => {
    const editor = make()
    ist(
      Record.keys(editor.schema.nodes)
        .filter((name) => name.startsWith("table"))
        .join(),
      "table,table_row,table_cell,table_header"
    )
    ist(editor.schema.nodes.table.spec.group, "block")
  })

  it.effect("inserts and edits a table with its commands", () =>
    Effect.gen(function* () {
      const editor = make()
      ist(yield* editor.commands.insertTable({ rows: 2, cols: 2, header: true }))
      ist(
        editor.state.doc.toString(),
        'doc(table(table_row(table_header(paragraph), table_header(paragraph)), table_row(table_cell(paragraph), table_cell(paragraph))), paragraph("x"))'
      )
      ist(yield* editor.commands.addColumnAfter())
      ist(editor.state.doc.childUnsafe(0).childUnsafe(1).childCount, 3)
      ist(yield* editor.commands.deleteRow())
      ist(editor.state.doc.childUnsafe(0).childCount, 1)
      ist(yield* editor.commands.deleteTable())
      ist(editor.state.doc.toString(), 'doc(paragraph("x"))')
    })
  )

  it.effect("rejects an empty table", () =>
    Effect.gen(function* () {
      ist(yield* make().commands.insertTable({ rows: 0, cols: 2 }), false)
    })
  )

  it.effect("loads tables stored as prosemirror-tables JSON", () =>
    Effect.gen(function* () {
      const json = {
        type: "doc",
        content: [{ type: "table", content: [{ type: "table_row", content: [jsonCell("a"), jsonCell("b")] }] }]
      }
      const editor = createEditorUnsafe(union(defineBasicExtension(), defineTable()), { doc: json })
      ist(cellOf(editor.state.doc, 0, 1).attrs.colwidth[0], 80)
      ist(yield* editor.commands.mergeCells(), false)
      yield* editor.dispatch(editor.state.tr.setSelectionUnsafe(CellSelection.createUnsafe(editor.state.doc, 2, 7)))
      ist(yield* editor.commands.mergeCells())
      ist(cellOf(editor.state.doc, 0, 0).attrs.colspan, 2)
    })
  )
})
