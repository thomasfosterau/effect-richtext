import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { Plugin, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { doc, h1, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import { makeEditors, type Peer } from "./editors.ts"

const text = ({ view }: Peer) => view.state.doc.toString()

describe("undo", () => {
  it.effect("undoes and redoes only this editor's changes", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("ab")) })
      const [one, two] = peers
      one.type("1", 1)
      two.type("2", 4)
      one.type("!", 5)
      assert.strictEqual(text(one), doc(p("1ab2!")).toString())
      assert.deepStrictEqual([Yjs.undoDepth(one.view.state), Yjs.undoDepth(two.view.state)], [2, 1])

      assert.isTrue(one.run(Yjs.undoCommand))
      assert.isTrue(one.run(Yjs.undoCommand))
      assert.isFalse(one.run(Yjs.undoCommand))
      assert.deepStrictEqual(peers.map(text), [doc(p("ab2")).toString(), doc(p("ab2")).toString()])

      // Someone else's undo isn't something to redo.
      two.run(Yjs.undoCommand)
      assert.deepStrictEqual([Yjs.redoDepth(one.view.state), Yjs.redoDepth(two.view.state)], [2, 1])
      one.run(Yjs.redoCommand)
      one.run(Yjs.redoCommand)
      assert.isFalse(one.run(Yjs.redoCommand))
      assert.deepStrictEqual(peers.map(text), [doc(p("1ab!")).toString(), doc(p("1ab!")).toString()])
    })
  )

  it.effect("puts the selection back where it was before the change", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("x"), p("hello world")) })
      const [one, two] = peers
      const { view } = one
      const selection = () => [view.state.selection.anchor, view.state.selection.head]
      view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(view.state.doc, 4, 9)))
      view.dispatchUnsafe(view.state.tr.addMark(4, 9, schema.marks.strong.createUnsafe()))
      view.dispatchUnsafe(view.state.tr.deleteSelection())
      two.type(">", 1)
      assert.strictEqual(text(one), doc(p(">x"), p(" world")).toString())
      one.run(Yjs.undoCommand)
      assert.strictEqual(text(one), doc(p(">x"), p(strong("hello"), " world")).toString())
      assert.deepStrictEqual(selection(), [5, 10])
    })
  )

  it.effect("keeps a paragraph that someone else has typed in", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("a")) })
      const [one, two] = peers
      one.view.dispatchUnsafe(one.view.state.tr.insertUnsafe(3, p("b")))
      two.type("theirs", 5)
      one.run(Yjs.undoCommand)
      assert.deepStrictEqual(peers.map(text), [
        doc(p("a"), p("theirs")).toString(),
        doc(p("a"), p("theirs")).toString()
      ])
    })
  )

  it.effect("leaves out changes that aren't to be undone, and doesn't merge across them", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(1, {
        doc: doc(p("a")),
        plugins: ({ doc: ydoc }) => [Yjs.sync(ydoc.getXmlFragment(Yjs.defaultField)), Yjs.undo()]
      })
      const [one] = peers
      const { view } = one
      one.type("b", 2)
      one.type("c", 3)
      view.dispatchUnsafe(view.state.tr.insertUnsafe(0, h1("title")).setMeta("addToHistory", false))
      one.type("d", 11)
      assert.strictEqual(text(one), doc(h1("title"), p("abcd")).toString())
      one.run(Yjs.undoCommand)
      assert.strictEqual(text(one), doc(h1("title"), p("abc")).toString())
      one.run(Yjs.undoCommand)
      assert.strictEqual(text(one), doc(h1("title"), p("a")).toString())
      assert.isFalse(one.run(Yjs.undoCommand))
    })
  )

  it.effect("keeps what can be undone when the state's plugins change", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(1, { doc: doc(p("a")) })
      const [one] = peers
      const { view } = one
      one.type("b", 2)
      const plugins: ReadonlyArray<Plugin<any, any>> = [...view.state.plugins, new Plugin({})]
      view.updateState(view.state.reconfigureUnsafe({ plugins }))
      one.run(Yjs.undoCommand)
      assert.strictEqual(text(one), doc(p("a")).toString())
      one.run(Yjs.redoCommand)
      assert.strictEqual(text(one), doc(p("ab")).toString())
    })
  )

  it.effect("fails when the state has no sync plugin", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(makeEditors(1, { plugins: () => [Yjs.undo()] }))
      assert.strictEqual(exit._tag, "Failure")
    })
  )
})
