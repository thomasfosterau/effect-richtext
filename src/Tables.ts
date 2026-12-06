/**
 * Tables, ported from `prosemirror-tables`: node specs that read and
 * write the same JSON (`table`, `table_row`, `table_cell`,
 * `table_header`, with `colspan`, `rowspan` and `colwidth`), cell
 * selections, the table commands, column resizing, and a plugin that
 * handles table input and keeps tables well formed.
 *
 * Importing this module registers the `CellSelection` selection class
 * for JSON deserialization (under the ID `"cell"`).
 *
 * @since 0.5.0
 */

/** @since 0.5.0 */
export * from "./tables/cellselection.ts"
/** @since 0.5.0 */
export * from "./tables/columnresizing.ts"
/** @since 0.5.0 */
export * from "./tables/commands.ts"
/** @since 0.5.0 */
export * from "./tables/copypaste.ts"
/** @since 0.5.0 */
export * from "./tables/editing.ts"
/** @since 0.5.0 */
export * from "./tables/extension.ts"
/** @since 0.5.0 */
export * from "./tables/fixtables.ts"
/** @since 0.5.0 */
export * from "./tables/query.ts"
/** @since 0.5.0 */
export * from "./tables/schema.ts"
/** @since 0.5.0 */
export * from "./tables/tablemap.ts"
/** @since 0.5.0 */
export * from "./tables/tableview.ts"
/** @since 0.5.0 */
export * from "./tables/util.ts"

/**
 * The tables stylesheet (from `prosemirror-tables`' `style/tables.css`):
 * layout, the resize handle and the selected-cell overlay. Add it to
 * the page (for example with `injectCSS` from `/ViewCss`) or provide
 * your own.
 *
 * @since 0.5.0
 * @category styles
 */
export const tablesCSS: string = `.ProseMirror .tableWrapper {
  overflow-x: auto;
}
.ProseMirror table {
  border-collapse: collapse;
  table-layout: fixed;
  width: 100%;
  overflow: hidden;
}
.ProseMirror td,
.ProseMirror th {
  vertical-align: top;
  box-sizing: border-box;
  position: relative;
}

.ProseMirror td:not([data-colwidth]):not(.column-resize-dragging),
.ProseMirror th:not([data-colwidth]):not(.column-resize-dragging) {
  /* if there's no explicit width set and the column is not being resized, set a default width */
  min-width: var(--default-cell-min-width);
}

.ProseMirror .column-resize-handle {
  position: absolute;
  right: -2px;
  top: 0;
  bottom: 0;
  width: 4px;
  z-index: 20;
  background-color: #adf;
  pointer-events: none;
}
.ProseMirror.resize-cursor {
  cursor: ew-resize;
  cursor: col-resize;
}
/* Give selected cells a blue overlay */
.ProseMirror .selectedCell:after {
  z-index: 2;
  position: absolute;
  content: "";
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(200, 200, 255, 0.4);
  pointer-events: none;
}
`
