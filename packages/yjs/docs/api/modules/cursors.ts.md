---
title: cursors.ts
nav_order: 3
parent: Modules
---

## cursors.ts overview

---

## Exports Grouped by Category

- [models](#models)
  - [CursorUser](#cursoruser)
  - [CursorUser (type alias)](#cursoruser-type-alias)
  - [CursorsOptions (interface)](#cursorsoptions-interface)
- [plugins](#plugins)
  - [cursors](#cursors)

---

# models

## CursorUser

Who a cursor belongs to. Set yours with
`awareness.setLocalStateField("user", { name, color })`.

**Signature**

```ts
declare const CursorUser: Schema.Struct<{ readonly name: Schema.String; readonly color: Schema.String }>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/cursors.ts#L19)

Since v0.1.0

## CursorUser (type alias)

**Signature**

```ts
type CursorUser = typeof CursorUser.Type
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/cursors.ts#L29)

Since v0.1.0

## CursorsOptions (interface)

Options for `cursors`.

**Signature**

```ts
export interface CursorsOptions {
  /**
   * The awareness field that holds each client's selection. Give each
   * editor its own when a page has several on one `Y.Doc`. Defaults to
   * `cursor`.
   */
  readonly field?: string

  /** Makes the element drawn at a cursor. Defaults to a caret with the user's name. */
  readonly cursor?: (user: CursorUser, clientId: number) => HTMLElement

  /** The attributes of selected text. Defaults to the user's colour behind it. */
  readonly selection?: (user: CursorUser, clientId: number) => DecorationAttrs
}
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/cursors.ts#L37)

Since v0.1.0

# plugins

## cursors

A plugin that shows where the other clients' cursors and selections are,
and tells them where this editor's is while it has the focus. It needs
`sync`.

The cursors have the class `ProseMirror-yjs-cursor` and selections
`ProseMirror-yjs-selection`; style them as the package's README shows.

**Signature**

```ts
declare const cursors: (awareness: Awareness, options?: CursorsOptions) => Plugin<DecorationSet>
```

[Source](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs/src/cursors.ts#L111)

Since v0.1.0
