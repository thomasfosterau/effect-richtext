---
"@thomasfosterau/effect-richtext": minor
---

Add `/Tables`, a port of prosemirror-tables 1.8.5: `tableNodes` (the same `table`, `table_row`, `table_cell` and `table_header` JSON, with `colspan`, `rowspan` and `colwidth`), `TableMap`, `CellSelection`, the table commands (add, delete and move rows and columns, merge and split cells, toggle headers, `goToNextCell`, `deleteTable`), pasting cells, `fixTables`, `columnResizing`, `tableEditing` and `tablesCSS`, and `defineTable`, which adds all of it (with an `insertTable` command) to an `/Extensions` editor. Like `GapCursor`, it registers a selection class on import, so it is a subpath only and not re-exported from the root. Unlike prosemirror-tables, `addRowBefore` and `addRowAfter` fill the new row correctly next to a cell that spans rows and columns.
