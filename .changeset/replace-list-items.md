---
"@thomasfosterau/effect-richtext": patch
---

Fix `replace` and `delete` throwing "doesn't fit in" for a range that ends in a node its parent can't start with, such as a code block after the first paragraph of a list item.
