// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { type Attrs, type Node, type NodeType, PositionError, type ResolvedPos } from "../Model.ts"
import { type EditorState, NodeSelection, PluginKey, type Selection } from "../State.ts"
import type { CellSelection } from "./cellselection.ts"
import { hasRole, isCellNode, tableNodeTypes } from "./schema.ts"
import { type CellAttrs, cellAt, type Rect, TableMap } from "./tablemap.ts"

/**
 * The key of the `tableEditing` plugin, whose state is the anchor cell
 * of a cell selection being made with the mouse.
 *
 * @since 0.5.0
 * @category plugins
 */
export const tableEditingKey = new PluginKey<Option.Option<number>>("selectingCells")

/**
 * The position before the cell around `$pos`, if it is in one.
 *
 * @since 0.5.0
 * @category utils
 */
export const cellAround = ($pos: ResolvedPos<any>): Option.Option<ResolvedPos<any>> => {
  for (let delta = $pos.depth - 1; delta > 0; delta--) {
    if (hasRole($pos.node(delta), "row")) return Option.some($pos.node(0).resolveUnsafe($pos.beforeUnsafe(delta + 1)))
  }
  return Option.none()
}

/**
 * The cell node around `$pos` (at its depth or above), if any.
 *
 * @internal
 */
export const cellWrapping = ($pos: ResolvedPos<any>): Option.Option<Node<any>> => {
  for (let delta = $pos.depth; delta > 0; delta--) {
    if (isCellNode($pos.node(delta))) return Option.some($pos.node(delta))
  }
  return Option.none()
}

/**
 * Whether the selection's head is in a table.
 *
 * @since 0.5.0
 * @category utils
 */
export const isInTable = (state: EditorState<any, any, any>): boolean => {
  const $head = state.selection.$head
  for (let delta = $head.depth; delta > 0; delta--) if (hasRole($head.node(delta), "row")) return true
  return false
}

// `CellSelection` imports this module, so its class is recognised by shape.
const isCellSelection = (selection: Selection<any>): selection is CellSelection =>
  Predicate.hasProperty(selection, "$anchorCell") && Predicate.hasProperty(selection, "$headCell")

/**
 * The position before the selection's cell: the later of a cell
 * selection's anchor and head cells, or the cell around the head.
 * Throws when the selection is not in a table.
 *
 * @since 0.5.0
 * @category utils
 */
export const selectionCell = (state: EditorState<any, any, any>): ResolvedPos<any> => {
  const sel = state.selection
  if (isCellSelection(sel)) return sel.$anchorCell.pos > sel.$headCell.pos ? sel.$anchorCell : sel.$headCell
  if (sel instanceof NodeSelection && hasRole(sel.node, "cell")) return sel.$anchor
  return Option.getOrElse(
    Option.orElse(cellAround(sel.$head), () => cellNear(sel.$head)),
    () => {
      throw new PositionError({ message: `No cell found around position ${sel.head}` })
    }
  )
}

/**
 * The position before a cell that `$pos` points into the start or end
 * of, looking through the nodes after it, then before it.
 *
 * @since 0.5.0
 * @category utils
 */
export const cellNear = ($pos: ResolvedPos<any>): Option.Option<ResolvedPos<any>> => {
  for (let after = $pos.nodeAfter, pos = $pos.pos; Option.isSome(after); after = after.value.firstChild, pos++) {
    if (isCellNode(after.value)) return Option.some($pos.doc.resolveUnsafe(pos))
  }
  for (let before = $pos.nodeBefore, pos = $pos.pos; Option.isSome(before); before = before.value.lastChild, pos--) {
    if (isCellNode(before.value)) return Option.some($pos.doc.resolveUnsafe(pos - before.value.nodeSize))
  }
  return Option.none()
}

/**
 * Whether `$pos` points before a cell.
 *
 * @since 0.5.0
 * @category utils
 */
export const pointsAtCell = ($pos: ResolvedPos<any>): boolean =>
  hasRole($pos.parent, "row") && Option.isSome($pos.nodeAfter)

/**
 * The cell after `$pos`, which must point at one.
 *
 * @internal
 */
