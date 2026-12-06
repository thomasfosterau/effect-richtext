---
"@thomasfosterau/effect-richtext": minor
---

The Markdown serializer can serialize node and mark types by the roles they play.

- `MarkdownSerializerOptions.roles` takes entries built with `nodeRole` and `markRole`. A type with no entry of its own by name is serialized by the entry for the first role it plays.
- `defaultMarkdownSerializer` falls back on `defaultRoleSerializers`, so a schema whose types play the core roles serializes whatever it names them. A node that plays `Role.link` (a note link, say) is written as `[title](href)`.
- Nodes that play `Role.hardBreak` count as hard breaks, beside `hardBreakNodeName`.
