---
"@thomasfosterau/effect-richtext": patch
---

The Markdown serializer no longer lets a value end the construct it is written in, which could let raw HTML through. In link and image titles and code block info strings, backslashes and character references are escaped, and line breaks (and backticks in an info string) are written as references, so these read back as they were. A line break in inline code is written as a space, which is how Markdown reads it, and a carriage return in text counts as a line break.
