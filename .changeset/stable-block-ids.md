---
"@thomasfosterau/effect-richtext": minor
---

Add `/BlockId`: stable block ids that survive edits, splits, joins, copies and pastes, so links can point at a block. `withBlockIds` adds an `id` attribute to a schema's block nodes (rendered as an HTML `id` and parsed back), `blockIdPlugin` keeps ids present and unique as a document is edited, and `find`, `ids`, `duplicates`, `assign`, `UniqueBlockIds` and `migrate` look ids up, check them and fill them into stored documents. `markdownNodes` and `fromMarkdownMarkers` write and read ids as `^id` markers at the end of paragraphs and headings.
