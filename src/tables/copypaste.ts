// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Pasting cells into a table places them with their top left at the
// selection's cell, growing the table if needed; pasting into a cell
// selection clips (or repeats) the cells to fit it.
import * as Option from "effect/Option"
import { type AnySchema, Fragment, type Node, type NodeType, Slice } from "../Model.ts"
import type { EditorState, Transaction } from "../State.ts"
import type { EditorView } from "../View.ts"
import { Transform } from "../Transform.ts"
import { CellSelection } from "./cellselection.ts"
import { hasRole, roleOf, tableNodeTypes } from "./schema.ts"
import { cellAttrs, cellAt, type Rect, TableMap } from "./tablemap.ts"
import { fillCell, isInTable, removeColSpan, selectionCell, tableAt } from "./util.ts"

/**
 * A rectangle of cells to paste: its width and height, and its rows.
 *
 * @since 0.5.0
 * @category models
 */
export interface Area {
  readonly width: number
  readonly height: number
  readonly rows: ReadonlyArray<Fragment<any>>
}

/**
 * The rectangle of cells in a slice, if the slice's outer nodes are
 * table cells or rows.
 *
 * @since 0.5.0
 * @category utils
 */
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
export const pastedCells = (slice: Slice<any>): Option.Option<Area> => {
  if (slice.size === 0) return Option.none()
  let { content, openStart, openEnd } = slice
  while (content.childCount === 1 && ((openStart > 0 && openEnd > 0) || hasRole(content.childUnsafe(0), "table"))) {
    openStart--
    openEnd--
    content = content.childUnsafe(0).content
  }
  const first = content.childUnsafe(0)
  const role = Option.getOrUndefined(roleOf(first))
  const schema = first.type.schema
  const rows: Array<Fragment<any>> = []
  if (role === "row") {
    for (let index = 0; index < content.childCount; index++) {
      let cells = content.childUnsafe(index).content
      const left = index ? 0 : Math.max(0, openStart - 1)
      const right = index < content.childCount - 1 ? 0 : Math.max(0, openEnd - 1)
      if (left || right) cells = fitSlice(tableNodeTypes(schema).row, new Slice(cells, left, right)).content
      rows.push(cells)
    }
  } else if (role === "cell" || role === "header_cell") {
    rows.push(
      openStart || openEnd
        ? fitSlice(tableNodeTypes(schema).row, new Slice(content, openStart, openEnd)).content
        : content
    )
  } else {
    return Option.none()
  }
  return Option.some(ensureRectangular(schema, rows))
}

// The width and height of a set of rows, padded so that each row has
// the same number of cells.
function ensureRectangular(schema: AnySchema, rows: Array<Fragment<any>>): Area {
  const widths: Array<number> = []
  rows.forEach((row, index) => {
    for (let innerIndex = row.childCount - 1; innerIndex >= 0; innerIndex--) {
      const { rowspan, colspan } = row.childUnsafe(innerIndex).attrs
      for (let currentIndex = index; currentIndex < index + rowspan; currentIndex++)
        widths[currentIndex] = (widths[currentIndex] || 0) + colspan
    }
  })
  const width = Math.max(0, ...widths)
  for (let row = 0; row < widths.length; row++) {
    if (row >= rows.length) rows.push(Fragment.empty)
    if (widths[row] < width) {
      const empty = fillCell(tableNodeTypes(schema).cell)
      rows[row] = rows[row].append(Fragment.from(Array.from({ length: width - widths[row] }, () => empty)))
    }
  }
  return { height: rows.length, width, rows }
}

/**
 * Fit a slice into a node of `nodeType`.
 *
 * @internal
 */
export const fitSlice = (nodeType: NodeType<any, any>, slice: Slice<any>): Node<any> => {
  const node = fillCell(nodeType)
  return new Transform(node).replaceUnsafe(0, node.content.size, slice).doc
}

/**
 * Clip or repeat a set of cells to cover the given width and height,
 * clipping merged cells that stick out at the edges.
 *
 * @since 0.5.0
 * @category utils
 */
