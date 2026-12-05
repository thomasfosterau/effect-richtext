---
"@thomasfosterau/effect-richtext": patch
---

`compat/model`: `DOMSerializer.renderSpec` declares `dom: HTMLElement`, as prosemirror-model does, so code written against ProseMirror compiles against the facade.
