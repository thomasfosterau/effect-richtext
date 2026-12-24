---
title: document.ts
nav_order: 4
parent: Modules
---

## document.ts overview

---

## Exports Grouped by Category

- [constructors](#constructors)
  - [makeDocument](#makedocument)
- [models](#models)
  - [DocumentOptions (type alias)](#documentoptions-type-alias)
  - [SharedDocument (interface)](#shareddocument-interface)
- [services](#services)
  - [YjsDocument (class)](#yjsdocument-class)

---

# constructors

## makeDocument

Make a `Y.Doc` and its awareness, destroyed when the scope closes.

**Signature**

```ts
declare const makeDocument: (options?: DocumentOptions) => Effect.Effect<SharedDocument, never, Scope.Scope>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/document.ts#L33)

Since v0.1.0

# models

## DocumentOptions (type alias)

Yjs's options for a `Y.Doc`.

**Signature**

```ts
type DocumentOptions = NonNullable<ConstructorParameters<typeof Y.Doc>[0]>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/document.ts#L25)

Since v0.1.0

## SharedDocument (interface)

A shared document, and who is in it.

**Signature**

```ts
export interface SharedDocument {
  readonly doc: Y.Doc
  readonly awareness: Awareness
}
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/document.ts#L14)

Since v0.1.0

# services

## YjsDocument (class)

A shared document, as a service. A provider (y-websocket, y-webrtc,
Hocuspocus, or your own) connects its `doc` and `awareness` to the other
clients, and `connect` to an editor.

**Example**

```ts
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

// Relays updates to another document, as a provider would over a network.
const Provider = Layer.effectDiscard(
  Effect.gen(function* () {
    const { doc } = yield* Yjs.YjsDocument
    const relay = (update: Uint8Array) => void update
    yield* Effect.acquireRelease(
      Effect.sync(() => doc.on("update", relay)),
      () => Effect.sync(() => doc.off("update", relay))
    )
  })
)

const live = Layer.provideMerge(Provider, Yjs.YjsDocument.layer())
Effect.runSync(Effect.scoped(Layer.build(live)))
```

**Signature**

```ts
declare class YjsDocument
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/document.ts#L73)

Since v0.1.0
