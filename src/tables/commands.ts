// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Arr from "effect/Array"
import { type Attrs, Fragment, type Node, type NodeType, type ResolvedPos, Slice } from "../Model.ts"
import { type Command, type EditorState, TextSelection, type Transaction } from "../State.ts"
import type { EditorView } from "../View.ts"
import { CellSelection } from "./cellselection.ts"
import { moveColumn, moveRow } from "./move.ts"
import { roleOf, type TableRole, tableNodeTypes } from "./schema.ts"
import { cellAttrs, cellAt, type Rect, TableMap } from "./tablemap.ts"
import {
  addColSpan,
  cellAfter,
  cellAround,
  cellWrapping,
  columnIsHeader,
  fillCell,
  isInTable,
  moveCellForward,
  removeColSpan,
  selectionCell,
  tableAt
} from "./util.ts"

type SyncDispatch = (tr: Transaction<any>) => void

/**
 * A command from a synchronous body in ProseMirror's style, which
 * calls `dispatch` with its transactions.
 *
 * @internal
 */
export const syncCommand =
  (
    f: (state: EditorState<any, any, any>, dispatch?: SyncDispatch, view?: EditorView<any, any, any>) => boolean
  ): Command =>
  (state, dispatch, view) =>
    Effect.suspend(() => {
      const dispatched: Array<Transaction<any>> = []
      const result = f(state, dispatch && ((tr) => dispatched.push(tr)), view)
      return dispatch && Arr.isReadonlyArrayNonEmpty(dispatched)
        ? Effect.as(Effect.forEach(dispatched, dispatch, { discard: true, concurrency: 1 }), result)
        : Effect.succeed(result)
    })

/**
 * The selected rectangle of a table, with the table, its map and the
 * position at the start of its content.
 *
 * @since 0.5.0
 * @category models
 */
export interface TableRect extends Rect {
  readonly tableStart: number
  readonly map: TableMap
  readonly table: Node<any>
}

/**
 * The rectangle of the selected cells (or the selection's cell).
 * Throws when the selection is not in a table.
 *
 * @since 0.5.0
 * @category utils
 */
export const selectedRect = (state: EditorState<any, any, any>): TableRect => {
  const sel = state.selection
  const $pos = selectionCell(state)
  const table = $pos.node(-1)
  const tableStart = $pos.start(-1)
  const map = TableMap.get(table)
  const rect =
    sel instanceof CellSelection
      ? map.rectBetween(sel.$anchorCell.pos - tableStart, sel.$headCell.pos - tableStart)
      : map.findCell($pos.pos - tableStart)
  return { ...rect, tableStart, map, table }
}

/**
 * Add a column at index `col` of a table.
 *
 * @since 0.5.0
 * @category transforms
 */
export const addColumn = <T extends Transaction<any>>(tr: T, { map, tableStart, table }: TableRect, col: number): T => {
  let refColumn = Option.some(col > 0 ? -1 : 0)
  if (columnIsHeader(map, table, col + (col > 0 ? -1 : 0))) {
    refColumn = col === 0 || col === map.width ? Option.none() : Option.some(0)
  }
  for (let row = 0; row < map.height; row++) {
    const index = row * map.width + col
    // If this position falls inside a col-spanning cell
    if (col > 0 && col < map.width && map.map[index - 1] === map.map[index]) {
      const pos = map.map[index]
      const cell = cellAt(table, pos)
      tr.setNodeMarkupUnsafe(
        tr.mapping.map(tableStart + pos),
        undefined,
        addColSpan(cellAttrs(cell), col - map.colCount(pos))
      )
      // Skip ahead if rowspan > 1
      row += cell.attrs.rowspan - 1
    } else {
      const type = Option.match(refColumn, {
        onNone: () => tableNodeTypes(table.type.schema).cell,
        onSome: (ref) => cellAt(table, map.map[index + ref]).type
      })
      const pos = map.positionAt(row, col, table)
      tr.insertUnsafe(tr.mapping.map(tableStart + pos), fillCell(type))
    }
  }
  return tr
}

