---
"@thomasfosterau/effect-richtext": patch
---

Markdown round-trips more documents and runs in linear time.

- The serializer escapes entity references (`&amp;`), autolinks and tags (`<…`), `N)` list markers, a paragraph's leading whitespace (as `&#32;`), and line-start text after a hard break.
- Two adjacent lists of the same kind are written with different markers (`*` / `+`, `.` / `)`), so they stay two lists.
- Inline code that starts and ends with a space keeps both spaces.
- `defaultRoleSerializers` covers the `bulletList`, `orderedList`, `listItem` and `mention` roles.
- The parser keeps an image's whole alt text and an ordered list that starts at 0.
- Serializing and parsing long documents no longer take quadratic time: the serializer's output is kept in chunks, and the parser and the hard-break serializers no longer copy the rest of a stream or a paragraph at each list or break.
- A line that is only `+`, and a heading's trailing `#` run (which would close the heading), are escaped; so is an `!` before a link when a backslash precedes it.
