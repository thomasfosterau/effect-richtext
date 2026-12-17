---
"@thomasfosterau/effect-richtext": minor
---

Add `/UrlPolicy`, and apply `UrlPolicy.safe` by default to the links and images (any node or mark that plays `Role.link` or `Role.image`) in documents from `DocFromJSON`, `Html.fromHTML` / `parse` / `parseSlice`, `MarkdownParser` and the view's clipboard, and in `Html.toHTML` / `serialize` output. `safe` admits relative URLs, `http:`, `https:`, `mailto:` and `tel:` in links, plus `data:` in images. A refused link mark is dropped (its text kept) and a refused link or image node removed; `DocFromJSON(schema, { onDisallowed: "fail" })` fails instead.

This changes behaviour: a document with, say, an `ftp:` link now loses that link on load and on output. Pass `urlPolicy: UrlPolicy.make({ schemes: [...] })` (or `clipboardUrlPolicy` on the view, or a fourth `MarkdownParser` argument) to widen it, or `UrlPolicy.unrestricted` for the old behaviour. The Markdown schema's `link` mark and `image` node now play `Role.link` and `Role.image`.
