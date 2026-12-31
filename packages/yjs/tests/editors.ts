// Editors of one shared document, each with its own `Y.Doc`, joined by an
// in-memory relay that can hold updates back.
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import type { AnySchema, Node } from "@thomasfosterau/effect-richtext/Model"
import { type Command, EditorState, type Plugin, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import { applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness"
import * as Y from "yjs"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

export interface Peer {
  readonly shared: Yjs.SharedDocument
  readonly fragment: Y.XmlFragment
  readonly view: EditorView<any>
  readonly type: (text: string, at?: number) => void
  readonly run: (command: Command) => boolean
}

export interface Options {
  readonly doc?: Node<any>
  readonly schema?: AnySchema
  readonly plugins?: (shared: Yjs.SharedDocument) => ReadonlyArray<Plugin<any, any>>
}

const run = (view: EditorView<any>, command: Command): boolean =>
  Effect.runSync(command(view.state, view.dispatch, view))

export const makeEditors = Effect.fn("makeEditors")(function* (count: number, options: Options = {}) {
  let held = false
  const queues = Array.makeBy(count, () => new globalThis.Array<() => void>())
  const relay = (index: number, deliver: () => void) => {
    if (held) queues[index].push(deliver)
    else deliver()
  }
  const start = Option.map(Option.fromUndefinedOr(options.doc), (doc) => Y.encodeStateAsUpdate(Yjs.toYDoc(doc)))
  const documents = yield* Effect.forEach(
    Array.range(0, count - 1),
    (index) =>
      Effect.tap(Yjs.makeDocument(), ({ doc }) =>
        Effect.sync(() => {
          doc.clientID = index + 1
          Option.map(start, (update) => Y.applyUpdate(doc, update))
        })
      ),
    { concurrency: 1 }
  )
  documents.forEach(({ awareness, doc }, from) => {
    awareness.clientID = doc.clientID
    awareness.setLocalState({})
    const others = Array.filter(Array.range(0, count - 1), (index) => index !== from)
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== "relay") others.forEach((to) => relay(to, () => Y.applyUpdate(documents[to].doc, update, "relay")))
    })
    awareness.on("update", (_: unknown, origin: unknown) => {
      if (origin === "relay") return
      const update = encodeAwarenessUpdate(awareness, [awareness.clientID])
      others.forEach((to) => relay(to, () => applyAwarenessUpdate(documents[to].awareness, update, "relay")))
    })
  })
  const peers = yield* Effect.forEach(
    documents,
    (shared) =>
      Effect.gen(function* () {
        const fragment = shared.doc.getXmlFragment(Yjs.defaultField)
        const place = document.createElement("div")
        document.body.append(place)
        const view = yield* EditorView.make(place, {
          state: EditorState.createUnsafe({
            schema: options.schema ?? schema,
            plugins: options.plugins?.(shared) ?? [Yjs.sync(fragment), Yjs.undo({ captureTimeout: 0 })]
          })
        })

        const peer: Peer = {
          shared,
          fragment,
          view,
          type: (text, at) => {
            const { tr } = view.state
            if (at !== undefined) tr.setSelectionUnsafe(TextSelection.createUnsafe(tr.doc, at))
            view.dispatchUnsafe(tr.insertTextUnsafe(text))
          },
          run: (command) => run(view, command)
        }
        return peer
      }),
    { concurrency: 1 }
  )

  return {
    peers,
    /** Keep updates back while `transform` runs, so that what it does is concurrent. */
    offline: (transform: () => void) => {
      held = true
      transform()
      held = false
      queues.forEach((queue) => queue.splice(0).forEach((deliver) => deliver()))
    }
  }
})
