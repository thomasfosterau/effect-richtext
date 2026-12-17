---
"@thomasfosterau/effect-richtext": minor
---

`FlatList`: indent, dedent and splitting a list for a block node selection no longer need the `list` spec to give `kind` a default, so a schema can require every stored list to name its kind. A list node these commands add takes the `kind` (and `splittable` attributes) of the closest list around it, instead of the spec's defaults: when dedenting an item out of an ordered list wraps the blocks that followed it in a new list, that list is ordered, not a bullet list.

`FlatList` adds `createSafariInputMethodWorkaroundPlugin` (ported from prosemirror-safari-ime-span), which `createListPlugins` now includes: it keeps Safari's IME from losing text composed at the start of an empty list item. `createListRenderingPlugin` now moves a selection read from the DOM out of a collapsed list's hidden content.

`EditorView` gains prosemirror-view's `adjustSelectionFromDOM` prop, which checks and can adjust a selection read from the DOM; the `compat/view` facade passes it through.
