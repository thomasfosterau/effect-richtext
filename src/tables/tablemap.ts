// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Table maps describe a table's cell layout, cached per (persistent)
// table node, so they store table-relative positions.
import * as Option from "effect/Option"
import { type Attrs, type Node, PositionError } from "../Model.ts"
import { hasRole } from "./schema.ts"

/**
 * Column widths, one per spanned column (0 where unset).
 *
 * @since 0.5.0
 * @category models
 */
export type ColWidths = ReadonlyArray<number>

/**
 * A problem with a table's shape, found by `TableMap` and fixed by
 * `fixTables`.
 *
 * @since 0.5.0
 * @category models
 */
export type Problem =
  | { readonly type: "colwidth mismatch"; readonly pos: number; readonly colwidth: ColWidths }
  | { readonly type: "collision"; readonly pos: number; readonly row: number; readonly n: number }
  | { readonly type: "missing"; readonly row: number; readonly n: number }
  | { readonly type: "overlong_rowspan"; readonly pos: number; readonly n: number }
  | { readonly type: "zero_sized" }

/**
 * A rectangle of table columns (`left` to `right`) and rows (`top` to
 * `bottom`), end-exclusive.
 *
 * @since 0.5.0
 * @category models
 */
export interface Rect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

const cache = new WeakMap<Node<any>, TableMap>()

const noCell = (pos: number) => new PositionError({ message: `No cell with offset ${pos} found` })

/**
 * A cell's attributes.
 *
 * @internal
 */
export const cellAttrs = (cell: Node<any>): CellAttrs =>
  // SAFETY: table cells have the cell attributes `tableNodes` defines.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  cell.attrs as CellAttrs

/**
 * The cell at `pos` in `table`, which must be there.
 *
 * @internal
 */
export const cellAt = (table: Node<any>, pos: number): Node<any> =>
  Option.getOrElse(table.nodeAt(pos), () => {
    throw noCell(pos)
  })

/**
 * The structure of a table: its width and height in columns and rows,
 * and the table-relative start of the cell covering each slot. Maps are
 * cached per table node; get one with `TableMap.get`.
 *
 * @since 0.5.0
 * @category models
 */
export class TableMap {
  constructor(
    /** The number of columns. */
    readonly width: number,
    /** The number of rows. */
    readonly height: number,
    /** A `width * height` array with the start position of the cell covering each slot. */
    readonly map: ReadonlyArray<number>,
    /** The problems (overlapping cells, a non-rectangular shape) found in the table. */
    readonly problems: ReadonlyArray<Problem>
  ) {}

  /** The rectangle covered by the cell at `pos`. */
  findCell(pos: number): Rect {
    for (let i = 0; i < this.map.length; i++) {
      const curPos = this.map[i]
      if (curPos !== pos) continue
      const left = i % this.width
      const top = (i / this.width) | 0
      let right = left + 1
      let bottom = top + 1
      for (let j = 1; right < this.width && this.map[i + j] === curPos; j++) right++
      for (let j = 1; bottom < this.height && this.map[i + this.width * j] === curPos; j++) bottom++
      return { left, top, right, bottom }
    }
    throw noCell(pos)
  }

  /** The left column of the cell at `pos`. */
  colCount(pos: number): number {
    const index = this.map.indexOf(pos)
    if (index < 0) throw noCell(pos)
    return index % this.width
  }

  /** The next cell from the cell at `pos` in the given direction, if any. */
  nextCell(pos: number, axis: "horiz" | "vert", dir: number): Option.Option<number> {
    const { left, right, top, bottom } = this.findCell(pos)
    if (axis === "horiz") {
      if (dir < 0 ? left === 0 : right === this.width) return Option.none()
      return Option.some(this.map[top * this.width + (dir < 0 ? left - 1 : right)])
    }
    if (dir < 0 ? top === 0 : bottom === this.height) return Option.none()
    return Option.some(this.map[left + this.width * (dir < 0 ? top - 1 : bottom)])
  }

  /** The rectangle spanning the two given cells. */
  rectBetween(a: number, b: number): Rect {
    const ra = this.findCell(a)
    const rb = this.findCell(b)
    return {
      left: Math.min(ra.left, rb.left),
      top: Math.min(ra.top, rb.top),
      right: Math.max(ra.right, rb.right),
      bottom: Math.max(ra.bottom, rb.bottom)
    }
  }

  /** The positions of the cells whose top left corner is in `rect`. */
  cellsInRect(rect: Rect): Array<number> {
    const result: Array<number> = []
    const seen = new Set<number>()
    for (let row = rect.top; row < rect.bottom; row++) {
      for (let col = rect.left; col < rect.right; col++) {
        const index = row * this.width + col
        const pos = this.map[index]
        if (seen.has(pos)) continue
        seen.add(pos)
        if (
          (col === rect.left && col && this.map[index - 1] === pos) ||
          (row === rect.top && row && this.map[index - this.width] === pos)
        ) {
          continue
        }
        result.push(pos)
      }
    }
    return result
  }

  /** The position at which the cell at `row` and `col` starts, or would start. */
  positionAt(row: number, col: number, table: Node<any>): number {
    for (let i = 0, rowStart = 0; ; i++) {
      const rowEnd = rowStart + table.childUnsafe(i).nodeSize
      if (i === row) {
        let index = col + row * this.width
        const rowEndIndex = (row + 1) * this.width
        // Skip past cells from previous rows (via rowspan)
        while (index < rowEndIndex && this.map[index] < rowStart) index++
        return index === rowEndIndex ? rowEnd - 1 : this.map[index]
      }
      rowStart = rowEnd
    }
  }

