// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Cell selections span a rectangle of a table's cells; the
// `tableEditing` plugin makes them from user input.
import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { attempt } from "../internal/attempt.ts"
import {
  type AnySchema,
  Fragment,
  isModelError,
  JSONError,
  type Node,
  type PositionError,
  type ResolvedPos,
  Slice
} from "../Model.ts"
import {
  type EditorState,
  NodeSelection,
  Selection,
  type SelectionBookmark,
  type SelectionJSON,
  SelectionRange,
  TextSelection,
  type Transaction
} from "../State.ts"
import type { Mappable } from "../Transform.ts"
import { Decoration, DecorationSet } from "../View.ts"
import { hasRole, isCellNode, roleOf } from "./schema.ts"
import { cellAttrs, cellAt, TableMap } from "./tablemap.ts"
import { cellAfter, fillCell, inSameTable, pointsAtCell, removeColSpan } from "./util.ts"

/**
 * A selection of a rectangle of table cells, between an anchor cell
 * (which stays put when the selection is extended) and a head cell.
 * With `tableEditing`, selecting across cells makes one, and selected
 * cells get the `selectedCell` class.
 *
 * Importing this module registers the class for JSON deserialization
 * (under the ID `"cell"`).
 *
 * @since 0.5.0
 * @category models
 */
export class CellSelection<Sc extends AnySchema = AnySchema> extends Selection<Sc> {
  /** The position before the anchor cell. */
  readonly $anchorCell: ResolvedPos<Sc>
  /** The position before the head cell. */
  readonly $headCell: ResolvedPos<Sc>

  /**
   * Select the cells between two cells of the same table, given by the
   * positions before them (the same position selects one cell).
   */
  constructor($anchorCell: ResolvedPos<Sc>, $headCell: ResolvedPos<Sc> = $anchorCell) {
    const table = $anchorCell.node(-1)
    const map = TableMap.get(table)
    const tableStart = $anchorCell.start(-1)
    const rect = map.rectBetween($anchorCell.pos - tableStart, $headCell.pos - tableStart)
    const doc = $anchorCell.node(0)
    const headPos = $headCell.pos - tableStart
    // The head cell is the first range, so that it is the primary one.
    const cells = [headPos, ...map.cellsInRect(rect).filter((position) => position !== headPos)]
    const ranges = cells.map((pos) => {
      const from = tableStart + pos + 1
      return new SelectionRange(doc.resolveUnsafe(from), doc.resolveUnsafe(from + cellAt(table, pos).content.size))
    })
    super(ranges[0].$from, ranges[0].$to, ranges)
    this.$anchorCell = $anchorCell
    this.$headCell = $headCell
  }

  override get visible(): boolean {
    return false
  }

  map(doc: Node<Sc>, mapping: Mappable): Selection<Sc> {
    const $anchorCell = doc.resolveUnsafe(mapping.map(this.$anchorCell.pos))
    const $headCell = doc.resolveUnsafe(mapping.map(this.$headCell.pos))
    if (pointsAtCell($anchorCell) && pointsAtCell($headCell) && inSameTable($anchorCell, $headCell)) {
      const tableChanged = this.$anchorCell.node(-1) !== $anchorCell.node(-1)
      if (tableChanged && this.isRowSelection()) return CellSelection.rowSelection($anchorCell, $headCell)
      if (tableChanged && this.isColSelection()) return CellSelection.colSelection($anchorCell, $headCell)
      return new CellSelection($anchorCell, $headCell)
    }
    return TextSelection.between($anchorCell, $headCell)
  }