/**
 * Add a column before the selected column.
 *
 * @since 0.5.0
 * @category commands
 */
export const addColumnBefore: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    dispatch(addColumn(state.tr, rect, rect.left))
  }
  return true
})

/**
 * Add a column after the selected column.
 *
 * @since 0.5.0
 * @category commands
 */
export const addColumnAfter: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    dispatch(addColumn(state.tr, rect, rect.right))
  }
  return true
})

/**
 * Remove column `col` of a table.
 *
 * @since 0.5.0
 * @category transforms
 */
export const removeColumn = (tr: Transaction<any>, { map, table, tableStart }: TableRect, col: number): void => {
  const mapStart = tr.mapping.maps.length
  for (let row = 0; row < map.height;) {
    const index = row * map.width + col
    const pos = map.map[index]
    const cell = cellAt(table, pos)
    const attrs = cellAttrs(cell)
    // If this is part of a col-spanning cell
    if ((col > 0 && map.map[index - 1] === pos) || (col < map.width - 1 && map.map[index + 1] === pos)) {
      tr.setNodeMarkupUnsafe(
        tr.mapping.slice(mapStart).map(tableStart + pos),
        undefined,
        removeColSpan(attrs, col - map.colCount(pos))
      )
    } else {
      const start = tr.mapping.slice(mapStart).map(tableStart + pos)
      tr.deleteUnsafe(start, start + cell.nodeSize)
    }
    row += attrs.rowspan
  }
}

/**
 * Remove the selected columns. Fails when they are the whole table.
 *
 * @since 0.5.0
 * @category commands
 */
export const deleteColumn: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    const tr = state.tr
    if (rect.left === 0 && rect.right === rect.map.width) return false
    let table = rect.table
    for (let i = rect.right - 1; ; i--) {
      removeColumn(tr, { ...rect, table, map: TableMap.get(table) }, i)
      if (i === rect.left) break
      table = tableAt(tr.doc, rect.tableStart)
    }
    dispatch(tr)
  }
  return true
})

/**
 * Whether every cell in row `row` is a header cell.
 *
 * @since 0.5.0
 * @category utils
 */
export const rowIsHeader = (map: TableMap, table: Node<any>, row: number): boolean => {
  const headerCell = tableNodeTypes(table.type.schema).header_cell
  for (let col = 0; col < map.width; col++) {
    if (!Option.exists(table.nodeAt(map.map[col + row * map.width]), (cell) => cell.type === headerCell)) return false
  }
  return true
}

/**
 * Add a row at index `row` of a table.
 *
 * @since 0.5.0
 * @category transforms
 */
export const addRow = <T extends Transaction<any>>(tr: T, { map, tableStart, table }: TableRect, row: number): T => {
  let rowPos = tableStart
  for (let i = 0; i < row; i++) rowPos += table.childUnsafe(i).nodeSize
  const cells: Array<Node<any>> = []
  let refRow = Option.some(row > 0 ? -1 : 0)
  if (rowIsHeader(map, table, row + (row > 0 ? -1 : 0))) {
    refRow = row === 0 || row === map.height ? Option.none() : Option.some(0)
  }
  for (let col = 0, index = map.width * row; col < map.width; col++, index++) {
    // Covered by a rowspan cell
    if (row > 0 && row < map.height && map.map[index] === map.map[index - map.width]) {
      const pos = map.map[index]
      const attrs = cellAt(table, pos).attrs
      tr.setNodeMarkupUnsafe(tableStart + pos, undefined, { ...attrs, rowspan: attrs.rowspan + 1 })
      // Skip the rest of the cell's columns (prosemirror-tables 1.8.5 moves `col` but not `index`).
      col += attrs.colspan - 1
      index += attrs.colspan - 1
    } else {
      const type = Option.match(refRow, {
        onNone: () => Option.some(tableNodeTypes(table.type.schema).cell),
        onSome: (ref) => Option.map(table.nodeAt(map.map[index + ref * map.width]), (cell) => cell.type)
      })
      Option.map(
        Option.flatMap(type, (t) => t.createAndFillOption()),
        (node) => cells.push(node)
      )
    }
  }
  tr.insertUnsafe(rowPos, tableNodeTypes(table.type.schema).row.createUnsafe(undefined, cells))
  return tr
}

