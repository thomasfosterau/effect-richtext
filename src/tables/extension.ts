// Tables as an extension for `/Extensions`' editors.
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { defineCommands, defineKeymap, defineNodeSpec, definePlugin, union } from "../Extensions.ts"
import { Content, type ContentInput } from "../Model.ts"
import { type Command, Selection } from "../State.ts"
import { columnResizing, type ColumnResizingOptions } from "./columnresizing.ts"
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteCellSelection,
  deleteColumn,
  deleteRow,
  deleteTable,
  goToNextCell,
  mergeCells,
  setCellAttr,
  splitCell,
  toggleHeaderCell,
  toggleHeaderColumn,
  toggleHeaderRow
} from "./commands.ts"
import { tableEditing } from "./editing.ts"
import { type CellAttributeSpec, tableNodes, tableNodeTypes } from "./schema.ts"

/**
 * Options for `defineTable`.
 *
 * @since 0.5.0
 * @category models
 */
export interface DefineTableOptions<Refs extends string = "block"> {
  /** The content expression for cells. Defaults to `block+`. */
  readonly cellContent?: ContentInput<Refs>
  /** Extra attributes for cells (see `tableNodes`). */
  readonly cellAttributes?: { readonly [name: string]: CellAttributeSpec }
  /** Column resizing options, or `false` for tables without it. Defaults to `{}`. */
  readonly columnResizing?: ColumnResizingOptions | false
  /** See `tableEditing`. */
  readonly allowTableNodeSelection?: boolean
}

/**
 * The size of a table for `insertTable`.
 *
 * @since 0.5.0
 * @category models
 */
export interface InsertTableOptions {
  readonly rows: number
  readonly cols: number
  /** Whether the first row holds header cells. Defaults to false. */
  readonly header?: boolean
}

/**
 * A command that replaces the selection with an empty table.
 *
 * @since 0.5.0
 * @category commands
 */
export const insertTable =
  ({ rows, cols, header = false }: InsertTableOptions): Command =>
  (state, dispatch) =>
    Effect.suspend(() => {
      const types = tableNodeTypes(state.schema)
      const row = (cell: typeof types.cell) =>
        Option.map(Option.all(globalThis.Array.from({ length: cols }, () => cell.createAndFillOption())), (cells) =>
          types.row.createUnsafe(undefined, cells)
        )
      const table = Option.map(
        Option.all(
          globalThis.Array.from({ length: rows }, (_, index) =>
            row(header && index === 0 ? types.header_cell : types.cell)
          )
        ),
        (content) => types.table.createUnsafe(undefined, content)
      )
      if (Option.isNone(table) || rows < 1 || cols < 1) return Effect.succeed(false)
      if (!dispatch) return Effect.succeed(true)
      const tr = state.tr.replaceSelectionWith(table.value)
      // Put the cursor in the new table's first cell.
      let tablePos = -1
      Option.map(Array.last(tr.mapping.maps), (map) =>
        map.forEach((_from, _to, newFrom, newTo) =>
          tr.doc.nodesBetween(newFrom, newTo, (node, pos) => {
            if (node === table.value) tablePos = pos
            return tablePos < 0
          })
        )
      )
      if (tablePos >= 0) tr.setSelectionUnsafe(Selection.near(tr.doc.resolveUnsafe(tablePos + 1)))
      return Effect.as(dispatch(tr.scrollIntoView()), true)
    })

/**
 * Tables for an editor: the `table` (in the `block` group), `table_row`,
 * `table_cell` and `table_header` nodes (see `tableNodes`), cell
 * selection and table editing (`tableEditing`), column resizing,
 * **Tab** / **Shift-Tab** to move between cells, and the table
 * commands, including `insertTable`, which puts the cursor in the
 * new table's first cell.
 *
 * @example
 * ```ts
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 * import { defineTable } from "@thomasfosterau/effect-richtext/Tables"
 * import { Effect } from "effect"
 *
 * const editor = createEditorUnsafe(union(defineBasicExtension(), defineTable()))
 * Effect.runSync(editor.commands.insertTable({ rows: 2, cols: 3, header: true }))
 * console.log(editor.state.doc.childUnsafe(0).type.name) // "table"
 * ```
 *
 * @since 0.5.0
 * @category extensions
 */
export const defineTable = <const Refs extends string = "block">(options: DefineTableOptions<Refs> = {}) => {
  const nodes = tableNodes({
    tableGroup: "block",
    // SAFETY: the default `block+` refers to the `block` group, as `Refs` defaults to.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    cellContent: options.cellContent ?? (Content.oneOrMore("block") as ContentInput<Refs>),
    ...(options.cellAttributes && { cellAttributes: options.cellAttributes })
  })
  const editing = tableEditing({ allowTableNodeSelection: options.allowTableNodeSelection ?? false })
  return union(
    defineNodeSpec("table", nodes.table),
    defineNodeSpec("table_row", nodes.table_row),
    defineNodeSpec("table_cell", nodes.table_cell),
    defineNodeSpec("table_header", nodes.table_header),
    definePlugin(options.columnResizing === false ? [editing] : [columnResizing(options.columnResizing), editing]),
    defineKeymap({ Tab: goToNextCell(1), "Shift-Tab": goToNextCell(-1) }),
    defineCommands({
      insertTable: (size: InsertTableOptions) => insertTable(size),
      addColumnBefore: () => addColumnBefore,
      addColumnAfter: () => addColumnAfter,
      deleteColumn: () => deleteColumn,
      addRowBefore: () => addRowBefore,
      addRowAfter: () => addRowAfter,
      deleteRow: () => deleteRow,
      mergeCells: () => mergeCells,
      splitCell: () => splitCell,
      setCellAttr: (name: string, value: unknown) => setCellAttr(name, value),
      toggleHeaderRow: () => toggleHeaderRow,
      toggleHeaderColumn: () => toggleHeaderColumn,
      toggleHeaderCell: () => toggleHeaderCell,
      deleteTable: () => deleteTable,
      deleteCellSelection: () => deleteCellSelection
    })
  )
}
