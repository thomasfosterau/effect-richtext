---
title: undo.ts
nav_order: 8
parent: Modules
---

## undo.ts overview

---

## Exports Grouped by Category

- [commands](#commands)
  - [redoCommand](#redocommand)
  - [undoCommand](#undocommand)
- [models](#models)
  - [UndoOptions (interface)](#undooptions-interface)
- [plugins](#plugins)
  - [undo](#undo)
- [queries](#queries)
  - [redoDepth](#redodepth)
  - [undoDepth](#undodepth)

---

# commands

## redoCommand

Redo this editor's last undone change.

**Signature**

```ts
declare const redoCommand: Command
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L133)

Since v0.1.0

## undoCommand

Undo this editor's last change, leaving everyone else's.

**Signature**

```ts
declare const undoCommand: Command
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L122)

Since v0.1.0

# models

## UndoOptions (interface)

Options for `undo`.

**Signature**

```ts
export interface UndoOptions {
  /** Changes made within this many milliseconds of each other are undone together. Defaults to 500. */
  readonly captureTimeout?: number

  /**
   * Origins, besides this editor, whose Yjs transactions are undone too,
   * such as that of a toolbar that changes the `Y.Doc` itself.
   */
  readonly trackedOrigins?: ReadonlyArray<unknown>

  /**
   * Node types that undoing their insertion leaves in place while they have
   * content, which someone else may have added. Defaults to `paragraph`.
   */
  readonly protectedNodes?: ReadonlyArray<string>
}
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L14)

Since v0.1.0

# plugins

## undo

A plugin that undoes and redoes this editor's changes, and nobody else's,
with `undoCommand` and `redoCommand`. Use it instead of `/History`, which
would undo everyone's. It needs `sync`.

**Signature**

```ts
declare const undo: (options?: UndoOptions) => Plugin<UndoState>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L67)

Since v0.1.0

# queries

## redoDepth

How many changes `redoCommand` can redo.

**Signature**

```ts
declare const redoDepth: (state: EditorState<any, any, any>) => number
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L153)

Since v0.1.0

## undoDepth

How many changes `undoCommand` can undo.

**Signature**

```ts
declare const undoDepth: (state: EditorState<any, any, any>) => number
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/undo.ts#L144)

Since v0.1.0
