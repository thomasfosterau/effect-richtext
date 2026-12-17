---
"@thomasfosterau/effect-richtext": minor
---

The Markdown schema is now built from `SchemaBasic`'s and `SchemaList`'s specs, so its nodes and marks play the shared roles (`Native.renderJSON` and role-based serializers now see its headings, links, lists and the rest; a code block's language is the first word of its info string). `makeSchema({ link, image })`, `makeNodes` and `makeMarks` build one with its own link and image URL policies. Its blockquote is now `defining`, like `SchemaBasic`'s.

Heading `level` in `SchemaBasic` and the Markdown schema must now be an integer from 1 to 6. A stored document with another level no longer loads: clamp the level in your next document version's migration step. `compat/schema-basic` is unchanged.
