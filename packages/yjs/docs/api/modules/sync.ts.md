---
title: sync.ts
nav_order: 7
parent: Modules
---

## sync.ts overview

---

## Exports Grouped by Category

- [plugins](#plugins)
  - [sync](#sync)

---

# plugins

## sync

A plugin that keeps the editor's document and a shared fragment the same:
local changes are written to the fragment, and changes to the fragment, by
anyone else, shown in the editor.

The fragment is the source of truth. When the view is made, its document
is replaced with the fragment's, so load the fragment (from a provider, or
with `toFragment`) rather than giving the state a document. Content that
doesn't fit the schema, as concurrent changes can leave, is deleted from
the fragment, so clients that share one should share a schema.

Throws a `YjsError` when the fragment isn't part of a `Y.Doc`.

**Example**

```ts
import * as assert from "node:assert"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import * as Y from "yjs"

const doc = new Y.Doc()
const state = EditorState.createUnsafe({
  schema,
  plugins: [Yjs.sync(doc.getXmlFragment("prosemirror")), Yjs.undo()]
})
assert.strictEqual(state.plugins.length, 2)
```

**Signature**

```ts
declare const sync: (fragment: Y.XmlFragment) => Plugin<SyncState>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/sync.ts#L38)

Since v0.1.0