  /** A rectangular slice of table rows holding the selected cells. */
  // fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
  override content(): Slice<Sc> {
    const table = this.$anchorCell.node(-1)
    const map = TableMap.get(table)
    const tableStart = this.$anchorCell.start(-1)
    const rect = map.rectBetween(this.$anchorCell.pos - tableStart, this.$headCell.pos - tableStart)
    const seen = new Set<number>()
    const rows: Array<Node<Sc>> = []
    for (let row = rect.top; row < rect.bottom; row++) {
      const rowContent: Array<Node<Sc>> = []
      for (let index = row * map.width + rect.left, col = rect.left; col < rect.right; col++, index++) {
        const pos = map.map[index]
        if (seen.has(pos)) continue
        seen.add(pos)
        const cellRect = map.findCell(pos)
        let cell = cellAt(table, pos)
        const extraLeft = rect.left - cellRect.left
        const extraRight = cellRect.right - rect.right
        if (extraLeft > 0 || extraRight > 0) {
          let attrs = cellAttrs(cell)
          if (extraLeft > 0) attrs = removeColSpan(attrs, 0, extraLeft)
          if (extraRight > 0) attrs = removeColSpan(attrs, attrs.colspan - extraRight, extraRight)
          cell = cellRect.left < rect.left ? fillCell(cell.type, attrs) : cell.type.createUnsafe(attrs, cell.content)
        }
        if (cellRect.top < rect.top || cellRect.bottom > rect.bottom) {
          const attrs = {
            ...cell.attrs,
            rowspan: Math.min(cellRect.bottom, rect.bottom) - Math.max(cellRect.top, rect.top)
          }
          cell = cellRect.top < rect.top ? fillCell(cell.type, attrs) : cell.type.createUnsafe(attrs, cell.content)
        }
        rowContent.push(cell)
      }
      rows.push(table.childUnsafe(row).copy(Fragment.from(rowContent)))
    }
    const fragment = this.isColSelection() && this.isRowSelection() ? Fragment.from(table) : Fragment.from(rows)
    return new Slice(fragment, 1, 1)
  }

  // The same as `Selection.replace`, without the selection search after inline content.
  // fallow-ignore-next-line code-duplication
  override replace(tr: Transaction<Sc>, content: Slice<Sc> = Slice.empty): void {
    const mapFrom = tr.steps.length
    this.ranges.forEach(({ $from, $to }, index) => {
      const mapping = tr.mapping.slice(mapFrom)
      tr.replaceUnsafe(mapping.map($from.pos), mapping.map($to.pos), index ? Slice.empty : content)
    })
    const sel = Selection.findFrom(tr.doc.resolveUnsafe(tr.mapping.slice(mapFrom).map(this.to)), -1)
    if (Option.isSome(sel)) tr.setSelectionUnsafe(sel.value)
  }

  override replaceWith(tr: Transaction<Sc>, node: Node<Sc>): void {
    this.replace(tr, new Slice(Fragment.from(node), 0, 0))
  }

  /** Call `transform` with each selected cell and the position before it. */
  forEachCell(transform: (node: Node<Sc>, pos: number) => void): void {
    const table = this.$anchorCell.node(-1)
    const map = TableMap.get(table)
    const tableStart = this.$anchorCell.start(-1)
    const cells = map.cellsInRect(map.rectBetween(this.$anchorCell.pos - tableStart, this.$headCell.pos - tableStart))
    cells.forEach((pos) => transform(cellAt(table, pos), tableStart + pos))
  }

  /** Whether the selection goes from the top to the bottom of the table. */
  isColSelection(): boolean {
    const anchorTop = this.$anchorCell.index(-1)
    const headTop = this.$headCell.index(-1)
    if (Math.min(anchorTop, headTop) > 0) return false
    const anchorBottom = anchorTop + cellAfter(this.$anchorCell).attrs.rowspan
    const headBottom = headTop + cellAfter(this.$headCell).attrs.rowspan
    return Math.max(anchorBottom, headBottom) === this.$headCell.node(-1).childCount
  }

  /** Whether the selection goes from the left to the right of the table. */
  isRowSelection(): boolean {
    const map = TableMap.get(this.$anchorCell.node(-1))
    const tableStart = this.$anchorCell.start(-1)
    const anchorLeft = map.colCount(this.$anchorCell.pos - tableStart)
    const headLeft = map.colCount(this.$headCell.pos - tableStart)
    if (Math.min(anchorLeft, headLeft) > 0) return false
    const anchorRight = anchorLeft + cellAfter(this.$anchorCell).attrs.colspan
    const headRight = headLeft + cellAfter(this.$headCell).attrs.colspan
    return Math.max(anchorRight, headRight) === map.width
  }

  eq(other: Selection<any>): boolean {
    return (
      other instanceof CellSelection &&
      other.$anchorCell.pos === this.$anchorCell.pos &&
      other.$headCell.pos === this.$headCell.pos
    )
  }

  toJSON(): SelectionJSON {
    return { type: "cell", anchor: this.$anchorCell.pos, head: this.$headCell.pos }
  }

  override getBookmark(): SelectionBookmark<Sc> {
    return new CellBookmark(this.$anchorCell.pos, this.$headCell.pos)
  }

