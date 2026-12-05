---
"@thomasfosterau/effect-richtext": minor
---

`/Html` serializes and parses HTML without a DOM. `Html.makeDocument()` returns a small built-in `Document` (an HTML parser, the standard's HTML serialization and CSS selector matching), and `toHTML`, `fromHTML` and `HtmlEnvironment.layerGlobal` fall back to it where there is no global `document`, so they run in Cloudflare Workers, Node and Deno without linkedom or happy-dom. `HtmlEnvironment.layerStandalone` provides one. `MissingDocumentError` is no longer raised and is deprecated.
