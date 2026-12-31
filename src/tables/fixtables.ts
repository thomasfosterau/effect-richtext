// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Normalizes tables, so that no cells overlap and each row has the
// same width, from the problems `TableMap` reports.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { AnySchema, Node } from "../Model.ts"
import { type EditorState, PluginKey, type Transaction } from "../State.ts"
import { hasRole, roleOf, tableNodeTypes } from "./schema.ts"
import { type CellAttrs, cellAttrs, TableMap } from "./tablemap.ts"
import { removeColSpan } from "./util.ts"

/**
 * The key of the metadata `fixTables` sets on its transactions.
 *
 * @since 0.5.0
 * @category plugins
 */
export const fixTablesKey = new PluginKey<{ readonly fixTables: boolean }>("fix-tables")

// Call `f` for the nodes of `cur` that changed compared to `old`.
function changedDescendants(
  old: Node<any>,
  cur: Node<any>,
  offset: number,
  transform: (node: Node<any>, pos: number) => void
): void {
  const oldSize = old.childCount
  const curSize = cur.childCount
  outer: for (let index = 0, innerIndex = 0; index < curSize; index++) {
    const child = cur.childUnsafe(index)
    for (let scan = innerIndex, exponent = Math.min(oldSize, index + 3); scan < exponent; scan++) {
      if (old.childUnsafe(scan) === child) {
        innerIndex = scan + 1
        offset += child.nodeSize
        continue outer
      }
    }
    transform(child, offset)
    if (innerIndex < oldSize && old.childUnsafe(innerIndex).sameMarkup(child))
      changedDescendants(old.childUnsafe(innerIndex), child, offset + 1, transform)
    else child.nodesBetween(0, child.content.size, transform, offset + 1)
    offset += child.nodeSize
  }
}

/**
 * A transaction that fixes the tables of a state's document, if any
 * need it. With `oldState`, a known-good earlier state, only the
 * changed parts of the document are scanned.
 *
 * @since 0.5.0
 * @category utils
 */
export const fixTables = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  oldState?: EditorState<Sc, any, any>
): Option.Option<Transaction<Sc>> => {
  let tr = Option.none<Transaction<Sc>>()
  const check = (node: Node<any>, pos: number) => {
    if (hasRole(node, "table")) tr = fixTable(state, node, pos, tr)
  }
  if (!oldState) state.doc.descendants(check)
  else if (oldState.doc !== state.doc) changedDescendants(oldState.doc, state.doc, 0, check)
  return tr
}

/**
 * Fix a table, if needed, appending to `tr` (or a new transaction).
 *
 * @since 0.5.0
 * @category utils
 */
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
export const fixTable = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  table: Node<any>,
  tablePos: number,
  tr: Option.Option<Transaction<Sc>>
): Option.Option<Transaction<Sc>> => {
  const map = TableMap.get(table)
  if (!Array.isReadonlyArrayNonEmpty(map.problems)) return tr
  const orElse = Option.getOrElse(tr, () => state.tr)

  // Track which rows we must add cells to, so that we can adjust that
  // when fixing collisions.
  const mustAdd: Array<number> = globalThis.Array.from({ length: map.height }, () => 0)
  const updateCell = (pos: number, update: (attrs: CellAttrs) => CellAttrs) =>
    Option.map(table.nodeAt(pos), (cell) =>
      orElse.setNodeMarkupUnsafe(orElse.mapping.map(tablePos + 1 + pos), undefined, update(cellAttrs(cell)))
    )
  for (const prob of map.problems) {
    if (prob.type === "collision") {
      const cell = table.nodeAt(prob.pos)
      if (Option.isNone(cell)) continue
      const attrs = cellAttrs(cell.value)
      for (let innerIndex = 0; innerIndex < attrs.rowspan; innerIndex++) mustAdd[prob.row + innerIndex] += prob.n
      orElse.setNodeMarkupUnsafe(
        orElse.mapping.map(tablePos + 1 + prob.pos),
        undefined,
        removeColSpan(attrs, attrs.colspan - prob.n, prob.n)
      )
    } else if (prob.type === "missing") {
      mustAdd[prob.row] += prob.n
    } else if (prob.type === "overlong_rowspan") {
      updateCell(prob.pos, (attrs) => ({ ...attrs, rowspan: attrs.rowspan - prob.n }))
    } else if (prob.type === "colwidth mismatch") {
      updateCell(prob.pos, (attrs) => ({ ...attrs, colwidth: prob.colwidth }))
    } else {
      const pos = orElse.mapping.map(tablePos)
      orElse.deleteUnsafe(pos, pos + table.nodeSize)
    }
  }
  let first: number | undefined
  let last: number | undefined
  mustAdd.forEach((add, index) => {
    if (add) {
      first ??= index
      last = index
    }
  })
  // Add the necessary cells, using a heuristic for whether to add the
  // cells at the start or end of the rows (if it looks like a 'bite'
  // was taken out of the table, add cells at the start of the row
  // after the bite. Otherwise add them at the end).
  for (let index = 0, pos = tablePos + 1; index < map.height; index++) {
    const row = table.childUnsafe(index)
    const end = pos + row.nodeSize
    const add = mustAdd[index]
    if (add > 0) {
      const role = Option.getOrElse(Option.flatMap(row.firstChild, roleOf), () => "cell" as const)
      const type = tableNodeTypes(state.schema)[role]
      const nodes: Array<Node<any>> = []
      for (let innerIndex = 0; innerIndex < add; innerIndex++)
        Option.map(type.createAndFillOption(), (node) => nodes.push(node))
      const side = (index === 0 || first === index - 1) && last === index ? pos + 1 : end - 1
      orElse.insertUnsafe(orElse.mapping.map(side), nodes)
    }
    pos = end
  }
  return Option.some(orElse.setMeta(fixTablesKey, { fixTables: true }))
}
