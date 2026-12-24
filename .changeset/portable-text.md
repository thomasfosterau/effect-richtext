---
"@thomasfosterau/effect-richtext": minor
---

New `/PortableText` and `/EffectMarkdown` modules convert documents to and from two more JSON formats. `PortableText.codec(schema)` is a `Schema` between a document and Portable Text, with its styles, lists, decorators, link annotations and common objects matched by role, and options for your own, including custom blocks that hold content. `EffectMarkdown.codec(schema)` is one between a document and the encoded form of `effect/ui/html`'s `Markdown.Document`, with a codec for each island. Both fail with the path of anything they can't convert, and neither needs another package.

`Mdast.codec`'s handlers for marks are now given the same state as those for nodes.
