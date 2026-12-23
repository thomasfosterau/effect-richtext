---
"@thomasfosterau/effect-richtext": minor
---

New `/Collab` module: a port of prosemirror-collab (`collab`, `sendableSteps`, `receiveTransaction`, `getVersion`), a `CollabAuthority` service with an in-memory layer, a schema for the messages a transport carries, and `connect`, which keeps an editor in sync with an authority. `compat/collab` offers prosemirror-collab's own API.
