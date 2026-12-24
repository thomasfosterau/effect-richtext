import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { TextSelection } from "@thomasfosterau/effect-richtext/State"
import { doc, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import { makeEditors, type Peer } from "./editors.ts"

const start = doc(p("hello world"))

const plugins = ({ awareness, doc: ydoc }: Yjs.SharedDocument) => [
  Yjs.sync(ydoc.getXmlFragment(Yjs.defaultField)),
  Yjs.cursors(awareness)
]

const select = ({ view }: Peer, anchor: number, head: number) => {
  view.focus()
  view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(view.state.doc, anchor, head)))
}

const cursors = ({ view }: Peer) =>
  [...view.dom.querySelectorAll<HTMLElement>(".ProseMirror-yjs-cursor")].map((cursor) => ({
    name: cursor.querySelector("div")?.textContent,
    color: cursor.style.borderColor,
    at: view.posAtDOMUnsafe(cursor, 0)
  }))

const selected = ({ view }: Peer) =>
  [...view.dom.querySelectorAll(".ProseMirror-yjs-selection")].map((node) => node.textContent).join("")

describe("cursors", () => {
  it.effect("shows where others are, and follows the text they are at", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: start, plugins })
      const [one, two] = peers
      one.shared.awareness.setLocalStateField("user", { name: "Ada", color: "#ff0000" })
      select(one, 1, 6)
      assert.deepStrictEqual(cursors(two), [{ name: "Ada", color: "rgb(255, 0, 0)", at: 6 }])
      assert.strictEqual(selected(two), "hello")
      assert.deepStrictEqual(cursors(one), [])

      two.view.dispatchUnsafe(two.view.state.tr.insertTextUnsafe("> ", 1))
      assert.strictEqual(cursors(two)[0].at, 8)
      one.shared.awareness.setLocalStateField("user", { name: "Grace", color: "#00ff00" })
      assert.strictEqual(cursors(two)[0].name, "Grace")

      one.view.dom.blur()
      assert.deepStrictEqual(cursors(two), [])
    })
  )

  it.effect("ignores what isn't a cursor, and doesn't put others' text in a style", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: start, plugins })
      const [one, two] = peers
      one.shared.awareness.setLocalStateField("cursor", { anchor: {}, head: "x" })
      assert.deepStrictEqual(cursors(two), [])
      one.shared.awareness.setLocalStateField("user", { name: "Eve", color: "red; background: url(//evil)" })
      select(one, 3, 3)
      assert.deepStrictEqual(cursors(two), [{ name: "Eve", color: "rgb(255, 165, 0)", at: 3 }])
    })
  )

  it.effect("shows the cursors of those already there", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: start, plugins })
      const [one, two] = peers
      select(one, 2, 2)
      two.view.updateState(two.view.state.reconfigureUnsafe({ plugins: plugins(two.shared) }))
      assert.strictEqual(cursors(two)[0].at, 2)
    })
  )
})
