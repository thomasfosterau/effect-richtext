// Ported from prosemirror-view/test/webtest-nodeview.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { Plugin } from "@thomasfosterau/effect-richtext/State"
import { blockquote, br, doc, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import { Decoration, DecorationSet, type ViewMutationRecord } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf, present } from "../utils/present.ts"
import { flush, tempEditor } from "./helpers.ts"

describe("nodeViews prop", () => {
  it("can replace a node's representation", () => {
    const view = tempEditor({
      doc: doc(p("foo", br())),
      nodeViews: {
        hard_break() {
          return { dom: document.createElement("var") }
        }
      }
    })
    ist(view.dom.querySelector("var"))
  })

  it("can override drawing of a node's content", () => {
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph(node) {
          const dom = document.createElement("p")
          dom.textContent = node.textContent.toUpperCase()
          return { dom }
        }
      }
    })
    ist(present(view.dom.querySelector("p")).textContent, "FOO")
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("a"))
    ist(present(view.dom.querySelector("p")).textContent, "AFOO")
  })

  it("can register its own update method", () => {
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph(node) {
          const dom = document.createElement("p")
          dom.textContent = node.textContent.toUpperCase()
          return {
            dom,
            update(node) {
              dom.textContent = node.textContent.toUpperCase()
              return true
            }
          }
        }
      }
    })
    const para = present(view.dom.querySelector("p"))
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("a"))
    ist(view.dom.querySelector("p"), para)
    ist(para.textContent, "AFOO")
  })

  it("allows decoration updates for node views with an update method", () => {
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph(node) {
          const dom = document.createElement("p")
          return {
            dom,
            contentDOM: dom,
            update(node_) {
              return node.sameMarkup(node_)
            }
          }
        }
      }
    })
    view.setProps({
      decorations(state) {
        return DecorationSet.create(state.doc, [
          Decoration.inline(2, 3, { someattr: "ok" }),
          Decoration.node(0, 5, { otherattr: "ok" })
        ])
      }
    })
    ist(view.dom.querySelector("[someattr]"))
    ist(view.dom.querySelector("[otherattr]"))
  })

  it("can provide a contentDOM property", () => {
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph() {
          const dom = document.createElement("p")
          return { dom, contentDOM: dom }
        }
      }
    })
    const para = present(view.dom.querySelector("p"))
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("a"))
    ist(view.dom.querySelector("p"), para)
    ist(para.textContent, "afoo")
  })

  it("has its ignoreMutation method called", async () => {
    let mutation = Option.none<ViewMutationRecord>()
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph() {
          const dom = document.createElement("div")
          const contentDOM = document.createElement("p")
          const info = document.createElement("x-info")
          dom.append(contentDOM, info)
          return {
            dom,
            contentDOM,
            ignoreMutation: (viewMutationRecord) => {
              mutation = Option.some(viewMutationRecord)
              return true
            }
          }
        }
      }
    })
    ist(Option.isNone(mutation))
    present(view.dom.querySelector("x-info")).textContent = "info"
    flush(view)
    ist(instanceOf(HTMLElement, getSome(mutation).target).tagName, "X-INFO")
  })

  it("has its destroy method called", () => {
    let destroyed = false
    const view = tempEditor({
      doc: doc(p("foo", br())),
      nodeViews: {
        hard_break() {
          return { dom: document.createElement("br"), destroy: () => (destroyed = true) }
        }
      }
    })
    ist(!destroyed)
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(3, 5))
    ist(destroyed)
  })

  it("can query its own position", () => {
    let get: () => Option.Option<number> = Option.none
    const view = tempEditor({
      doc: doc(blockquote(p("abc"), p("foo", br()))),
      nodeViews: {
        hard_break(_n, _v, getPos) {
          ist(getSome(getPos()), 10)
          get = getPos
          return { dom: document.createElement("br") }
        }
      }
    })
    ist(getSome(get()), 10)
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("a"))
    ist(getSome(get()), 11)
  })

  it("has access to outer decorations", () => {
    const plugin = new Plugin({
      state: {
        init: () => Option.none<string>(),
        apply(tr, prev) {
          return Option.orElse(tr.getMeta<string>("setDeco"), () => prev)
        }
      },
      props: {
        decorations(this: Plugin, state) {
          return Option.match(Option.flatten(this.getState(state)), {
            onNone: () => DecorationSet.empty,
            onSome: (deco) =>
              DecorationSet.create(state.doc, [Decoration.inline(0, state.doc.content.size, {}, { name: deco })])
          })
        }
      }
    })
    const view = tempEditor({
      doc: doc(p("foo", br())),
      plugins: [plugin],
      nodeViews: {
        hard_break(_n, _v, _p, deco) {
          const dom = document.createElement("var")
          function update(deco: readonly Decoration[]) {
            dom.textContent = deco.length ? deco[0].spec.name : "[]"
          }
          update(deco)
          return {
            dom,
            update(_, deco) {
              update(deco)
              return true
            }
          }
        }
      }
    })
    ist(present(view.dom.querySelector("var")).textContent, "[]")
    view.dispatchUnsafe(view.state.tr.setMeta("setDeco", "foo"))
    ist(present(view.dom.querySelector("var")).textContent, "foo")
    view.dispatchUnsafe(view.state.tr.setMeta("setDeco", "bar"))
    ist(present(view.dom.querySelector("var")).textContent, "bar")
  })

  it("provides access to inner decorations in the constructor", () => {
    let constructed = false
    tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph(_node, _v, _pos, _outer, innerDeco) {
          const dom = document.createElement("p")
          ist(
            instanceOf(DecorationSet, innerDeco)
              .find()
              .map((decoration) => `${decoration.from}-${decoration.to}`)
              .join(),
            "1-2"
          )
          constructed = true
          return { dom, contentDOM: dom }
        }
      },
      decorations(state) {
        return DecorationSet.create(state.doc, [
          Decoration.inline(2, 3, { someattr: "ok" }),
          Decoration.node(0, 5, { otherattr: "ok" })
        ])
      }
    })
    ist(constructed)
  })

  it("provides access to inner decorations in the update method", () => {
    let innerDecos: string[] = []
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph(node) {
          const dom = document.createElement("p")
          return {
            dom,
            contentDOM: dom,
            update(node_, _, innerDecoSet) {
              innerDecos = instanceOf(DecorationSet, innerDecoSet)
                .find()
                .map((decoration) => `${decoration.from}-${decoration.to}`)
              return node.sameMarkup(node_)
            }
          }
        }
      }
    })

    view.setProps({
      decorations(state) {
        return DecorationSet.create(state.doc, [
          Decoration.inline(2, 3, { someattr: "ok" }),
          Decoration.node(0, 5, { otherattr: "ok" })
        ])
      }
    })

    ist(innerDecos.join(), "1-2")
  })
})
