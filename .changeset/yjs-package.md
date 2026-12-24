---
"@thomasfosterau/effect-richtext-yjs": minor
---

New package: collaborative editing over Yjs. `connect` syncs an editor with a `Y.Doc`, draws everyone's cursors and undoes only this editor's changes, until its scope closes; the plugins behind it are `sync`, `cursors` and `undo`. `toYDoc`, `toFragment`, `fromYDoc` and `fromFragment` convert documents, in y-prosemirror's format, and `YjsDocument` is a service for the shared document.
