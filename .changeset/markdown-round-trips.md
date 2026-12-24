---
"@thomasfosterau/effect-richtext": patch
---

The Markdown serializers no longer write some documents as text that reads back differently:

- emphasis that touches both other emphasis and a letter, as in `**b***c*d`, no longer loses its marks;
- a quote, code block or heading in an item of a tight list follows without a blank line, which made the list loose;
- lists that hold nothing but each other no longer read as a horizontal rule, nor a line of `=` after a hard break as a heading;
- `_` beside another `_` is escaped unless the run is within a word;
- control characters are written as they are, since a reference to one reads as U+FFFD.
