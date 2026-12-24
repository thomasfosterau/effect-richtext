---
title: convert.ts
nav_order: 2
parent: Modules
---

## convert.ts overview

---

## Exports Grouped by Category

- [conversion](#conversion)
  - [defaultField](#defaultfield)
  - [fromFragment](#fromfragment)
  - [fromYDoc](#fromydoc)
  - [toFragment](#tofragment)
  - [toYDoc](#toydoc)

---

# conversion

## defaultField

The name of the fragment that holds a document, unless another is given:
`prosemirror`, as in y-prosemirror.

**Signature**

```ts
declare const defaultField: "prosemirror"
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/convert.ts#L15)

Since v0.1.0

## fromFragment

Read a document from a fragment, failing when its content doesn't fit the
schema. What the schema requires at the start or end of the document but
the fragment lacks is added, so an empty fragment is an empty document.

Links and images keep the URLs other clients gave them. To refuse unsafe
ones, decode the result's JSON with `DocFromJSON`.

**Signature**

```ts
declare const fromFragment: <Sc extends AnySchema>(
  schema: Sc,
  fragment: Y.XmlFragment
) => Effect.Effect<Node<Sc>, YjsError>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/convert.ts#L76)

Since v0.1.0

## fromYDoc

Read a document from a `Y.Doc`; see `fromFragment`.

**Signature**

```ts
declare const fromYDoc: <Sc extends AnySchema>(
  schema: Sc,
  ydoc: Y.Doc,
  field?: string
) => Effect.Effect<Node<Sc>, YjsError>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/convert.ts#L100)

Since v0.1.0

## toFragment

Write a document's content into a fragment, which is made when none is
given. Of a fragment that has content, only what differs is changed.

A fragment has no attributes, so the document node's own are not kept.

**Signature**

```ts
declare const toFragment: (doc: Node<any>, fragment?: Y.XmlFragment) => Y.XmlFragment
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/convert.ts#L26)

Since v0.1.0

## toYDoc

A new `Y.Doc` that holds a document.

Make one only once for each shared document: Yjs takes two made from the
same document for different content, and keeps both.

**Example**

```ts
import * as assert from "node:assert"
import * as Effect from "effect/Effect"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

const doc = schema.nodeUnsafe("doc", undefined, [
  schema.nodeUnsafe("paragraph", undefined, [schema.textUnsafe("Hello")])
])
const read = Effect.runSync(Yjs.fromYDoc(schema, Yjs.toYDoc(doc)))
assert.ok(read.eq(doc))
```

**Signature**

```ts
declare const toYDoc: (doc: Node<any>, field?: string) => Y.Doc
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/convert.ts#L55)

Since v0.1.0