export const clipCells = ({ width, height, rows }: Area, newWidth: number, newHeight: number): Area => {
  if (width !== newWidth) {
    const added: Array<number> = []
    const newRows: Array<Fragment<any>> = []
    rows.forEach((frag, row) => {
      const cells: Array<Node<any>> = []
      for (let col = added[row] || 0, index = 0; col < newWidth; index++) {
        let cell = frag.childUnsafe(index % frag.childCount)
        if (col + cell.attrs.colspan > newWidth) {
          cell = cell.type.createCheckedUnsafe(
            removeColSpan(cellAttrs(cell), cell.attrs.colspan, col + cell.attrs.colspan - newWidth),
            cell.content
          )
        }
        cells.push(cell)
        col += cell.attrs.colspan
        for (let innerIndex = 1; innerIndex < cell.attrs.rowspan; innerIndex++)
          added[row + innerIndex] = (added[row + innerIndex] || 0) + cell.attrs.colspan
      }
      newRows.push(Fragment.from(cells))
    })
    rows = newRows
    width = newWidth
  }
  if (height !== newHeight) {
    const newRows: Array<Fragment<any>> = []
    for (let row = 0, index = 0; row < newHeight; row++, index++) {
      const cells: Array<Node<any>> = []
      const source = rows[index % height]
      for (let innerIndex = 0; innerIndex < source.childCount; innerIndex++) {
        let cell = source.childUnsafe(innerIndex)
        if (row + cell.attrs.rowspan > newHeight) {
          cell = cell.type.createUnsafe(
            { ...cell.attrs, rowspan: Math.max(1, newHeight - cell.attrs.rowspan) },
            cell.content
          )
        }
        cells.push(cell)
      }
      newRows.push(Fragment.from(cells))
    }
    rows = newRows
    height = newHeight
  }
  return { width, height, rows }
}

interface TableAt {
  readonly tr: Transaction<any>
  readonly map: TableMap
  readonly table: Node<any>
  readonly start: number
  readonly mapFrom: number
}

// Make sure a table has at least the given width and height. Return
// true if something was changed.
function growTable({ tr, map, table, start, mapFrom }: TableAt, width: number, height: number): boolean {
  const types = tableNodeTypes(tr.doc.type.schema)
  let empty = Option.none<Node<any>>()
  let emptyHead = Option.none<Node<any>>()
  const emptyCell = (): Node<any> => {
    const node = Option.getOrElse(empty, () => fillCell(types.cell))
    empty = Option.some(node)
    return node
  }
  const emptyHeader = (): Node<any> => {
    const node = Option.getOrElse(emptyHead, () => fillCell(types.header_cell))
    emptyHead = Option.some(node)
    return node
  }
  if (width > map.width) {
    for (let row = 0, rowEnd = 0; row < map.height; row++) {
      const rowNode = table.childUnsafe(row)
      rowEnd += rowNode.nodeSize
      const add = Option.match(rowNode.lastChild, {
        onNone: emptyCell,
        onSome: (last) => (last.type === types.cell ? emptyCell() : emptyHeader())
      })
      const cells = Array.from({ length: width - map.width }, () => add)
      tr.insertUnsafe(tr.mapping.slice(mapFrom).map(rowEnd - 1 + start), cells)
    }
  }
  if (height > map.height) {
    const cells: Array<Node<any>> = []
    for (let index = 0, rowStart = (map.height - 1) * map.width; index < Math.max(map.width, width); index++) {
      const header = index >= map.width ? false : cellAt(table, map.map[rowStart + index]).type === types.header_cell
      cells.push(header ? emptyHeader() : emptyCell())
    }
    const emptyRow = types.row.createUnsafe(undefined, Fragment.from(cells))
    const rows = Array.from({ length: height - map.height }, () => emptyRow)
    tr.insertUnsafe(tr.mapping.slice(mapFrom).map(start + table.nodeSize - 2), rows)
  }
  return Option.isSome(empty) || Option.isSome(emptyHead)
}

// Make sure the line (left, top) to (right, top) doesn't cross any
// rowspan cells, by splitting cells that cross it. Return true if
// something changed.
function isolateHorizontal(
  { tr, map, table, start, mapFrom }: TableAt,
  left: number,
  right: number,
  top: number
): boolean {
  if (top === 0 || top === map.height) return false
  let found = false
  for (let col = left; col < right; col++) {
    const index = top * map.width + col
    const pos = map.map[index]
    if (map.map[index - map.width] === pos) {
      found = true
      const cell = cellAt(table, pos)
      const { top: cellTop, left: cellLeft } = map.findCell(pos)
      tr.setNodeMarkupUnsafe(tr.mapping.slice(mapFrom).map(pos + start), undefined, {
        ...cell.attrs,
        rowspan: top - cellTop
      })
      tr.insertUnsafe(
        tr.mapping.slice(mapFrom).map(map.positionAt(top, cellLeft, table)),
        fillCell(cell.type, { ...cell.attrs, rowspan: cellTop + cell.attrs.rowspan - top })
      )
      col += cell.attrs.colspan - 1
    }
  }
  return found
}