  /** The smallest column selection covering the given anchor and head cells. */
  static colSelection<Sc extends AnySchema>(
    $anchorCell: ResolvedPos<Sc>,
    $headCell: ResolvedPos<Sc> = $anchorCell
  ): CellSelection<Sc> {
    const { map, tableStart, anchorRect, headRect, doc } = cellRects($anchorCell, $headCell)
    const bottomCell = (rect: { readonly right: number }) =>
      doc.resolveUnsafe(tableStart + map.map[map.width * (map.height - 1) + rect.right - 1])
    if (anchorRect.top <= headRect.top) {
      if (anchorRect.top > 0) $anchorCell = doc.resolveUnsafe(tableStart + map.map[anchorRect.left])
      if (headRect.bottom < map.height) $headCell = bottomCell(headRect)
    } else {
      if (headRect.top > 0) $headCell = doc.resolveUnsafe(tableStart + map.map[headRect.left])
      if (anchorRect.bottom < map.height) $anchorCell = bottomCell(anchorRect)
    }
    return new CellSelection($anchorCell, $headCell)
  }

  /** The smallest row selection covering the given anchor and head cells. */
  static rowSelection<Sc extends AnySchema>(
    $anchorCell: ResolvedPos<Sc>,
    $headCell: ResolvedPos<Sc> = $anchorCell
  ): CellSelection<Sc> {
    const { map, tableStart, anchorRect, headRect, doc } = cellRects($anchorCell, $headCell)
    const rowStart = (rect: { readonly top: number }) => doc.resolveUnsafe(tableStart + map.map[rect.top * map.width])
    const rowEnd = (rect: { readonly top: number }) =>
      doc.resolveUnsafe(tableStart + map.map[map.width * (rect.top + 1) - 1])
    if (anchorRect.left <= headRect.left) {
      if (anchorRect.left > 0) $anchorCell = rowStart(anchorRect)
      if (headRect.right < map.width) $headCell = rowEnd(headRect)
    } else {
      if (headRect.left > 0) $headCell = rowStart(headRect)
      if (anchorRect.right < map.width) $anchorCell = rowEnd(anchorRect)
    }
    return new CellSelection($anchorCell, $headCell)
  }

  /** @internal */
  static override fromJSONUnsafe<Sc extends AnySchema>(doc: Node<Sc>, json: any): CellSelection<Sc> {
    if (!Predicate.isNumber(json.anchor) || !Predicate.isNumber(json.head)) {
      throw new JSONError({ message: "Invalid input for CellSelection.fromJSON" })
    }
    return new CellSelection(doc.resolveUnsafe(json.anchor), doc.resolveUnsafe(json.head))
  }

  /** Select the cells between the cells after the given positions. */
  static create<Sc extends AnySchema>(
    doc: Node<Sc>,
    anchorCell: number,
    headCell: number = anchorCell
  ): Effect.Effect<CellSelection<Sc>, PositionError> {
    return attempt(() => CellSelection.createUnsafe(doc, anchorCell, headCell), isModelError)
  }

  /** Like `create`, but throws on failure. */
  static createUnsafe<Sc extends AnySchema>(
    doc: Node<Sc>,
    anchorCell: number,
    headCell: number = anchorCell
  ): CellSelection<Sc> {
    return new CellSelection(doc.resolveUnsafe(anchorCell), doc.resolveUnsafe(headCell))
  }
}

// The table map and the rectangles of an anchor and head cell.
function cellRects<Sc extends AnySchema>($anchorCell: ResolvedPos<Sc>, $headCell: ResolvedPos<Sc>) {
  const map = TableMap.get($anchorCell.node(-1))
  const tableStart = $anchorCell.start(-1)
  return {
    map,
    tableStart,
    anchorRect: map.findCell($anchorCell.pos - tableStart),
    headRect: map.findCell($headCell.pos - tableStart),
    doc: $anchorCell.node(0)
  }
}

Selection.jsonID("cell", CellSelection)

/**
 * The bookmark of a cell selection.
 *
 * @since 0.5.0
 * @category models
 */
export class CellBookmark<Sc extends AnySchema = AnySchema> implements SelectionBookmark<Sc> {
  constructor(
    readonly anchor: number,
    readonly head: number
  ) {}

  map(mapping: Mappable): CellBookmark<Sc> {
    return new CellBookmark(mapping.map(this.anchor), mapping.map(this.head))
  }

