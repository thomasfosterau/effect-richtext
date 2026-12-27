---
"@thomasfosterau/effect-richtext": minor
---

New `/HtmlParser` module: an HTML parser that builds the tree a browser builds, for use where there is no DOM. Pass it to `/Html`'s functions: `fromHTML(schema, html, { htmlParser: HtmlParser.make() })`. It repairs misnested formatting, and moves text out of tables, as browsers do. It needs `@thomasfosterau/effect-xml`, a new optional peer dependency. Without it, `/Html` parses as before.
