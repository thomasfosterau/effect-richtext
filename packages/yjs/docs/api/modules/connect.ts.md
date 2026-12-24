---
title: connect.ts
nav_order: 1
parent: Modules
---

## connect.ts overview

---

## Exports Grouped by Category

- [models](#models)
  - [ConnectOptions (interface)](#connectoptions-interface)
- [syncing](#syncing)
  - [connect](#connect)

---

# models

## ConnectOptions (interface)

Options for `connect`.

**Signature**

```ts
export interface ConnectOptions {
  readonly doc: Y.Doc

  /** Where cursors are shared. Without it there are none. */
  readonly awareness?: Awareness

  /** The name of the fragment that holds the document. Defaults to `prosemirror`. */
  readonly field?: string

  readonly cursors?: CursorsOptions
  readonly undo?: UndoOptions
}
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/connect.ts#L18)

Since v0.1.0

# syncing

## connect

Edit a shared document in a view until the scope closes: adds the `sync`,
`cursors` and `undo` plugins to the view's state, and takes them out
again. The view then keeps the document it has. Closing the scope doesn't
destroy the `Y.Doc`, which `YjsDocument` or whoever made it does.

Bind `undoCommand` and `redoCommand` to keys in the state's keymap.

**Signature**

```ts
declare const connect: (
  view: EditorView<any, any, any>,
  options: ConnectOptions
) => Effect.Effect<void, never, Scope.Scope>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/connect.ts#L42)

Since v0.1.0