/**
 * Add a row before the selected row.
 *
 * @since 0.5.0
 * @category commands
 */
export const addRowBefore: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    dispatch(addRow(state.tr, rect, rect.top))
  }
  return true
})

/**
 * Add a row after the selected row.
 *
 * @since 0.5.0
 * @category commands
 */
export const addRowAfter: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    dispatch(addRow(state.tr, rect, rect.bottom))
  }
  return true
})

/**
 * Remove row `row` of a table.
 *
 * @since 0.5.0
 * @category transforms
 */
export const removeRow = (tr: Transaction<any>, { map, table, tableStart }: TableRect, row: number): void => {
  let rowPos = 0
  for (let i = 0; i < row; i++) rowPos += table.childUnsafe(i).nodeSize
  const nextRow = rowPos + table.childUnsafe(row).nodeSize
  const mapFrom = tr.mapping.maps.length
  tr.deleteUnsafe(rowPos + tableStart, nextRow + tableStart)
  const seen = new Set<number>()
  for (let col = 0, index = row * map.width; col < map.width; col++, index++) {
    const pos = map.map[index]
    // Skip cells that are checked already
    if (seen.has(pos)) continue
    seen.add(pos)
    if (row > 0 && pos === map.map[index - map.width]) {
      // If this cell starts in the row above, simply reduce its rowspan
      const attrs = cellAttrs(cellAt(table, pos))
      tr.setNodeMarkupUnsafe(tr.mapping.slice(mapFrom).map(pos + tableStart), undefined, {
        ...attrs,
        rowspan: attrs.rowspan - 1
      })
      col += attrs.colspan - 1
    } else if (row < map.height && pos === map.map[index + map.width]) {
      // Else, if it continues in the row below, it has to be moved down
      const cell = cellAt(table, pos)
      const attrs = cellAttrs(cell)
      const copy = cell.type.createUnsafe({ ...attrs, rowspan: attrs.rowspan - 1 }, cell.content)
      const newPos = map.positionAt(row + 1, col, table)
      tr.insertUnsafe(tr.mapping.slice(mapFrom).map(tableStart + newPos), copy)
      col += attrs.colspan - 1
    }
  }
}

/**
 * Remove the selected rows. Fails when they are the whole table.
 *
 * @since 0.5.0
 * @category commands
 */
export const deleteRow: Command = syncCommand((state, dispatch) => {
  if (!isInTable(state)) return false
  if (dispatch) {
    const rect = selectedRect(state)
    const tr = state.tr
    if (rect.top === 0 && rect.bottom === rect.map.height) return false
    let table = rect.table
    for (let i = rect.bottom - 1; ; i--) {
      removeRow(tr, { ...rect, table, map: TableMap.get(table) }, i)
      if (i === rect.top) break
      table = tableAt(tr.doc, rect.tableStart)
    }
    dispatch(tr)
  }
  return true
})

const isEmpty = (cell: Node<any>): boolean => {
  const c = cell.content
  return c.childCount === 1 && c.childUnsafe(0).isTextblock && c.childUnsafe(0).childCount === 0
}

function cellsOverlapRectangle({ width, height, map }: TableMap, rect: Rect): boolean {
  let indexTop = rect.top * width + rect.left
  let indexLeft = indexTop
  let indexBottom = (rect.bottom - 1) * width + rect.left
  let indexRight = indexTop + (rect.right - rect.left - 1)
  for (let i = rect.top; i < rect.bottom; i++) {
    if (
      (rect.left > 0 && map[indexLeft] === map[indexLeft - 1]) ||
      (rect.right < width && map[indexRight] === map[indexRight + 1])
    ) {
      return true
    }
    indexLeft += width
    indexRight += width
  }
  for (let i = rect.left; i < rect.right; i++) {
    if (
      (rect.top > 0 && map[indexTop] === map[indexTop - width]) ||
      (rect.bottom < height && map[indexBottom] === map[indexBottom + width])
    ) {
      return true
    }
    indexTop++
    indexBottom++
  }
  return false
}

