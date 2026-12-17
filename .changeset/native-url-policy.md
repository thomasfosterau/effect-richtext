---
"@thomasfosterau/effect-richtext": minor
---

`Native.renderJSON` applies the URL policy to role views: an unsafe link `href` or image `src` (such as `javascript:` or `file:`) becomes `null`. Pass `{ urlPolicy }` to change it; it defaults to `UrlPolicy.safe`. The Kotlin, Swift and .NET renderers gain a `UrlPolicy` and render a link outside it as plain text and an image outside it as its alt text.
