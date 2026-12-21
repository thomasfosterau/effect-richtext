---
"@thomasfosterau/effect-richtext": minor
---

Add `/Annotation`: W3C Web Annotation selectors for document ranges. `describe` turns a range into a quote, a position and, for blocks with ids, fragment selectors; `anchor` finds them again after edits, following a block when it moves and falling back to fuzzy text matching. Selectors made from the rendered page with effect-platform-browser's `TextSelection` anchor in the document and the other way round. `mapRange` keeps a range in step with transactions, and the `highlights` plugin draws and maps annotation highlights. Needs the new optional peer `@thomasfosterau/effect-ext` (^0.13.0), which needs `effect` ^4.2.
