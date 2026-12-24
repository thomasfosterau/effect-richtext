# @thomasfosterau/effect-richtext-yjs

Collaborative editing for [`@thomasfosterau/effect-richtext`](https://github.com/thomasfosterau/effect-richtext) over [Yjs](https://docs.yjs.dev). It syncs an editor with a `Y.Doc`, shows everyone's cursors, and undoes only your own changes. Bring any Yjs provider (y-websocket, y-webrtc, Hocuspocus, or your own).

To order changes through your own server instead of merging them with a CRDT, use the core package's `/Collab`.

> [!CAUTION]
> Experimental and pre-1.0. The API may change between minor versions.

## Install

```sh
pnpm add @thomasfosterau/effect-richtext-yjs @thomasfosterau/effect-richtext effect yjs y-protocols
```

## Usage

```ts
import { Effect } from "effect"
import { baseKeymap } from "@thomasfosterau/effect-richtext/Commands"
import { keymap } from "@thomasfosterau/effect-richtext/Keymap"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import { WebsocketProvider } from "y-websocket"

const edit = Effect.fn("edit")(function* (place: HTMLElement) {
  const { awareness, doc } = yield* Yjs.YjsDocument
  yield* Effect.acquireRelease(
    Effect.sync(() => new WebsocketProvider("wss://example.com", "room", doc, { awareness })),
    (provider) => Effect.sync(() => provider.destroy())
  )
  awareness.setLocalStateField("user", { name: "Ada", color: "#30bced" })

  const state = yield* EditorState.create({
    schema,
    plugins: [
      keymap({ "Mod-z": Yjs.undoCommand, "Mod-y": Yjs.redoCommand, "Mod-Shift-z": Yjs.redoCommand }),
      keymap(baseKeymap)
    ]
  })
  const view = yield* EditorView.make(place, { state })
  yield* Yjs.connect(view, { awareness, doc })
})

// Everything is taken down when the scope closes.
Effect.runFork(
  Effect.scoped(Effect.andThen(edit(document.body), Effect.never)).pipe(Effect.provide(Yjs.YjsDocument.layer()))
)
```

`connect` adds three plugins, which you can also put in a state yourself:

- `sync(fragment)` keeps the document and a `Y.XmlFragment` the same. The fragment is the source of truth: it replaces the document the state had.
- `cursors(awareness)` shares the selection and draws everyone else's. Colours are six-digit hexadecimal.
- `undo()` is behind `undoCommand` and `redoCommand`. Don't use `/History` as well, which would undo everyone's changes.

## Existing documents

`toYDoc` and `toFragment` write a document into Yjs's types, and `fromYDoc` and `fromFragment` read it back. Seed each shared document once, usually on the server: Yjs takes two copies made separately for different content, and keeps both.

The format is y-prosemirror's, so documents and clients that use it work with this package where node and mark names agree. Things to know:

- Give clients that share a document the same schema. Content that doesn't fit an editor's schema is deleted from the shared document, as y-prosemirror does. Marks it doesn't know are kept, but not shown.
- The attributes of the document node itself aren't shared.
- What a plugin appends to someone else's change (`appendTransaction`) is shared with your next change, so that clients don't each add it.
- Links and images keep the URLs other clients gave them. Check them where they are used if your clients aren't trusted.

## Styling cursors

```css
.ProseMirror-yjs-cursor {
  position: relative;
  margin: 0 -1px;
  border-left: 1px solid;
  border-right: 1px solid;
  word-break: normal;
  pointer-events: none;
}
.ProseMirror-yjs-cursor > div {
  position: absolute;
  top: -1.1em;
  left: -1px;
  padding: 0 3px;
  color: white;
  font: 600 12px/1.2 sans-serif;
  white-space: nowrap;
  user-select: none;
}
```

## Svelte

With the core package's `/Svelte` bindings, connect the view in an effect:

```svelte
<script lang="ts">
  import { Effect, Option } from "effect"
  import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

  const { editor, shared } = $props() // an `Editor`, and `{ doc, awareness }`
  const view = $derived(editor.view)

  $effect(() => {
    if (Option.isNone(view)) return
    const disconnect = Effect.runCallback(
      Effect.scoped(Effect.andThen(Yjs.connect(view.value, shared), Effect.never))
    )
    return () => disconnect()
  })
</script>

<div {@attach editor.attach}></div>
```

## License

MIT; portions derived from y-prosemirror, © Kevin Jahns. See [LICENSE.md](https://github.com/thomasfosterau/effect-richtext/blob/trunk/packages/yjs/LICENSE.md).
