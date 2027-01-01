---
"@thomasfosterau/effect-richtext": patch
---

`Html.makeDocument()`'s parser closes a table at `</table>` when its last cell or caption was left open, as browsers do. What followed the table used to end up inside that cell.
