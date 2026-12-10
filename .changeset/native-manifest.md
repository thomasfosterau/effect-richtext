---
"@thomasfosterau/effect-richtext": minor
---

Add `/Native`, for renderers and editors in Swift, Kotlin or C#: `manifest(schema)` describes a schema as JSON (content expressions compiled to automata, mark rules, node flags, attributes and roles, with `SchemaManifest` as its Effect Schema), and `renderJSON(node)` writes a document's JSON with each node's and mark's role views under `roles`, `Option` fields as their value or null. Add `Role.bulletList`, `Role.orderedList` (`start`) and `Role.listItem` to the core catalog; `SchemaList`'s nodes play them.