/**
 * Merge the selected cells into one. Only available when their outline
 * is a rectangle.
 *
 * @since 0.5.0
 * @category commands
 */
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
export const mergeCells: Command = syncCommand((state, dispatch) => {
  const sel = state.selection
  if (!(sel instanceof CellSelection) || sel.$anchorCell.pos === sel.$headCell.pos) return false
  const rect = selectedRect(state)
  const { map } = rect
  if (cellsOverlapRectangle(map, rect)) return false
  if (dispatch) {
    const tr = state.tr
    const seen = new Set<number>()
    let content = Fragment.empty
    let merged = Option.none<readonly [number, Node<any>]>()
    for (let row = rect.top; row < rect.bottom; row++) {
      for (let col = rect.left; col < rect.right; col++) {
        const cellPos = map.map[row * map.width + col]
        const cell = rect.table.nodeAt(cellPos)
        if (seen.has(cellPos) || Option.isNone(cell)) continue
        seen.add(cellPos)
        if (Option.isNone(merged)) {
          merged = Option.some([cellPos, cell.value] as const)
        } else {
          if (!isEmpty(cell.value)) content = content.append(cell.value.content)
          const mapped = tr.mapping.map(cellPos + rect.tableStart)
          tr.deleteUnsafe(mapped, mapped + cell.value.nodeSize)
        }
      }
    }
    if (Option.isNone(merged)) return true
    const [mergedPos, mergedCell] = merged.value
    tr.setNodeMarkupUnsafe(mergedPos + rect.tableStart, undefined, {
      ...addColSpan(cellAttrs(mergedCell), mergedCell.attrs.colspan, rect.right - rect.left - mergedCell.attrs.colspan),
      rowspan: rect.bottom - rect.top
    })
    if (content.size > 0) {
      const end = mergedPos + 1 + mergedCell.content.size
      const start = isEmpty(mergedCell) ? mergedPos + 1 : end
      tr.replaceWithUnsafe(start + rect.tableStart, end + rect.tableStart, content)
    }
    tr.setSelectionUnsafe(new CellSelection(tr.doc.resolveUnsafe(mergedPos + rect.tableStart)))
    dispatch(tr)
  }
  return true
})

/**
 * The cell being split by `splitCellWithType`, and where a new cell goes.
 *
 * @since 0.5.0
 * @category models
 */
export interface GetCellTypeOptions {
  readonly node: Node<any>
  readonly row: number
  readonly col: number
}

/**
 * Split the selected cell, when it spans more than one row or column,
 * into cells of the types `getCellType` gives.
 *
 * @since 0.5.0
 * @category commands
 */
