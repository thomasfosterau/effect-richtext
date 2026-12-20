---
"@thomasfosterau/effect-richtext": patch
---

Restrict `data:` URLs admitted by URL policies and the stock image schemas to PNG, JPEG, GIF, WebP and AVIF raster images. Reject standalone DOM comment data that could break out of HTML comment serialization, including `--`, leading `>` or `->`, and trailing `-`.
