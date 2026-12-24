---
"@thomasfosterau/effect-richtext": minor
---

New `/Mdast` and `/Hast` modules convert documents to and from the syntax trees of the unified ecosystem, so that remark and rehype plugins can work on them. `Mdast.codec(schema)` is a `Schema` between a document and an mdast tree, for CommonMark and GitHub Flavored Markdown on any schema whose types play the matching roles, with typed handlers to replace or add node types. `Hast.fromDoc` renders a document as a hast tree through its schema's `toDOM`, and `Hast.toDoc` reads one through its parse rules. Neither needs a unified package or a DOM.
