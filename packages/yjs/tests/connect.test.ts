import { assert, describe, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import * as Scope from "effect/Scope"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import type * as Y from "yjs"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

const count = (map: ReadonlyMap<any, ReadonlySet<unknown>>) =>
  [...map.values()].reduce((total, set) => total + set.size, 0)

// Every function listening to the document, its fragment or its awareness.
const observers = ({ awareness, doc: ydoc }: Yjs.SharedDocument): number => {
  const fragment: Y.XmlFragment = ydoc.getXmlFragment(Yjs.defaultField)
  return count(ydoc._observers) + count(awareness._observers) + fragment._eH.l.length + fragment._dEH.l.length
}

const makeView = EditorView.make(document.createElement("div"), { state: EditorState.createUnsafe({ schema }) })

describe("connect", () => {
  it.effect("edits the shared document until its scope closes, leaving no observers", () =>
    Effect.gen(function* () {
      const shared = yield* Yjs.makeDocument()
      const fragment = Yjs.toFragment(doc(p("shared")), shared.doc.getXmlFragment(Yjs.defaultField))
      const view = yield* makeView
      const before = observers(shared)
      const scope = yield* Scope.make()
      yield* Scope.provide(Yjs.connect(view, shared), scope)
      assert.isAbove(observers(shared), before)
      view.dispatchUnsafe(view.state.tr.insertTextUnsafe("!", 7))
      assert.isTrue((yield* Yjs.fromFragment(schema, fragment)).eq(doc(p("shared!"))))

      yield* Scope.close(scope, Exit.void)
      assert.strictEqual(observers(shared), before)
      assert.strictEqual(view.state.plugins.length, 0)
      // Neither follows the other any more, and each keeps what it had.
      view.dispatchUnsafe(view.state.tr.insertTextUnsafe("?", 8))
      assert.isTrue(view.state.doc.eq(doc(p("shared!?"))))
      assert.isTrue((yield* Yjs.fromFragment(schema, fragment)).eq(doc(p("shared!"))))
    })
  )

  it.effect("leaves no observers when the view is destroyed first", () =>
    Effect.gen(function* () {
      const shared = yield* Yjs.makeDocument()
      yield* Effect.sync(() => shared.doc.getXmlFragment(Yjs.defaultField))
      const before = observers(shared)
      yield* Effect.scoped(
        Effect.gen(function* () {
          const view = yield* makeView
          yield* Yjs.connect(view, shared)
          view.destroy()
          assert.strictEqual(observers(shared), before)
        })
      )
      assert.strictEqual(observers(shared), before)
    })
  )

  it.effect("destroys the document a layer made when its scope closes", () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make()
      const context = yield* Layer.buildWithScope(Yjs.YjsDocument.layer({ guid: "id" }), scope)
      const { awareness, doc: ydoc } = Context.get(context, Yjs.YjsDocument)
      assert.strictEqual(ydoc.guid, "id")
      yield* Scope.close(scope, Exit.void)
      assert.isTrue(ydoc.isDestroyed)
      assert.isNull(awareness.getLocalState())
    })
  )
})
