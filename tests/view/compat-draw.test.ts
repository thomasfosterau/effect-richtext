// Ported from prosemirror-view/test/webtest-draw.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../utils/ist.ts, ./view.js -> ./compat-view.ts, mocha describe/it ->
// @effect/vitest; type-only imports marked as such) and dprint formatting
import { describe, it } from "@effect/vitest"
import { Schema } from "@thomasfosterau/effect-richtext/compat/model"
import { Plugin } from "@thomasfosterau/effect-richtext/compat/state"
import { doc, h1, hr, p, pre, schema, strong } from "@thomasfosterau/effect-richtext/compat/test-builder"
import ist from "../utils/ist.ts"
import { present } from "../utils/present.ts"
import { tempEditor } from "./compat-view.ts"

describe("EditorView draw", () => {
  it("updates the DOM", () => {
    const view = tempEditor({ doc: doc(p("foo")) })
    view.dispatch(view.state.tr.insertText("bar"))
    ist(view.dom.textContent, "barfoo")
  })

  it("doesn't redraw nodes after changes", () => {
    const view = tempEditor({ doc: doc(h1("foo<a>"), p("bar")) })
    const oldP = view.dom.querySelector("p")
    view.dispatch(view.state.tr.insertText("!"))
    ist(view.dom.querySelector("p"), oldP)
  })

  it("doesn't redraw nodes before changes", () => {
    const view = tempEditor({ doc: doc(p("foo"), h1("bar")) })
    const oldP = view.dom.querySelector("p")
    view.dispatch(view.state.tr.insertText("!", 2))
    ist(view.dom.querySelector("p"), oldP)
  })

  it("doesn't redraw nodes between changes", () => {
    const view = tempEditor({ doc: doc(p("foo"), h1("bar"), pre("baz")) })
    const oldP = view.dom.querySelector("p")
    const oldPre = view.dom.querySelector("pre")
    view.dispatch(view.state.tr.insertText("!", 2))
    ist(view.dom.querySelector("p"), oldP)
    ist(view.dom.querySelector("pre"), oldPre)
  })

  it("doesn't redraw siblings of a split node", () => {
    const view = tempEditor({ doc: doc(p("foo"), h1("bar"), pre("baz")) })
    const oldP = view.dom.querySelector("p")
    const oldPre = view.dom.querySelector("pre")
    view.dispatch(view.state.tr.split(8))
    ist(view.dom.querySelector("p"), oldP)
    ist(view.dom.querySelector("pre"), oldPre)
  })

  it("doesn't redraw siblings of a joined node", () => {
    const view = tempEditor({ doc: doc(p("foo"), h1("bar"), h1("x"), pre("baz")) })
    const oldP = view.dom.querySelector("p")
    const oldPre = view.dom.querySelector("pre")
    view.dispatch(view.state.tr.join(10))
    ist(view.dom.querySelector("p"), oldP)
    ist(view.dom.querySelector("pre"), oldPre)
  })

  it("doesn't redraw after a big deletion", () => {
    const view = tempEditor({ doc: doc(p(), p(), p(), p(), p(), p(), p(), p(), h1("!"), p(), p()) })
    const oldH = view.dom.querySelector("h1")
    view.dispatch(view.state.tr.delete(2, 14))
    ist(view.dom.querySelector("h1"), oldH)
  })

  it("adds classes from the attributes prop", () => {
    const view = tempEditor({ doc: doc(p()), attributes: { class: "foo bar" } })
    ist(view.dom.classList.contains("foo"))
    ist(view.dom.classList.contains("bar"))
    ist(view.dom.classList.contains("ProseMirror"))
    view.update({ state: view.state, attributes: { class: "baz" } })
    ist(!view.dom.classList.contains("foo"))
    ist(view.dom.classList.contains("baz"))
  })

  it("adds style from the attributes prop", () => {
    const view = tempEditor({
      doc: doc(p()),
      attributes: { style: "border: 1px solid red;" },
      plugins: [
        new Plugin({ props: { attributes: { style: "background: red;" } } }),
        new Plugin({ props: { attributes: { style: "color: red;" } } })
      ]
    })
    ist(view.dom.style.border, "1px solid red")
    ist(view.dom.style.backgroundColor, "red")
    ist(view.dom.style.color, "red")
  })

  it("can set other attributes", () => {
    const view = tempEditor({ doc: doc(p()), attributes: { spellcheck: "false", "aria-label": "hello" } })
    ist(view.dom.spellcheck, false)
    ist(view.dom.getAttribute("aria-label"), "hello")
    view.update({ state: view.state, attributes: { style: "background-color: yellow" } })
    ist(view.dom.hasAttribute("aria-label"), false)
    ist(view.dom.style.backgroundColor, "yellow")
  })

  it("can't set the contenteditable attribute", () => {
    const view = tempEditor({ doc: doc(p()), attributes: { contenteditable: "false" } })
    ist(view.dom.contentEditable, "true")
  })

  it("understands the editable prop", () => {
    const view = tempEditor({ doc: doc(p()), editable: () => false })
    ist(view.dom.contentEditable, "false")
    view.update({ state: view.state })
    ist(view.dom.contentEditable, "true")
  })

  it("doesn't redraw following paragraphs when a paragraph is split", () => {
    const view = tempEditor({ doc: doc(p("abcde"), p("fg")) })
    const lastPara = view.dom.lastChild
    view.dispatch(view.state.tr.split(3))
    ist(view.dom.lastChild, lastPara)
  })

  it("doesn't greedily match nodes that have another match", () => {
    const view = tempEditor({ doc: doc(p("a"), p("b"), p()) })
    const secondPara = view.dom.querySelectorAll("p")[1]
    view.dispatch(view.state.tr.split(2))
    ist(view.dom.querySelectorAll("p")[2], secondPara)
  })

  it("creates and destroys plugin views", () => {
    const events: string[] = []
    class PluginView {
      update() {
        events.push("update")
      }
      destroy() {
        events.push("destroy")
      }
    }
    const plugin = new Plugin({
      view() {
        events.push("create")
        return new PluginView()
      }
    })
    const view = tempEditor({ plugins: [plugin] })
    view.dispatch(view.state.tr.insertText("u"))
    view.destroy()
    ist(events.join(" "), "create update destroy")
  })

  it("redraws changed node views", () => {
    const view = tempEditor({ doc: doc(p("foo"), hr()) })
    ist(view.dom.querySelector("hr"))
    view.setProps({
      nodeViews: {
        horizontal_rule: () => {
          return { dom: document.createElement("var") }
        }
      }
    })
    ist(!view.dom.querySelector("hr"))
    ist(view.dom.querySelector("var"))
  })

  it("doesn't get confused by merged nodes", () => {
    const view = tempEditor({ doc: doc(p(strong("one"), " two ", strong("three"))) })
    view.dispatch(view.state.tr.removeMark(1, 4, schema.marks.strong))
    ist(view.dom.querySelectorAll("strong").length, 1)
  })

  it("doesn't redraw too much when marks are present", () => {
    const state = new Schema({
      nodes: {
        doc: { content: "paragraph+", marks: "m" },
        text: { group: "inline" },
        paragraph: present(schema.spec.nodes.get("paragraph"))
      },
      marks: {
        m: {
          toDOM: () => ["div", { class: "m" }, 0],
          parseDOM: [{ tag: "div.m" }]
        }
      }
    })
    const paragraphs = Array.from({ length: 10 }, (_, index) =>
      state.node("paragraph", null, [state.text("para " + (index + 1))], [state.mark("m")])
    )
    const view = tempEditor({
      doc: state.node("doc", null, paragraphs)
    })
    const initialChildren = Array.from(view.dom.querySelectorAll("p"))
    const newParagraphs = Array.from({ length: 6 }, (_, index) =>
      state.node("paragraph", null, [state.text("para " + (index - 6))], [state.mark("m")])
    )
    view.dispatch(view.state.tr.replaceWith(0, 8, newParagraphs))
    const currentChildren = Array.from(view.dom.querySelectorAll("p"))
    // How many trailing paragraphs kept their DOM nodes.
    const shorter = Math.min(currentChildren.length, initialChildren.length)
    const firstChanged = Array.from({ length: shorter }, (_, index) => index).findIndex(
      (position) =>
        currentChildren[currentChildren.length - position - 1] != initialChildren[initialChildren.length - position - 1]
    )
    const sameAtEnd = firstChanged < 0 ? shorter : firstChanged
    ist(sameAtEnd, 9)
  })
})
