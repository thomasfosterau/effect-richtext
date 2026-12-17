---
"@thomasfosterau/effect-richtext": patch
---

Reject element and attribute names that would change the structure of serialized HTML. `DOMSerializer.renderSpec` (and so `Html.toHTML`) fails with a `DOMSpecError` for a `toDOM` tag or attribute name that is empty or contains whitespace, `/`, `>`, `"`, `'`, `=` or `<`, and the built-in DOM (`Html.makeDocument`) throws an `InvalidCharacterError` from `createElement`, `createElementNS`, `setAttribute` and `setAttributeNS` for such a name, as browsers do, instead of writing it into the HTML verbatim. Parsing HTML is unchanged.
