---
"@thomasfosterau/effect-richtext": patch
---

Svelte: `Editor` keeps `editor.state` up to date after `editor.setProps({ plugins })`. It now follows the view with `view.subscribe` instead of a plugin that a new plugin list replaced.
