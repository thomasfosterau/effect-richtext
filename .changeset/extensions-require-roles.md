---
"@thomasfosterau/effect-richtext": minor
---

`/Extensions` adds `requireRoles(roles, extension)`, which declares the roles an extension needs. `createEditor` and `createEditorUnsafe` reject at compile time an extension whose schema plays none of the types for a required role, and fail with `SchemaDefinitionError("Missing role: …")` at runtime when the check was widened away.
