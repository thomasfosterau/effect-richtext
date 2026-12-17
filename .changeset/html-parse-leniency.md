---
"@thomasfosterau/effect-richtext": patch
---

Parsing and validation fixes.

- HTML parsing reads integer attributes (`<ol start>`, a cell's `colspan` and `rowspan`) as browsers do, taking leading digits and falling back to the default, instead of failing the whole parse on a value like `start="x"`.
- The standalone HTML parser ends `<!-->` and `<!--->` as empty comments instead of swallowing the text up to the next `-->`.
- `ResolvedPos.blockRange` applies its predicate when `other` is before the position.
- `DocJSONSchema` / `NodeJSONSchemaOf` say where content fails its content expression (`list_item can't hold blockquote here; expected paragraph`, at the child's path) and which marks broke a mark set, instead of `Expected <filter>`.
