---
"@thomasfosterau/effect-richtext": minor
---

Add roles and typed groups to `/Model`.

- `Role`: a role is a named contract with a typed view, such as `Role.link` (`{ href, title }`). A node or mark spec plays roles through `roles: [Role.play(role, { get, set })]`, and a role can extend another (`Role.extend`). Generic code reads types through the roles they play (`Role.get`, `Role.plays`, `Role.typesOf`, `Role.find`) and creates them (`Role.primary`, `Role.build`). It never names a type. `SchemaBasic`'s nodes and marks play the core roles (`paragraph`, `heading`, `link`, `strong`, …).
- `/Extensions`: `defineNodeRoles` and `defineMarkRoles` add roles to a type that another extension defines.
- Typed groups: `NodeGroupNames` / `MarkGroupNames`, `schema.groups` / `schema.markGroups`, and `isInGroup` on nodes, node types and mark types. `isInGroup` now narrows to the group's types and rejects names that aren't groups of the schema.
