// After y-prosemirror's cursor plugin (MIT, Kevin Jahns)
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { type EditorState, Plugin, PluginKey } from "@thomasfosterau/effect-richtext/State"
import { Decoration, type DecorationAttrs, DecorationSet, type EditorView } from "@thomasfosterau/effect-richtext/View"
import type { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"
import { bindingOf, syncKey } from "./binding.ts"
import { toAbsolute, toRelative } from "./positions.ts"

/**
 * Who a cursor belongs to. Set yours with
 * `awareness.setLocalStateField("user", { name, color })`.
 *
 * @since 0.1.0
 * @category models
 */
export const CursorUser = Schema.Struct({
  name: Schema.String,
  /** A six-digit hexadecimal colour, such as `#30bced`. */
  color: Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/))
})

/**
 * @since 0.1.0
 * @category models
 */
export type CursorUser = typeof CursorUser.Type

/**
 * Options for `cursors`.
 *
 * @since 0.1.0
 * @category models
 */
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

const defaultColor = "#ffa500"

const defaultCursor = (user: CursorUser): HTMLElement => {
  const cursor = document.createElement("span")
  cursor.className = "ProseMirror-yjs-cursor"
  cursor.style.borderColor = user.color
  const label = document.createElement("div")
  label.style.backgroundColor = user.color
  label.textContent = user.name
  // Word joiners keep the line from breaking at the cursor.
  cursor.append("\u2060", label, "\u2060")
  return cursor
}

const defaultSelection = (user: CursorUser): DecorationAttrs => ({
  class: "ProseMirror-yjs-selection",
  style: `background-color: ${user.color}70`
})

const Id = Schema.optionalKey(Schema.NullOr(Schema.Struct({ client: Schema.Int, clock: Schema.Int })))
const Position = Schema.Struct({
  type: Id,
  item: Id,
  tname: Schema.optionalKey(Schema.NullOr(Schema.String)),
  assoc: Schema.optionalKey(Schema.Finite)
}).check(Schema.makeFilter(({ type, item, tname }) => type != null || item != null || tname != null))

// What the other clients send, so checked before it is used.
const decodeCursor = Schema.decodeUnknownOption(Schema.Struct({ anchor: Position, head: Position }))
const decodeUser = Schema.decodeUnknownOption(CursorUser)
const decodeName = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }))

const userOf = (user: unknown, clientId: number): CursorUser =>
  Option.getOrElse(decodeUser(user), () => ({
    name: Option.match(decodeName(user), { onNone: () => `User ${clientId}`, onSome: ({ name }) => name }),
    color: defaultColor
  }))

const absolute = (state: EditorState<any, any, any>, position: typeof Position.Type): Option.Option<number> => {
  const { fragment, mapping } = bindingOf(state)
  return Option.filter(
    toAbsolute(fragment, Y.createRelativePositionFromJSON(position), mapping),
    (pos) => pos <= state.doc.content.size
  )
}

const cursorsKey = new PluginKey<DecorationSet>("yjsCursors")

/**
 * A plugin that shows where the other clients' cursors and selections are,
 * and tells them where this editor's is while it has the focus. It needs
 * `sync`.
 *
 * The cursors have the class `ProseMirror-yjs-cursor` and selections
 * `ProseMirror-yjs-selection`; style them as the package's README shows.
 *
 * @since 0.1.0
 * @category plugins
 */
export const cursors = (awareness: Awareness, options: CursorsOptions = {}): Plugin<DecorationSet> => {
  const field = options.field ?? "cursor"
  const makeCursor = options.cursor ?? defaultCursor
  const makeSelection = options.selection ?? defaultSelection

  const decorationsOf = (
    state: EditorState<any, any, any>,
    clientId: number,
    shared: { readonly [field: string]: unknown }
  ): ReadonlyArray<Decoration> =>
    Option.match(
      Option.flatMap(decodeCursor(shared[field]), (cursor) =>
        Option.all({ anchor: absolute(state, cursor.anchor), head: absolute(state, cursor.head) })
      ),
      {
        onNone: () => [],
        onSome: ({ anchor, head }) => {
          const user = userOf(shared.user, clientId)
          return [
            Decoration.widget(head, () => makeCursor(user, clientId), {
              // The view reuses a widget's element for as long as its key is the same.
              key: `${clientId} ${user.color} ${user.name}`,
              side: 10
            }),
            Decoration.inline(Math.min(anchor, head), Math.max(anchor, head), makeSelection(user, clientId), {
              inclusiveEnd: true,
              inclusiveStart: false
            })
          ]
        }
      }
    )

  const draw = (state: EditorState<any, any, any>): DecorationSet =>
    DecorationSet.create(
      state.doc,
      Array.flatMap(Array.fromIterable(awareness.getStates()), ([clientId, shared]) =>
        clientId === awareness.clientID ? [] : decorationsOf(state, clientId, shared)
      )
    )

  const publish = (view: EditorView<any, any, any>): void => {
    const { fragment, mapping } = bindingOf(view.state)
    const current = decodeCursor(awareness.getLocalState()?.[field])
    if (!view.hasFocus()) {
      // Another editor's cursor, under the same field, isn't this one's to clear.
      const isOwn = Option.exists(current, ({ anchor }) => Option.isSome(absolute(view.state, anchor)))
      if (isOwn) awareness.setLocalStateField(field, null)
      return
    }
    const { anchor, head } = view.state.selection
    const next = { anchor: toRelative(fragment, anchor, mapping), head: toRelative(fragment, head, mapping) }
    const unchanged = Option.exists(
      current,
      (cursor) =>
        Y.compareRelativePositions(Y.createRelativePositionFromJSON(cursor.anchor), next.anchor) &&
        Y.compareRelativePositions(Y.createRelativePositionFromJSON(cursor.head), next.head)
    )
    if (unchanged) return
    awareness.setLocalStateField(field, {
      anchor: Y.relativePositionToJSON(next.anchor),
      head: Y.relativePositionToJSON(next.head)
    })
  }

  return new Plugin<DecorationSet>({
    key: cursorsKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, value, _, state) =>
        Option.isSome(tr.getMeta(syncKey)) || Option.isSome(tr.getMeta(cursorsKey))
          ? draw(state)
          : value.map(tr.mapping, tr.doc)
    },
    props: {
      decorations: (state) => Option.getOrElse(cursorsKey.getState(state), () => DecorationSet.empty)
    },
    view: (view) => {
      const redraw = () => view.dispatchUnsafe(view.state.tr.setMeta(cursorsKey, true))
      const onChange = (change: Record<"added" | "updated" | "removed", ReadonlyArray<number>>) => {
        const ids = [...change.added, ...change.updated, ...change.removed]
        if (ids.some((id) => id !== awareness.clientID)) redraw()
      }
      const onFocus = () => publish(view)
      awareness.on("change", onChange)
      view.dom.addEventListener("focusin", onFocus)
      view.dom.addEventListener("focusout", onFocus)
      bindingOf(view.state)
      if (awareness.getStates().size > 1) redraw()
      return {
        update: onFocus,
        destroy: () => {
          view.dom.removeEventListener("focusin", onFocus)
          view.dom.removeEventListener("focusout", onFocus)
          awareness.off("change", onChange)
          awareness.setLocalStateField(field, null)
        }
      }
    }
  })
}
