// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Option from "effect/Option"
import type { Node, ResolvedPos } from "../Model.ts"
import type { Selection } from "../State.ts"
import { CellSelection } from "./cellselection.ts"
import { hasRole } from "./schema.ts"
import { cellAt, TableMap } from "./tablemap.ts"
import { cellAround, cellNear, inSameTable } from "./util.ts"

/**
 * A node found around a position: the node, the positions before it
 * and at the start of its content, and its depth.
 *
 * @since 0.5.0
 * @category models
 */
export interface FindNodeResult {
  readonly node: Node<any>
  readonly pos: number
  readonly start: number
  readonly depth: number
}

/**
 * The closest table around `$pos`, if any.
 *
 * @since 0.5.0
 * @category utils
 */
export const findTable = ($pos: ResolvedPos<any>): Option.Option<FindNodeResult> => {
  for (let depth = $pos.depth; depth >= 0; depth--) {
    const node = $pos.node(depth)
    if (hasRole(node, "table")) {
      return Option.some({ node, pos: depth === 0 ? 0 : $pos.beforeUnsafe(depth), start: $pos.start(depth), depth })
    }
  }
  return Option.none()
}

/**
 * The position before the cell at or near `pos`, if any.
 *
 * @since 0.5.0
 * @category utils
 */
export const findCellPos = (doc: Node<any>, pos: number): Option.Option<ResolvedPos<any>> => {
  const $pos = doc.resolveUnsafe(pos)
  return Option.orElse(cellAround($pos), () => cellNear($pos))
}

/**
 * The anchor and head cells (in the same table) at the given hit
 * points, or at the selection's anchor and head.
 *
 * @since 0.5.0
 * @category utils
 */
export const findCellRange = (
  selection: Selection<any>,
  anchorHit?: number,
  headHit?: number
): Option.Option<readonly [ResolvedPos<any>, ResolvedPos<any>]> => {
  if (anchorHit === undefined && headHit === undefined && selection instanceof CellSelection) {
    return Option.some([selection.$anchorCell, selection.$headCell] as const)
  }
  const anchor = anchorHit ?? headHit ?? selection.anchor
  const head = headHit ?? anchorHit ?? selection.head
  const doc = selection.$head.doc
  return Option.flatMap(Option.all([findCellPos(doc, anchor), findCellPos(doc, head)]), ([$anchorCell, $headCell]) =>
    inSameTable($anchorCell, $headCell) ? Option.some([$anchorCell, $headCell] as const) : Option.none()
  )
}

const cellsIn = (
  selection: Selection<any>,
  rect: (map: TableMap) => Option.Option<{ left: number; right: number; top: number; bottom: number }>
): Option.Option<ReadonlyArray<FindNodeResult>> =>
  Option.flatMap(findTable(selection.$from), (table) => {
    const map = TableMap.get(table.node)
    return Option.map(rect(map), (result) =>
      map.cellsInRect(result).map((nodePos) => {
        const pos = nodePos + table.start
        return { pos, start: pos + 1, node: cellAt(table.node, nodePos), depth: table.depth + 2 }
      })
    )
  })

/**
 * The cells in column `index` of the selection's table.
 *
 * @internal
 */
export const getCellsInColumn = (index: number, selection: Selection<any>) =>
  cellsIn(selection, (map) =>
    index < 0 || index > map.width - 1
      ? Option.none()
      : Option.some({ left: index, right: index + 1, top: 0, bottom: map.height })
  )

/**
 * The cells in row `index` of the selection's table.
 *
 * @internal
 */
export const getCellsInRow = (index: number, selection: Selection<any>) =>
  cellsIn(selection, (map) =>
    index < 0 || index > map.height - 1
      ? Option.none()
      : Option.some({ left: 0, right: map.width, top: index, bottom: index + 1 })
  )
