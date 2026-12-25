---
"@thomasfosterau/effect-richtext": minor
---

New `/Pandoc` module: `Pandoc.codec(schema)` is a `Schema` between a document and the `Document` of `@thomasfosterau/effect-document`, a new optional peer dependency whose document model is Pandoc's. Its readers and writers then take the document to Pandoc's JSON, and to and from Word and other formats. Nodes are matched by role, with footnotes, tasks, tables with merged cells and `/Maths` included, and typed handlers for the rest.
