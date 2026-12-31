// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Option from "effect/Option"
import type { Node } from "../Model.ts"
import type { EditorView, NodeView, ViewMutationRecord } from "../View.ts"
import { cellAttrs } from "./tablemap.ts"

/**
 * The node view `columnResizing` uses for tables: a `tableWrapper` div
 * around the table, whose `colgroup` holds the column widths.
 *
 * @since 0.5.0
 * @category views
 */
export class TableView implements NodeView {
  readonly dom: HTMLDivElement
  readonly table: HTMLTableElement
  readonly colgroup: HTMLTableColElement
  readonly contentDOM: HTMLTableSectionElement

  constructor(
    public node: Node<any>,
    readonly defaultCellMinWidth: number,
    view?: EditorView<any, any, any>
  ) {
    const doc = view?.dom.ownerDocument ?? document
    this.dom = doc.createElement("div")
    this.dom.className = "tableWrapper"
    this.table = this.dom.appendChild(doc.createElement("table"))
    this.table.style.setProperty("--default-cell-min-width", `${defaultCellMinWidth}px`)
    this.colgroup = this.table.appendChild(doc.createElement("colgroup"))
    updateColumnsOnResize(node, this.colgroup, this.table, defaultCellMinWidth)
    this.contentDOM = this.table.appendChild(doc.createElement("tbody"))
  }

  update(node: Node<any>): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    updateColumnsOnResize(node, this.colgroup, this.table, this.defaultCellMinWidth)
    return true
  }

  ignoreMutation(record: ViewMutationRecord): boolean {
    return record.type === "attributes" && (record.target === this.table || this.colgroup.contains(record.target))
  }
}

/**
 * Update a table's `col` widths (and its width or minimum width) from
 * its first row's cells, optionally overriding column `overrideCol`'s
 * width with `overrideValue`.
 *
 * @since 0.5.0
 * @category views
 */
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
export const updateColumnsOnResize = (
  node: Node<any>,
  colgroup: HTMLTableColElement,
  table: HTMLTableElement,
  defaultCellMinWidth: number,
  overrideCol?: number,
  overrideValue?: number
): void => {
  const row = node.firstChild
  if (Option.isNone(row)) return
  let totalWidth = 0
  let fixedWidth = true
  let nextDOM = colgroup.firstElementChild
  for (let index = 0, col = 0; index < row.value.childCount; index++) {
    const { colspan, colwidth } = cellAttrs(row.value.childUnsafe(index))
    for (let innerIndex = 0; innerIndex < colspan; innerIndex++, col++) {
      const hasWidth = overrideCol === col ? overrideValue : colwidth?.[innerIndex]
      const cssWidth = hasWidth ? hasWidth + "px" : ""
      totalWidth += hasWidth || defaultCellMinWidth
      if (!hasWidth) fixedWidth = false
      if (!nextDOM) {
        const colDOM = colgroup.ownerDocument.createElement("col")
        colDOM.style.width = cssWidth
        colgroup.appendChild(colDOM)
      } else {
        if (nextDOM instanceof HTMLElement && nextDOM.style.width !== cssWidth) nextDOM.style.width = cssWidth
        nextDOM = nextDOM.nextElementSibling
      }
    }
  }
  while (nextDOM) {
    const after = nextDOM.nextElementSibling
    nextDOM.remove()
    nextDOM = after
  }
  if (fixedWidth) {
    table.style.width = totalWidth + "px"
    table.style.minWidth = ""
  } else {
    table.style.width = ""
    table.style.minWidth = totalWidth + "px"
  }
}