// Make sure the line (left, top) to (left, bottom) doesn't cross any
// colspan cells, by splitting cells that cross it. Return true if
// something changed.
function isolateVertical(
  { tr, map, table, start, mapFrom }: TableAt,
  top: number,
  bottom: number,
  left: number
): boolean {
  if (left === 0 || left === map.width) return false
  let found = false
  for (let row = top; row < bottom; row++) {
    const index = row * map.width + left
    const pos = map.map[index]
    if (map.map[index - 1] === pos) {
      found = true
      const cell = cellAt(table, pos)
      const cellLeft = map.colCount(pos)
      const updatePos = tr.mapping.slice(mapFrom).map(pos + start)
      tr.setNodeMarkupUnsafe(
        updatePos,
        undefined,
        removeColSpan(cellAttrs(cell), left - cellLeft, cell.attrs.colspan - (left - cellLeft))
      )
      tr.insertUnsafe(
        updatePos + cell.nodeSize,
        fillCell(cell.type, removeColSpan(cellAttrs(cell), 0, left - cellLeft))
      )
      row += cell.attrs.rowspan - 1
    }
  }
  return found
}

/**
 * Insert a set of cells (from `pastedCells`) into a table, with their
 * top left at `rect`'s, and select them.
 *
 * @since 0.5.0
 * @category utils
 */
export const insertCells = (
  state: EditorState<any, any, any>,
  dispatch: (tr: Transaction<any>) => void,
  tableStart: number,
  rect: Rect,
  cells: Area
): void => {
  const tr = state.tr
  let table = tableAt(state.doc, tableStart)
  let at: TableAt = { tr, map: TableMap.get(table), table, start: tableStart, mapFrom: 0 }
  const { top, left } = rect
  const right = left + cells.width
  const bottom = top + cells.height

  const recomp = () => {
    table = tableAt(tr.doc, tableStart)
    at = { tr, map: TableMap.get(table), table, start: tableStart, mapFrom: tr.mapping.maps.length }
  }

  // Grow the table and split the cells that cross the rectangle's
  // edges, recomputing the map after each change.
  if (growTable(at, right, bottom)) recomp()
  if (isolateHorizontal(at, left, right, top)) recomp()
  if (isolateHorizontal(at, left, right, bottom)) recomp()
  if (isolateVertical(at, top, bottom, left)) recomp()
  if (isolateVertical(at, top, bottom, right)) recomp()

  for (let row = top; row < bottom; row++) {
    const from = at.map.positionAt(row, left, table)
    const to = at.map.positionAt(row, right, table)
    tr.replaceUnsafe(
      tr.mapping.slice(at.mapFrom).map(from + tableStart),
      tr.mapping.slice(at.mapFrom).map(to + tableStart),
      new Slice(cells.rows[row - top], 0, 0)
    )
  }
  recomp()
  tr.setSelectionUnsafe(
    new CellSelection(
      tr.doc.resolveUnsafe(tableStart + at.map.positionAt(top, left, table)),
      tr.doc.resolveUnsafe(tableStart + at.map.positionAt(bottom - 1, right - 1, table))
    )
  )
  dispatch(tr)
}

/**
 * Paste cells into a table, or anything into a cell selection (see
 * `insertCells`). The `tableEditing` plugin's paste handler.
 *
 * @since 0.5.0
 * @category utils
 */
export const handlePaste = (view: EditorView<any, any, any>, _event: ClipboardEvent, slice: Slice<any>): boolean => {
  if (!isInTable(view.state)) return false
  const cells = pastedCells(slice)
  const sel = view.state.selection
  if (sel instanceof CellSelection) {
    const area = Option.getOrElse(cells, () => ({
      width: 1,
      height: 1,
      rows: [Fragment.from(fitSlice(tableNodeTypes(view.state.schema).cell, slice))]
    }))
    const table = sel.$anchorCell.node(-1)
    const start = sel.$anchorCell.start(-1)
    const rect = TableMap.get(table).rectBetween(sel.$anchorCell.pos - start, sel.$headCell.pos - start)
    insertCells(
      view.state,
      view.dispatchUnsafe,
      start,
      rect,
      clipCells(area, rect.right - rect.left, rect.bottom - rect.top)
    )
    return true
  }
  if (Option.isSome(cells)) {
    const $cell = selectionCell(view.state)
    const start = $cell.start(-1)
    insertCells(
      view.state,
      view.dispatchUnsafe,
      start,
      TableMap.get($cell.node(-1)).findCell($cell.pos - start),
      cells.value
    )
    return true
  }
  return false
}
