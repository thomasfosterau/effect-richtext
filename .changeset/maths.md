---
"@thomasfosterau/effect-richtext": minor
---

Add `/Maths`: maths stored as a typed AST (`MathNode`), parsed from TeX and printed back, rendered as MathML with a TeX annotation, and read back from MathML. It adds `math_inline` and `math_block` nodes, Markdown `$…$` and `$$…$$` support for markdown-it and the serializer, input rules, a node view that edits the TeX in place, and `defineMaths()` for `/Extensions`.
