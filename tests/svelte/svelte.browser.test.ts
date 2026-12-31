import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { flushSync, mount, unmount } from "svelte"
import { EditorState, NodeSelection, Plugin } from "@thomasfosterau/effect-richtext/State"
import { Editor, nodeView } from "@thomasfosterau/effect-richtext/Svelte"
import { blockquote, doc, img, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { selFor } from "../state/state.ts"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf } from "../utils/present.ts"
import EditorHost from "./EditorHost.svelte"
import ImageView from "./ImageView.svelte"
import QuoteView from "./QuoteView.svelte"

const stateFor = (taggedNode: ReturnType<typeof doc>): EditorState<typeof schema> =>
  EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode) })

const host = (editor: Editor<any>) => {
  const target = document.createElement("div")
  document.body.appendChild(target)
  const app = mount(EditorHost, { target, props: { editor } })
  flushSync()
  const text = (selector: string) => target.querySelector(selector)?.textContent
  const dispose = () => {
    void unmount(app)
    flushSync()
    target.remove()
  }
  return { target, text, dispose }
}

const editorDOM = (editor: Editor<any>) => getSome(editor.view).dom

describe("Editor", () => {
  it("mounts a view with its attachment and destroys it with the element", () => {
    const editor = Editor.make({ state: stateFor(doc(p("hello<a>"))) })
    ist(Option.isNone(editor.view))
    const { target, text, dispose } = host(editor)
    ist(text(".mounted"), "Some")
    ist(target.querySelector(".host > .ProseMirror")?.textContent, "hello")
    const view = getSome(editor.view)
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("!"))
    dispose()
    ist(Option.isNone(editor.view))
    ist(view.isDestroyed)
    ist(editor.state.doc.textContent, "hello!")
  })

  it("re-renders reads of its state on each transaction", () => {
    const editor = Editor.make({ state: stateFor(doc(p("<a>ab<b>"))) })
    const { text, dispose } = host(editor)
    ist(text(".bold"), "false")
    ist(text(".size"), "4")
    const view = getSome(editor.view)
    view.dispatchUnsafe(view.state.tr.addMark(1, 3, schema.marks.strong.createUnsafe()))
    flushSync()
    ist(text(".bold"), "true")
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("c", 3))
    flushSync()
    ist(text(".size"), "5")
    dispose()
  })

  it("replaces its state without a view", () => {
    const editor = Editor.make({ state: stateFor(doc(p("a"))) })
    editor.setState(stateFor(doc(p("bc"))))
    const { text, dispose } = host(editor)
    ist(text(".size"), "4")
    editor.setState(stateFor(doc(p("def"))))
    flushSync()
    ist(text(".size"), "5")
    ist(editorDOM(editor).textContent, "def")
    dispose()
  })

  it("passes props to the view", () => {
    const editor = Editor.make({ state: stateFor(doc(p("a"))), props: { editable: () => false } })
    const { dispose } = host(editor)
    ist(editorDOM(editor).getAttribute("contenteditable"), "false")
    editor.setProps({ editable: () => true })
    ist(editorDOM(editor).getAttribute("contenteditable"), "true")
    dispose()
  })

  it("keeps tracking its state when the view's plugins change", () => {
    const editor = Editor.make({ state: stateFor(doc(p("a<a>"))) })
    const { text, dispose } = host(editor)
    let updates = 0
    const counter = new Plugin<undefined, typeof schema>({
      view: () => ({
        update: () => {
          updates++
        }
      })
    })
    editor.setProps({ plugins: [counter] })
    const view = getSome(editor.view)
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("b"))
    flushSync()
    ist(updates, 1)
    ist(editor.state, view.state)
    ist(text(".size"), "4")
    editor.setProps({ plugins: [] })
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("c"))
    flushSync()
    ist(editor.state, view.state)
    ist(text(".size"), "5")
    dispose()
  })
})

describe("nodeView", () => {
  it("renders a leaf node with a component and updates its props", () => {
    const editor = Editor.make({
      state: stateFor(doc(p("a", img({ src: "one.png" })))),
      props: { nodeViews: { image: nodeView(ImageView) } }
    })
    const { dispose } = host(editor)
    const dom = editorDOM(editor)
    const image = instanceOf(HTMLImageElement, dom.querySelector("img"))
    ist(image.getAttribute("src"), "one.png")
    ist(image.parentElement?.nodeName, "SPAN")
    const view = getSome(editor.view)
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(NodeSelection.createUnsafe(view.state.doc, 2)))
    flushSync()
    ist(image.classList.contains("chosen"))
    ist(image.parentElement?.classList.contains("ProseMirror-selectednode"))
    view.dispatchUnsafe(view.state.tr.setNodeMarkupUnsafe(2, undefined, { src: "two.png" }))
    flushSync()
    ist(dom.querySelector("img"), image)
    ist(image.getAttribute("src"), "two.png")
    dispose()
  })

  it("places a node's editable content with the content attachment", () => {
    const editor = Editor.make({
      state: stateFor(doc(blockquote(p("x<a>")))),
      props: { nodeViews: { blockquote: nodeView(QuoteView) } }
    })
    const { dispose } = host(editor)
    const dom = editorDOM(editor)
    const content = instanceOf(HTMLElement, dom.querySelector("figure > .content"))
    ist(content.firstElementChild?.innerHTML, "<p>x</p>")
    ist(dom.querySelector("figcaption")?.textContent, "1")
    const view = getSome(editor.view)
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("y"))
    view.dispatchUnsafe(
      view.state.tr.insertUnsafe(5, schema.nodes.paragraph.createUnsafe(undefined, schema.textUnsafe("z")))
    )
    flushSync()
    ist(dom.querySelector("figure > .content"), content)
    ist(content.textContent, "xyz")
    ist(dom.querySelector("figcaption")?.textContent, "2")
    dispose()
  })
})
