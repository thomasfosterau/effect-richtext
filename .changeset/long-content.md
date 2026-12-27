---
"@thomasfosterau/effect-richtext": patch
---

`DocJSONSchema` and `NodeJSONSchemaOf` accept a node with thousands of children. Checking its content expression recursed once per child, so a long document overflowed the stack and the check threw.
