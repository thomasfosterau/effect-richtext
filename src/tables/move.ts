// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others),
// whose row and column moves come from Atlassian's editor-tables
// (Apache-2.0).
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { Node } from "../Model.ts"
import type { Transaction } from "../State.ts"
import { CellSelection } from "./cellselection.ts"
import { findTable, getCellsInColumn, getCellsInRow } from "./query.ts"
import { TableMap } from "./tablemap.ts"

type GetCells = typeof getCellsInRow

// The indexes of the rows (or columns) spanned by the merged cells
// around row (or column) `start`.
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
function selectionRangeIndexes(
  tr: Transaction<any>,
  start: number,
  cellsAt: GetCells,
  span: "rowspan" | "colspan"
): Option.Option<ReadonlyArray<number>> {
  let startIndex = start
  let endIndex = start
  const cells = (index: number) => Option.getOrElse(cellsAt(index, tr.selection), () => [])
  for (let index = start; index >= 0; index--) {
    for (const cell of cells(index)) {
      const maybeEndIndex = cell.node.attrs[span] + index - 1
      if (maybeEndIndex >= startIndex) startIndex = index
      if (maybeEndIndex > endIndex) endIndex = maybeEndIndex
    }
  }
  for (let index = start; index <= endIndex; index++) {
    for (const cell of cells(index)) {
      const maybeEndIndex = cell.node.attrs[span] + index - 1
      if (cell.node.attrs[span] > 1 && maybeEndIndex > endIndex) endIndex = maybeEndIndex
    }
  }
  // Leave out rows (or columns) without cells of their own.
  const indexes: Array<number> = []
  for (let index = startIndex; index <= endIndex; index++)
    if (Array.isReadonlyArrayNonEmpty(cells(index))) indexes.push(index)
  return Array.isReadonlyArrayNonEmpty(indexes) ? Option.some(indexes) : Option.none()
}

function moveRowInArrayOfRows<T>(
  rows: Array<T>,
  indexesOrigin: ReadonlyArray<number>,
  indexesTarget: ReadonlyArray<number>
): Array<T> {
  const direction = indexesOrigin[0] > indexesTarget[0] ? -1 : 1
  const rowsExtracted = rows.splice(indexesOrigin[0], indexesOrigin.length)
  const positionOffset = rowsExtracted.length % 2 === 0 ? 1 : 0
  const target = direction === -1 ? indexesTarget[0] : indexesTarget[indexesTarget.length - 1] - positionOffset
  rows.splice(target, 0, ...rowsExtracted)
  return rows
}

const transpose = <T>(array: ReadonlyArray<ReadonlyArray<T>>): Array<Array<T>> =>
  array[0].map((_, index) => array.map((column) => column[index]))

// The table's cells by row and column, with `None` in the slots that
// a merged cell starting elsewhere covers.
function tableToArrayOfRows(table: Node<any>): Array<Array<Option.Option<Node<any>>>> {
  const map = TableMap.get(table)
  const rows: Array<Array<Option.Option<Node<any>>>> = []
  for (let rowIndex = 0; rowIndex < map.height; rowIndex++) {
    const row: Array<Option.Option<Node<any>>> = []
    for (let colIndex = 0; colIndex < map.width; colIndex++) {
      const cellIndex = rowIndex * map.width + colIndex
      const cellPos = map.map[cellIndex]
      const covered =
        (rowIndex > 0 && cellPos === map.map[cellIndex - map.width]) ||
        (colIndex > 0 && cellPos === map.map[cellIndex - 1])
      row.push(covered ? Option.none() : table.nodeAt(cellPos))
    }
    rows.push(row)
  }
  return rows
}

function arrayOfRowsToTable(table: Node<any>, rows: ReadonlyArray<ReadonlyArray<Option.Option<Node<any>>>>): Node<any> {
  const map = TableMap.get(table)
  const newRows: Array<Node<any>> = []
  for (let rowIndex = 0; rowIndex < map.height; rowIndex++) {
    const oldRow = table.childUnsafe(rowIndex)
    const newCells: Array<Node<any>> = []
    for (let colIndex = 0; colIndex < map.width; colIndex++) {
      const cell = rows[rowIndex][colIndex]
      const oldCell = table.nodeAt(map.map[rowIndex * map.width + colIndex])
      if (Option.isNone(cell) || Option.isNone(oldCell)) continue
      newCells.push(oldCell.value.type.createCheckedUnsafe(cell.value.attrs, cell.value.content, cell.value.marks))
    }
    newRows.push(oldRow.type.createCheckedUnsafe(oldRow.attrs, newCells, oldRow.marks))
  }
  return table.type.createCheckedUnsafe(table.attrs, newRows, table.marks)
}

/**
 * The parameters of `moveRow` and `moveColumn`.
 *
 * @internal
 */
export interface MoveParams {
  readonly tr: Transaction<any>
  readonly originIndex: number
  readonly targetIndex: number
  readonly select: boolean
  readonly pos: number
}

function move(params: MoveParams, axis: "row" | "column"): boolean {
  const { tr, originIndex, targetIndex, select, pos } = params
  const found = findTable(tr.doc.resolveUnsafe(pos))
  if (Option.isNone(found)) return false
  const table = found.value
  const cellsAt = axis === "row" ? getCellsInRow : getCellsInColumn
  const span = axis === "row" ? "rowspan" : "colspan"
  const origin = selectionRangeIndexes(tr, originIndex, cellsAt, span)
  const target = selectionRangeIndexes(tr, targetIndex, cellsAt, span)
  if (Option.isNone(origin) || Option.isNone(target) || origin.value.includes(targetIndex)) return false

  const rows = tableToArrayOfRows(table.node)
  const moved =
    axis === "row"
      ? moveRowInArrayOfRows(rows, origin.value, target.value)
      : transpose(moveRowInArrayOfRows(transpose(rows), origin.value, target.value))
  const newTable = arrayOfRowsToTable(table.node, moved)
  tr.replaceWithUnsafe(table.pos, table.pos + table.node.nodeSize, newTable)
  if (!select) return true

  const map = TableMap.get(newTable)
  const at = (row: number, col: number) => tr.doc.resolveUnsafe(table.start + map.positionAt(row, col, newTable))
  tr.setSelectionUnsafe(
    axis === "row"
      ? CellSelection.rowSelection(at(targetIndex, map.width - 1), at(targetIndex, 0))
      : CellSelection.colSelection(at(map.height - 1, targetIndex), at(0, targetIndex))
  )
  return true
}

/**
 * Move a row (with the rows its merged cells span) to `targetIndex`.
 *
 * @internal
 */
export const moveRow = (params: MoveParams): boolean => move(params, "row")

/**
 * Move a column (with the columns its merged cells span) to `targetIndex`.
 *
 * @internal
 */
export const moveColumn = (params: MoveParams): boolean => move(params, "column")