export const splitCellWithType = (getCellType: (options: GetCellTypeOptions) => NodeType<any, any>): Command =>
  // fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
  syncCommand((state, dispatch) => {
    const sel = state.selection
    let cell: Option.Option<readonly [Node<any>, number]>
    if (sel instanceof CellSelection) {
      if (sel.$anchorCell.pos !== sel.$headCell.pos) return false
      cell = Option.map(sel.$anchorCell.nodeAfter, (node) => [node, sel.$anchorCell.pos] as const)
    } else {
      cell = Option.flatMap(cellWrapping(sel.$from), (node) =>
        Option.map(cellAround(sel.$from), ($cell) => [node, $cell.pos] as const)
      )
    }
    if (Option.isNone(cell)) return false
    const [cellNode, cellPos] = cell.value
    if (cellNode.attrs.colspan === 1 && cellNode.attrs.rowspan === 1) return false
    if (dispatch) {
      let baseAttrs = cellNode.attrs
      const attrs: Array<Attrs> = []
      const colwidth: ReadonlyArray<number> | null = baseAttrs.colwidth
      if (baseAttrs.rowspan > 1) baseAttrs = { ...baseAttrs, rowspan: 1 }
      if (baseAttrs.colspan > 1) baseAttrs = { ...baseAttrs, colspan: 1 }
      const rect = selectedRect(state)
      const tr = state.tr
      for (let i = 0; i < rect.right - rect.left; i++) {
        attrs.push(colwidth ? { ...baseAttrs, colwidth: colwidth[i] ? [colwidth[i]] : null } : baseAttrs)
      }
      let lastCell = Option.none<number>()
      for (let row = rect.top; row < rect.bottom; row++) {
        let pos = rect.map.positionAt(row, rect.left, rect.table)
        if (row === rect.top) pos += cellNode.nodeSize
        for (let col = rect.left, i = 0; col < rect.right; col++, i++) {
          if (col === rect.left && row === rect.top) continue
          const at = tr.mapping.map(pos + rect.tableStart, 1)
          lastCell = Option.some(at)
          tr.insertUnsafe(at, fillCell(getCellType({ node: cellNode, row, col }), attrs[i]))
        }
      }
      tr.setNodeMarkupUnsafe(cellPos, getCellType({ node: cellNode, row: rect.top, col: rect.left }), attrs[0])
      if (sel instanceof CellSelection) {
        tr.setSelectionUnsafe(
          new CellSelection(
            tr.doc.resolveUnsafe(sel.$anchorCell.pos),
            Option.getOrUndefined(Option.map(lastCell, (pos) => tr.doc.resolveUnsafe(pos)))
          )
        )
      }
      dispatch(tr)
    }
    return true
  })

/**
 * Split the selected cell, when it spans more than one row or column,
 * into cells of its own type.
 *
 * @since 0.5.0
 * @category commands
 */
export const splitCell: Command = (state, dispatch, view) => {
  const nodeTypes = tableNodeTypes(state.schema)
  return splitCellWithType(({ node }) => nodeTypes[Option.getOrElse(roleOf(node), (): TableRole => "cell")])(
    state,
    dispatch,
    view
  )
}

/**
 * Set attribute `name` of the selected cells to `value`. Fails when the
 * selection's cell already has that value.
 *
 * @since 0.5.0
 * @category commands
 */
export const setCellAttr = (name: string, value: unknown): Command =>
  syncCommand((state, dispatch) => {
    if (!isInTable(state)) return false
    const $cell = selectionCell(state)
    if (cellAfter($cell).attrs[name] === value) return false
    if (dispatch) {
      const tr = state.tr
      if (state.selection instanceof CellSelection) {
        state.selection.forEachCell((node, pos) => {
          if (node.attrs[name] !== value) tr.setNodeMarkupUnsafe(pos, undefined, { ...node.attrs, [name]: value })
        })
      } else {
        tr.setNodeMarkupUnsafe($cell.pos, undefined, { ...cellAfter($cell).attrs, [name]: value })
      }
      dispatch(tr)
    }
    return true
  })

/**
 * What `toggleHeader` toggles.
 *
 * @since 0.5.0
 * @category models
 */
export type ToggleHeaderType = "column" | "row" | "cell"

// A command that applies in a table, changing `tr` for the selected cells.
const tableCommand = (
  f: (tr: Transaction<any>, rect: TableRect, types: ReturnType<typeof tableNodeTypes>) => void
): Command =>
  syncCommand((state, dispatch) => {
    if (!isInTable(state)) return false
    if (dispatch) {
      const tr = state.tr
      f(tr, selectedRect(state), tableNodeTypes(state.schema))
      dispatch(tr)
    }
    return true
  })

