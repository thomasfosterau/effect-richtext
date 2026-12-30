---
"@thomasfosterau/effect-richtext": patch
---

`/HtmlParser` needs `@thomasfosterau/effect-xml` 0.8.2 or later. With 0.8.0 it moved the items of a definition list inside another, as in `<dl><dd><dl><dt>a</dt></dl></dd></dl>`, into the outer list.