export const cellAfter = ($pos: ResolvedPos<any>): Node<any> =>
  Option.getOrElse($pos.nodeAfter, () => {
    throw new PositionError({ message: `No cell at position ${$pos.pos}` })
  })

/**
 * The position after the cell that `$pos` points at.
 *
 * @since 0.5.0
 * @category utils
 */
export const moveCellForward = ($pos: ResolvedPos<any>): ResolvedPos<any> =>
  $pos.node(0).resolveUnsafe($pos.pos + cellAfter($pos).nodeSize)

/**
 * Whether two cell positions are in the same table.
 *
 * @since 0.5.0
 * @category utils
 */
export const inSameTable = ($cellA: ResolvedPos<any>, $cellB: ResolvedPos<any>): boolean =>
  $cellA.depth === $cellB.depth && $cellA.pos >= $cellB.start(-1) && $cellA.pos <= $cellB.end(-1)

/**
 * The rectangle of the cell that `$pos` points at.
 *
 * @since 0.5.0
 * @category utils
 */
export const findCell = ($pos: ResolvedPos<any>): Rect =>
  TableMap.get($pos.node(-1)).findCell($pos.pos - $pos.start(-1))

/**
 * The left column of the cell that `$pos` points at.
 *
 * @since 0.5.0
 * @category utils
 */
export const colCount = ($pos: ResolvedPos<any>): number =>
  TableMap.get($pos.node(-1)).colCount($pos.pos - $pos.start(-1))

/**
 * The position before the next cell from the cell `$pos` points at, in
 * the given direction, if any.
 *
 * @since 0.5.0
 * @category utils
 */
export const nextCell = (
  $pos: ResolvedPos<any>,
  axis: "horiz" | "vert",
  dir: number
): Option.Option<ResolvedPos<any>> => {
  const tableStart = $pos.start(-1)
  return Option.map(TableMap.get($pos.node(-1)).nextCell($pos.pos - tableStart, axis, dir), (moved) =>
    $pos.node(0).resolveUnsafe(tableStart + moved)
  )
}

/**
 * Cell attributes with `count` fewer spanned columns, from column `pos`.
 *
 * @since 0.5.0
 * @category utils
 */
export const removeColSpan = (attrs: CellAttrs, pos: number, count = 1): CellAttrs => {
  const result = { ...attrs, colspan: attrs.colspan - count }
  if (result.colwidth) {
    const colwidth = result.colwidth.slice()
    colwidth.splice(pos, count)
    result.colwidth = colwidth.some((weight) => weight > 0) ? colwidth : null
  }
  return result
}

/**
 * Cell attributes with `count` more spanned columns, at column `pos`.
 *
 * @since 0.5.0
 * @category utils
 */
export const addColSpan = (attrs: CellAttrs, pos: number, count = 1): CellAttrs => {
  const result = { ...attrs, colspan: attrs.colspan + count }
  if (result.colwidth) {
    const colwidth = result.colwidth.slice()
    for (let index = 0; index < count; index++) colwidth.splice(pos, 0, 0)
    result.colwidth = colwidth
  }
  return result
}

/**
 * Whether every cell in column `col` is a header cell.
 *
 * @since 0.5.0
 * @category utils
 */
export const columnIsHeader = (map: TableMap, table: Node<any>, col: number): boolean => {
  const headerCell = tableNodeTypes(table.type.schema).header_cell
  for (let row = 0; row < map.height; row++) {
    if (cellAt(table, map.map[col + row * map.width]).type !== headerCell) return false
  }
  return true
}

/**
 * A node of `type` with the content it needs, which must exist.
 *
 * @internal
 */
export const fillCell = (type: NodeType<any, any>, attrs?: Attrs): Node<any> =>
  Option.getOrElse(type.createAndFillOption(attrs), () => {
    throw new PositionError({ message: `Could not create a ${type.name}` })
  })

/**
 * The table whose content starts at `tableStart` (the document when 0).
 *
 * @internal
 */
export const tableAt = (doc: Node<any>, tableStart: number): Node<any> =>
  tableStart
    ? Option.getOrElse(doc.nodeAt(tableStart - 1), () => {
        throw new PositionError({ message: "No table found" })
      })
    : doc
