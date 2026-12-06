---
"@thomasfosterau/effect-richtext": minor
---

`/Tables` finds table node types by role, so a schema can name its table nodes anything.

- The core role catalog gains `Role.table`, `Role.tableRow`, `Role.tableCell` and `Role.tableHeader`.
- A spec's `tableRole` (as prosemirror-tables specs give it) counts as playing the matching role.
- `/Tables`' commands, plugins and `tableNodeTypes` read roles rather than `tableRole`, so node types that only declare `roles` work with them.
