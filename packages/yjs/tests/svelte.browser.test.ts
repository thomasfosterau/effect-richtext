import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { flushSync, mount, unmount } from "svelte"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { Editor } from "@thomasfosterau/effect-richtext/Svelte"
import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import SharedEditor from "./SharedEditor.svelte"

describe("Svelte", () => {
  it.effect("connects an editor for as long as its component is mounted", () =>
    Effect.gen(function* () {
      const shared = yield* Yjs.makeDocument()
      const fragment = shared.doc.getXmlFragment(Yjs.defaultField)
      Yjs.toFragment(doc(p("shared")), fragment)
      const editor = Editor.make({ state: EditorState.createUnsafe({ schema }) })
      const target = document.createElement("div")
      document.body.append(target)
      const app = mount(SharedEditor, { target, props: { editor, shared } })
      flushSync()
      assert.strictEqual(target.querySelector(".ProseMirror")?.textContent, "shared")
      assert.strictEqual(target.querySelector(".undo")?.textContent, "0")

      Option.map(editor.view, (view) => view.dispatchUnsafe(view.state.tr.insertTextUnsafe("!", 7)))
      flushSync()
      assert.strictEqual(target.querySelector(".undo")?.textContent, "1")
      assert.isTrue((yield* Yjs.fromFragment(schema, fragment)).eq(doc(p("shared!"))))

      void unmount(app)
      flushSync()
      assert.isTrue(Option.isNone(editor.view))
      assert.strictEqual(fragment._dEH.l.length, 0)
      target.remove()
    })
  )
})