  /** The table map of a table node. */
  static get(table: Node<any>): TableMap {
    const cached = cache.get(table)
    if (cached) return cached
    const map = computeMap(table)
    cache.set(table, map)
    return map
  }
}

// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
function computeMap(table: Node<any>): TableMap {
  if (!hasRole(table, "table")) {
    throw new PositionError({ message: "Not a table node: " + table.type.name })
  }
  const width = findWidth(table)
  const height = table.childCount
  const map: Array<number> = Array.from({ length: width * height }, () => 0)
  let mapPos = 0
  const problems: Array<Problem> = []
  const colWidths: Array<number | undefined> = []

  for (let row = 0, pos = 0; row < height; row++) {
    const rowNode = table.childUnsafe(row)
    pos++
    for (let i = 0; ; i++) {
      while (mapPos < map.length && map[mapPos] !== 0) mapPos++
      if (i === rowNode.childCount) break
      const cellNode = rowNode.childUnsafe(i)
      const { colspan, rowspan, colwidth } = cellAttrs(cellNode)
      for (let h = 0; h < rowspan; h++) {
        if (h + row >= height) {
          problems.push({ type: "overlong_rowspan", pos, n: rowspan - h })
          break
        }
        const start = mapPos + h * width
        for (let w = 0; w < colspan; w++) {
          if (map[start + w] === 0) map[start + w] = pos
          else problems.push({ type: "collision", row, pos, n: colspan - w })
          const colW = colwidth?.[w]
          if (colW) {
            const widthIndex = ((start + w) % width) * 2
            const prev = colWidths[widthIndex]
            if (prev === undefined || (prev !== colW && colWidths[widthIndex + 1] === 1)) {
              colWidths[widthIndex] = colW
              colWidths[widthIndex + 1] = 1
            } else if (prev === colW) {
              colWidths[widthIndex + 1] = (colWidths[widthIndex + 1] ?? 0) + 1
            }
          }
        }
      }
      mapPos += colspan
      pos += cellNode.nodeSize
    }
    const expectedPos = (row + 1) * width
    let missing = 0
    while (mapPos < expectedPos) if (map[mapPos++] === 0) missing++
    if (missing) problems.push({ type: "missing", row, n: missing })
    pos++
  }

  if (width === 0 || height === 0) problems.push({ type: "zero_sized" })

  // For columns that have defined widths, but whose widths disagree
  // between rows, fix up the cells whose width doesn't match the
  // computed one.
  let badWidths = false
  for (let i = 0; !badWidths && i < colWidths.length; i += 2) {
    if (colWidths[i] !== undefined && (colWidths[i + 1] ?? 0) < height) badWidths = true
  }
  if (badWidths) problems.unshift(...findBadColWidths(width, map, colWidths, table))

  return new TableMap(width, height, map, problems)
}

// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
function findWidth(table: Node<any>): number {
  let width = -1
  let hasRowSpan = false
  for (let row = 0; row < table.childCount; row++) {
    const rowNode = table.childUnsafe(row)
    let rowWidth = 0
    if (hasRowSpan) {
      for (let j = 0; j < row; j++) {
        const prevRow = table.childUnsafe(j)
        for (let i = 0; i < prevRow.childCount; i++) {
          const cell = prevRow.childUnsafe(i)
          if (j + cell.attrs.rowspan > row) rowWidth += cell.attrs.colspan
        }
      }
    }
    for (let i = 0; i < rowNode.childCount; i++) {
      const cell = rowNode.childUnsafe(i)
      rowWidth += cell.attrs.colspan
      if (cell.attrs.rowspan > 1) hasRowSpan = true
    }
    if (width === -1) width = rowWidth
    else if (width !== rowWidth) width = Math.max(width, rowWidth)
  }
  return width
}

function findBadColWidths(
  width: number,
  map: ReadonlyArray<number>,
  colWidths: ReadonlyArray<number | undefined>,
  table: Node<any>
): Array<Problem> {
  const problems: Array<Problem> = []
  const seen = new Set<number>()
  for (let i = 0; i < map.length; i++) {
    const pos = map[i]
    if (seen.has(pos)) continue
    seen.add(pos)
    const attrs = cellAttrs(cellAt(table, pos))
    let updated: Array<number> | undefined
    for (let j = 0; j < attrs.colspan; j++) {
      const col = (i + j) % width
      const colWidth = colWidths[col * 2]
      if (colWidth !== undefined && (!attrs.colwidth || attrs.colwidth[j] !== colWidth)) {
        updated ??= freshColWidth(attrs)
        updated[j] = colWidth
      }
    }
    if (updated) problems.unshift({ type: "colwidth mismatch", pos, colwidth: updated })
  }
  return problems
}

function freshColWidth(attrs: CellAttrs): Array<number> {
  return attrs.colwidth ? attrs.colwidth.slice() : Array.from({ length: attrs.colspan }, () => 0)
}

/**
 * The attributes every table cell has.
 *
 * @since 0.5.0
 * @category models
 */
export interface CellAttrs extends Attrs {
  readonly colspan: number
  readonly rowspan: number
  readonly colwidth: ReadonlyArray<number> | null
}