function deprecatedToggleHeader(type: ToggleHeaderType): Command {
  return tableCommand((tr, rect, types) => {
    const cells = rect.map.cellsInRect(
      type === "column"
        ? { left: rect.left, top: 0, right: rect.right, bottom: rect.map.height }
        : type === "row"
          ? { left: 0, top: rect.top, right: rect.map.width, bottom: rect.bottom }
          : rect
    )
    const nodes = cells.map((pos) => cellAt(rect.table, pos))
    // Remove headers, if any
    cells.forEach((pos, i) => {
      if (nodes[i].type === types.header_cell) tr.setNodeMarkupUnsafe(rect.tableStart + pos, types.cell, nodes[i].attrs)
    })
    // No headers removed, add instead
    if (!Arr.isReadonlyArrayNonEmpty(tr.steps)) {
      cells.forEach((pos, i) => tr.setNodeMarkupUnsafe(rect.tableStart + pos, types.header_cell, nodes[i].attrs))
    }
  })
}

function isHeaderEnabledByType(type: "row" | "column", rect: TableRect, headerCell: NodeType<any, any>): boolean {
  // The cells of the first row or column
  const cellPositions = rect.map.cellsInRect({
    left: 0,
    top: 0,
    right: type === "row" ? rect.map.width : 1,
    bottom: type === "column" ? rect.map.height : 1
  })
  return cellPositions.every((pos) => !Option.exists(rect.table.nodeAt(pos), (cell) => cell.type !== headerCell))
}

/**
 * Toggle the first row's or column's cells (or the selected cells)
 * between header and normal cells. `useDeprecatedLogic` toggles the
 * selected row or column instead, as `toggleHeaderRow` and
 * `toggleHeaderColumn` do.
 *
 * @since 0.5.0
 * @category commands
 */
export const toggleHeader = (
  type: ToggleHeaderType,
  options: { readonly useDeprecatedLogic: boolean } = { useDeprecatedLogic: false }
): Command => {
  if (options.useDeprecatedLogic) return deprecatedToggleHeader(type)
  return tableCommand((tr, rect, types) => {
    const isHeaderRowEnabled = isHeaderEnabledByType("row", rect, types.header_cell)
    const isHeaderColumnEnabled = isHeaderEnabledByType("column", rect, types.header_cell)
    const isHeaderEnabled = type === "column" ? isHeaderRowEnabled : type === "row" ? isHeaderColumnEnabled : false
    const selectionStartsAt = isHeaderEnabled ? 1 : 0
    const cellsRect =
      type === "column"
        ? { left: 0, top: selectionStartsAt, right: 1, bottom: rect.map.height }
        : type === "row"
          ? { left: selectionStartsAt, top: 0, right: rect.map.width, bottom: 1 }
          : rect
    const newType =
      type === "column"
        ? isHeaderColumnEnabled
          ? types.cell
          : types.header_cell
        : type === "row"
          ? isHeaderRowEnabled
            ? types.cell
            : types.header_cell
          : types.cell
    rect.map.cellsInRect(cellsRect).forEach((relativeCellPos) => {
      const cellPos = relativeCellPos + rect.tableStart
      Option.map(tr.doc.nodeAt(cellPos), (cell) => tr.setNodeMarkupUnsafe(cellPos, newType, cell.attrs))
    })
  })
}

/**
 * Toggle whether the selected row holds header cells.
 *
 * @since 0.5.0
 * @category commands
 */
export const toggleHeaderRow: Command = toggleHeader("row", { useDeprecatedLogic: true })

/**
 * Toggle whether the selected column holds header cells.
 *
 * @since 0.5.0
 * @category commands
 */
export const toggleHeaderColumn: Command = toggleHeader("column", { useDeprecatedLogic: true })

/**
 * Toggle whether the selected cells are header cells.
 *
 * @since 0.5.0
 * @category commands
 */
export const toggleHeaderCell: Command = toggleHeader("cell", { useDeprecatedLogic: true })

/**
 * A direction to move in: back (-1) or forward (1).
 *
 * @since 0.5.0
 * @category models
 */
export type Direction = -1 | 1

// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
function findNextCell($cell: ResolvedPos<any>, dir: Direction): Option.Option<number> {
  if (dir < 0) {
    const before = $cell.nodeBefore
    if (Option.isSome(before)) return Option.some($cell.pos - before.value.nodeSize)
    for (let row = $cell.index(-1) - 1, rowEnd = $cell.beforeUnsafe(); row >= 0; row--) {
      const rowNode = $cell.node(-1).childUnsafe(row)
      const lastChild = rowNode.lastChild
      if (Option.isSome(lastChild)) return Option.some(rowEnd - 1 - lastChild.value.nodeSize)
      rowEnd -= rowNode.nodeSize
    }
  } else {
    if ($cell.index() < $cell.parent.childCount - 1) return Option.some($cell.pos + cellAfter($cell).nodeSize)
    const table = $cell.node(-1)
    for (let row = $cell.indexAfter(-1), rowStart = $cell.afterUnsafe(); row < table.childCount; row++) {
      const rowNode = table.childUnsafe(row)
      if (rowNode.childCount) return Option.some(rowStart + 1)
      rowStart += rowNode.nodeSize
    }
  }
  return Option.none()
}

/**
 * Select the next (`1`) or previous (`-1`) cell's content.
 *
 * @since 0.5.0
 * @category commands
 */
export const goToNextCell = (direction: Direction): Command =>
  syncCommand((state, dispatch) => {
    if (!isInTable(state)) return false
    const cell = findNextCell(selectionCell(state), direction)
    if (Option.isNone(cell)) return false
    if (dispatch) {
      const $cell = state.doc.resolveUnsafe(cell.value)
      dispatch(state.tr.setSelectionUnsafe(TextSelection.between($cell, moveCellForward($cell))).scrollIntoView())
    }
    return true
  })

/**
 * Delete the table around the selection, if any.
 *
 * @since 0.5.0
 * @category commands
 */
export const deleteTable: Command = syncCommand((state, dispatch) => {
  const $pos = state.selection.$anchor
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.spec.tableRole === "table") {
      if (dispatch) dispatch(state.tr.deleteUnsafe($pos.beforeUnsafe(d), $pos.afterUnsafe(d)).scrollIntoView())
      return true
    }
  }
  return false
})

/**
 * Clear the content of the selected cells, if they are not empty.
 *
 * @since 0.5.0
 * @category commands
 */
export const deleteCellSelection: Command = syncCommand((state, dispatch) => {
  const sel = state.selection
  if (!(sel instanceof CellSelection)) return false
  if (dispatch) {
    const tr = state.tr
    const baseContent = fillCell(tableNodeTypes(state.schema).cell).content
    sel.forEachCell((cell, pos) => {
      if (!cell.content.eq(baseContent)) {
        tr.replaceUnsafe(tr.mapping.map(pos + 1), tr.mapping.map(pos + cell.nodeSize - 1), new Slice(baseContent, 0, 0))
      }
    })
    if (tr.docChanged) dispatch(tr)
  }
  return true
})

/**
 * Options for `moveTableRow` and `moveTableColumn`.
 *
 * @since 0.5.0
 * @category models
 */
export interface MoveTableOptions {
  /** The index of the row (or column) to move. */
  readonly from: number
  /** The index to move it to. */
  readonly to: number
  /** Whether to select the moved row (or column). Defaults to true. */
  readonly select?: boolean
  /** A position in the table. Defaults to the selection's start. */
  readonly pos?: number
}

const moveCommand = (options: MoveTableOptions, move: typeof moveRow): Command =>
  syncCommand((state, dispatch) => {
    const tr = state.tr
    const moved = move({
      tr,
      originIndex: options.from,
      targetIndex: options.to,
      select: options.select ?? true,
      pos: options.pos ?? state.selection.from
    })
    if (moved) dispatch?.(tr)
    return moved
  })

/**
 * Move a table row (with the rows its merged cells span) from index
 * `from` to index `to`.
 *
 * @since 0.5.0
 * @category commands
 */
export const moveTableRow = (options: MoveTableOptions): Command => moveCommand(options, moveRow)

/**
 * Move a table column (with the columns its merged cells span) from
 * index `from` to index `to`.
 *
 * @since 0.5.0
 * @category commands
 */
export const moveTableColumn = (options: MoveTableOptions): Command => moveCommand(options, moveColumn)
