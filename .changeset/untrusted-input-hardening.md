---
"@thomasfosterau/effect-richtext": minor
---

Harden the stock schemas and the built-in HTML parser against untrusted content.

- The stock `link` and `image` specs (`SchemaBasic`, `compat/schema-basic` and the Markdown schema) check URLs with the new `Model.isSafeUrl`. A link's `href` must be relative or `http:`, `https:` or `mailto:` (`Model.linkUrlSchemes`). An image's `src` must be relative or `http:`, `https:` or `data:` (`Model.imageUrlSchemes`). A URL outside the policy is not parsed from HTML and not rendered, so `javascript:` links in pasted HTML or stored documents no longer reach `Html.toHTML` or the view. To admit other schemes, use `SchemaBasic.linkSpec({ allowedSchemes })` and `SchemaBasic.imageSpec({ allowedSchemes })`.
- The Markdown serializer escapes `\`, `<` and `>` in link and image destinations and percent-encodes spaces and control characters, and writes an autolink only for a URL that can't break out of `<…>`.
- The built-in HTML parser (`Html.makeDocument`) runs in linear time on hostile input: repeated attributes are dropped in one pass, an element keeps at most 1024 attributes, and nesting stops at 512 levels, after which elements become siblings as in browsers. `makeDocument({ maxAttributes, maxDepth })` changes the limits. The DOM parser trims trailing whitespace without a backtracking regex.
- Table cells' `colspan` and `rowspan` are now whole numbers from 1 to 1000 (`tableNodes({ maxCellSpan })`, `Tables.defaultMaxCellSpan`). Breaking: a stored document with a larger or fractional span no longer validates. A span outside the range in parsed HTML is read as 1.
