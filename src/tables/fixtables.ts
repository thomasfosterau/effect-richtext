// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Normalizes tables, so that no cells overlap and each row has the
// same width, from the problems `TableMap` reports.
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import type { AnySchema, Node } from "../Model.ts"
import { type EditorState, PluginKey, type Transaction } from "../State.ts"
import { roleOf, tableNodeTypes } from "./schema.ts"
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
  f: (node: Node<any>, pos: number) => void
): void {
  const oldSize = old.childCount
  const curSize = cur.childCount
  // oxlint-disable-next-line no-labels
  outer: for (let i = 0, j = 0; i < curSize; i++) {
    const child = cur.childUnsafe(i)
    for (let scan = j, e = Math.min(oldSize, i + 3); scan < e; scan++) {
      if (old.childUnsafe(scan) === child) {
        j = scan + 1
        offset += child.nodeSize
        continue outer
      }
    }
    f(child, offset)
    if (j < oldSize && old.childUnsafe(j).sameMarkup(child))
      changedDescendants(old.childUnsafe(j), child, offset + 1, f)
    else child.nodesBetween(0, child.content.size, f, offset + 1)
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
    if (node.type.spec.tableRole === "table") tr = fixTable(state, node, pos, tr)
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
  if (!Arr.isReadonlyArrayNonEmpty(map.problems)) return tr
  const t = Option.getOrElse(tr, () => state.tr)

  // Track which rows we must add cells to, so that we can adjust that
  // when fixing collisions.
  const mustAdd: Array<number> = Array.from({ length: map.height }, () => 0)
  const updateCell = (pos: number, update: (attrs: CellAttrs) => CellAttrs) =>
    Option.map(table.nodeAt(pos), (cell) =>
      t.setNodeMarkupUnsafe(t.mapping.map(tablePos + 1 + pos), undefined, update(cellAttrs(cell)))
    )
  for (const prob of map.problems) {
    if (prob.type === "collision") {
      const cell = table.nodeAt(prob.pos)
      if (Option.isNone(cell)) continue
      const attrs = cellAttrs(cell.value)
      for (let j = 0; j < attrs.rowspan; j++) mustAdd[prob.row + j] += prob.n
      t.setNodeMarkupUnsafe(
        t.mapping.map(tablePos + 1 + prob.pos),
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
      const pos = t.mapping.map(tablePos)
      t.deleteUnsafe(pos, pos + table.nodeSize)
    }
  }
  let first: number | undefined
  let last: number | undefined
  mustAdd.forEach((add, i) => {
    if (add) {
      first ??= i
      last = i
    }
  })
  // Add the necessary cells, using a heuristic for whether to add the
  // cells at the start or end of the rows (if it looks like a 'bite'
  // was taken out of the table, add cells at the start of the row
  // after the bite. Otherwise add them at the end).
  for (let i = 0, pos = tablePos + 1; i < map.height; i++) {
    const row = table.childUnsafe(i)
    const end = pos + row.nodeSize
    const add = mustAdd[i]
    if (add > 0) {
      const role = Option.getOrElse(Option.flatMap(row.firstChild, roleOf), () => "cell" as const)
      const type = tableNodeTypes(state.schema)[role]
      const nodes: Array<Node<any>> = []
      for (let j = 0; j < add; j++) Option.map(type.createAndFillOption(), (node) => nodes.push(node))
      const side = (i === 0 || first === i - 1) && last === i ? pos + 1 : end - 1
      t.insertUnsafe(t.mapping.map(side), nodes)
    }
    pos = end
  }
  return Option.some(t.setMeta(fixTablesKey, { fixTables: true }))
}