  resolve(doc: Node<Sc>): Selection<Sc> {
    const $anchorCell = doc.resolveUnsafe(this.anchor)
    const $headCell = doc.resolveUnsafe(this.head)
    if (
      hasRole($anchorCell.parent, "row") &&
      hasRole($headCell.parent, "row") &&
      $anchorCell.index() < $anchorCell.parent.childCount &&
      $headCell.index() < $headCell.parent.childCount &&
      inSameTable($anchorCell, $headCell)
    ) {
      return new CellSelection($anchorCell, $headCell)
    }
    return Selection.near($headCell, 1)
  }
}

/**
 * The decorations that mark the cells of a cell selection.
 *
 * @internal
 */
export const drawCellSelection = (state: EditorState<any, any, any>): DecorationSet => {
  if (!(state.selection instanceof CellSelection)) return DecorationSet.empty
  const cells: Array<Decoration> = []
  state.selection.forEachCell((node, pos) => {
    cells.push(Decoration.node(pos, pos + node.nodeSize, { class: "selectedCell" }))
  })
  return DecorationSet.create(state.doc, cells)
}

function isCellBoundarySelection({ $from, $to }: TextSelection<any>): boolean {
  if ($from.pos === $to.pos || $from.pos < $to.pos - 6) return false // Cheap elimination
  let afterFrom = $from.pos
  let beforeTo = $to.pos
  let depth = $from.depth
  for (; depth >= 0; depth--, afterFrom++) if ($from.afterUnsafe(depth + 1) < $from.end(depth)) break
  for (let delta = $to.depth; delta >= 0; delta--, beforeTo--) if ($to.beforeUnsafe(delta + 1) > $to.start(delta)) break
  return (
    afterFrom === beforeTo && Option.exists(roleOf($from.node(depth)), (role) => role === "row" || role === "table")
  )
}

const cellAbove = ($pos: ResolvedPos<any>): Option.Option<Node<any>> => {
  for (let index = $pos.depth; index > 0; index--)
    if (isCellNode($pos.node(index))) return Option.some($pos.node(index))
  return Option.none()
}

function isTextSelectionAcrossCells({ $from, $to }: TextSelection<any>): boolean {
  const fromCell = Option.getOrUndefined(cellAbove($from))
  const toCell = Option.getOrUndefined(cellAbove($to))
  return fromCell !== toCell && $to.parentOffset === 0
}

/**
 * The selection to normalize a state's selection to, if it needs it.
 *
 * @internal
 */
const normalized = (
  sel: Selection<any>,
  doc: Node<any>,
  allowTableNodeSelection: boolean
): Option.Option<Selection<any>> => {
  if (sel instanceof NodeSelection) {
    return Option.flatMap(roleOf(sel.node), (role): Option.Option<Selection<any>> => {
      if (role === "cell" || role === "header_cell") return Option.some(CellSelection.createUnsafe(doc, sel.from))
      if (role === "row") {
        const $cell = doc.resolveUnsafe(sel.from + 1)
        return Option.some(CellSelection.rowSelection($cell, $cell))
      }
      if (allowTableNodeSelection) return Option.none()
      const map = TableMap.get(sel.node)
      const start = sel.from + 1
      const lastCell = start + map.map[map.width * map.height - 1]
      return Option.some(CellSelection.createUnsafe(doc, start + 1, lastCell))
    })
  }
  if (sel instanceof TextSelection && isCellBoundarySelection(sel)) {
    return Option.some(TextSelection.createUnsafe(doc, sel.from))
  }
  if (sel instanceof TextSelection && isTextSelectionAcrossCells(sel)) {
    return Option.some(TextSelection.createUnsafe(doc, sel.$from.start(), sel.$from.end()))
  }
  return Option.none()
}

/**
 * Normalize the selection after `tr` (or of `state`): node selections
 * of cells and rows become cell selections, as do (unless allowed)
 * node selections of tables, and text selections that span cell
 * boundaries are narrowed.
 *
 * @internal
 */
export const normalizeSelection = (
  state: EditorState<any, any, any>,
  tr: Option.Option<Transaction<any>>,
  allowTableNodeSelection: boolean
): Option.Option<Transaction<any>> => {
  const sel = Option.match(tr, { onNone: () => state.selection, onSome: (transaction) => transaction.selection })
  const doc = Option.match(tr, { onNone: () => state.doc, onSome: (transaction) => transaction.doc })
  return Option.match(normalized(sel, doc, allowTableNodeSelection), {
    onNone: () => tr,
    onSome: (selection) => Option.some(Option.getOrElse(tr, () => state.tr).setSelectionUnsafe(selection))
  })
}
