// Ported from prosemirror-view/test/webtest-draw-decoration.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
import { Plugin, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { blockquote, doc, em, h1, hr, img, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
import type { EditorView } from "@thomasfosterau/effect-richtext/View"
import { Decoration, DecorationSet, type DecorationSource } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf, present } from "../utils/present.ts"
import { tempEditor } from "./helpers.ts"

function make(str: string | Decoration): Decoration {
  if (!Predicate.isString(str)) return str
  const match = present(/^(\d+)(?:-(\d+))?-(.+)$/.exec(str), "a decoration spec like 1-2-class")
  if (match[3] == "widget") {
    const widget = document.createElement("button")
    widget.textContent = "ω"
    return Decoration.widget(+match[1], widget)
  }
  return Decoration.inline(+match[1], +match[2], { class: match[3] })
}

function decoPlugin(decos: readonly (string | Decoration)[]) {
  return new Plugin({
    state: {
      init(config) {
        return DecorationSet.create(present(config.doc), decos.map(make))
      },
      apply(tr, set, state) {
        if (tr.docChanged) set = set.map(tr.mapping, tr.doc)
        const change = Option.getOrUndefined(tr.getMeta<any>("updateDecorations"))
        if (change) {
          if (change.remove) set = set.remove(change.remove)
          if (change.add) set = set.add(state.doc, change.add)
        }
        return set
      }
    },
    props: {
      decorations(this: Plugin, state) {
        return Option.getOrElse(this.getState(state), () => DecorationSet.empty)
      }
    }
  })
}

function updateDeco(view: EditorView, add: readonly Decoration[], remove?: readonly Decoration[]) {
  view.dispatchUnsafe(view.state.tr.setMeta("updateDecorations", { add, remove }))
}

function classes(htmlElement: HTMLElement) {
  return Array.sort(htmlElement.className.split(" "), Order.String).join(" ")
}

const mkButton = () => document.createElement("button")

const toDOM = () => document.createElement("button")

function thingSchema() {
  return DocSchema.makeUnsafe({
    nodes: {
      doc: { content: "(text | thing)*" },
      text: {},
      thing: { inline: true, content: "text*", toDOM: () => ["strong", 0], parseDOM: [{ tag: "strong" }] }
    }
  })
}

describe("Decoration drawing", () => {
  it("draws inline decorations", () => {
    const view = tempEditor({ doc: doc(p("foobar")), plugins: [decoPlugin(["2-5-foo"])] })
    const found = present(view.dom.querySelector(".foo"))
    ist(found)
    ist(found.textContent, "oob")
  })

  it("draws wrapping decorations", () => {
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin([Decoration.inline(1, 5, { nodeName: "i" })])] })
    const found = view.dom.querySelector("i")
    ist(found && found.innerHTML, "foo")
  })

  it("draws node decorations", () => {
    const view = tempEditor({
      doc: doc(p("foo"), p("bar")),
      plugins: [decoPlugin([Decoration.node(5, 10, { class: "cls" })])]
    })
    const found = view.dom.querySelectorAll(".cls")
    ist(found.length, 1)
    ist(found[0].nodeName, "P")
    ist(present(found[0].previousSibling).nodeName, "P")
  })

  it("can update multi-level wrapping decorations", () => {
    const d2 = Decoration.inline(1, 5, { nodeName: "i", class: "b" })
    const view = tempEditor({
      doc: doc(p("hello")),
      plugins: [decoPlugin([Decoration.inline(1, 5, { nodeName: "i", class: "a" }), d2])]
    })
    ist(view.dom.querySelectorAll("i").length, 2)
    updateDeco(view, [Decoration.inline(1, 5, { nodeName: "i", class: "c" })], [d2])
    const iNodes = view.dom.querySelectorAll("i")
    ist(iNodes.length, 2)
    ist(
      Array.sort(
        globalThis.Array.from(iNodes, (htmlElement) => htmlElement.className),
        Order.String
      ).join(),
      "a,c"
    )
  })

  it("draws overlapping inline decorations", () => {
    const view = tempEditor({ doc: doc(p("abcdef")), plugins: [decoPlugin(["3-5-foo", "4-6-bar", "1-7-baz"])] })
    const baz = globalThis.Array.from(view.dom.querySelectorAll<HTMLElement>(".baz"))
    ist(baz.length, 5)
    ist(globalThis.Array.prototype.map.call(baz, (item) => item.textContent).join("-"), "ab-c-d-e-f")
    ist(classes(baz[1]), "baz foo")
    ist(classes(baz[2]), "bar baz foo")
    ist(classes(baz[3]), "bar baz")
  })

  it("draws multiple widgets", () => {
    const view = tempEditor({ doc: doc(p("foobar")), plugins: [decoPlugin(["1-widget", "4-widget", "7-widget"])] })
    const found = globalThis.Array.from(view.dom.querySelectorAll("button"))
    ist(found.length, 3)
    ist(present(found[0].nextSibling).textContent, "foo")
    ist(present(found[1].nextSibling).textContent, "bar")
    ist(present(found[2].previousSibling).textContent, "bar")
  })

  it("orders widgets by their side option", () => {
    const view = tempEditor({
      doc: doc(p("foobar")),
      plugins: [
        decoPlugin([
          Decoration.widget(4, document.createTextNode("B")),
          Decoration.widget(4, document.createTextNode("A"), { side: -100 }),
          Decoration.widget(4, document.createTextNode("C"), { side: 2 })
        ])
      ]
    })
    ist(view.dom.textContent, "fooABCbar")
  })

  it("draws a widget in an empty node", () => {
    const view = tempEditor({ doc: doc(p()), plugins: [decoPlugin(["1-widget"])] })
    ist(view.dom.querySelectorAll("button").length, 1)
  })

  it("draws widgets on node boundaries", () => {
    const view = tempEditor({ doc: doc(p("foo", em("bar"))), plugins: [decoPlugin(["4-widget"])] })
    ist(view.dom.querySelectorAll("button").length, 1)
  })

  it("draws decorations from multiple plugins", () => {
    const view = tempEditor({
      doc: doc(p("foo", em("bar"))),
      plugins: [decoPlugin(["2-widget"]), decoPlugin(["6-widget"])]
    })
    ist(view.dom.querySelectorAll("button").length, 2)
  })

  it("calls widget destroy methods", () => {
    let destroyed = false
    const view = tempEditor({
      doc: doc(p("abc")),
      plugins: [
        decoPlugin([
          Decoration.widget(2, document.createElement("BUTTON"), {
            destroy: (node) => {
              destroyed = true
              ist(instanceOf(HTMLElement, node).tagName, "BUTTON")
            }
          })
        ])
      ]
    })
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(1, 4))
    ist(destroyed)
  })

  it("draws inline decorations spanning multiple parents", () => {
    const view = tempEditor({
      doc: doc(p("long first ", em("p"), "aragraph"), p("two")),
      plugins: [decoPlugin(["7-25-foo"])]
    })
    const foos = view.dom.querySelectorAll(".foo")
    ist(foos.length, 4)
    ist(foos[0].textContent, "irst ")
    ist(foos[1].textContent, "p")
    ist(foos[2].textContent, "aragraph")
    ist(foos[3].textContent, "tw")
  })

  it("draws inline decorations across empty paragraphs", () => {
    const view = tempEditor({ doc: doc(p("first"), p(), p("second")), plugins: [decoPlugin(["3-12-foo"])] })
    const foos = view.dom.querySelectorAll(".foo")
    ist(foos.length, 2)
    ist(foos[0].textContent, "rst")
    ist(foos[1].textContent, "se")
  })

  it("can handle inline decorations ending at the start or end of a node", () => {
    const view = tempEditor({ doc: doc(p(), p()), plugins: [decoPlugin(["1-3-foo"])] })
    ist(!view.dom.querySelector(".foo"))
  })

  it("can draw decorations with multiple classes", () => {
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin(["1-4-foo bar"])] })
    ist(view.dom.querySelectorAll(".foo").length, 1)
    ist(view.dom.querySelectorAll(".bar").length, 1)
  })

  it("supports overlapping inline decorations", () => {
    const view = tempEditor({ doc: doc(p("foobar")), plugins: [decoPlugin(["1-3-foo", "2-5-bar"])] })
    const foos = view.dom.querySelectorAll(".foo")
    const bars = view.dom.querySelectorAll(".bar")
    ist(foos.length, 2)
    ist(bars.length, 2)
    ist(foos[0].textContent, "f")
    ist(foos[1].textContent, "o")
    ist(bars[0].textContent, "o")
    ist(bars[1].textContent, "ob")
  })

  it("doesn't redraw when irrelevant decorations change", () => {
    const view = tempEditor({ doc: doc(p("foo"), p("baz")), plugins: [decoPlugin(["7-8-foo"])] })
    const para2 = view.dom.lastChild
    updateDeco(view, [make("2-3-bar")])
    ist(view.dom.lastChild, para2)
    ist(view.dom.querySelector(".bar"))
  })

  it("doesn't redraw when irrelevant content changes", () => {
    const view = tempEditor({ doc: doc(p("foo"), p("baz")), plugins: [decoPlugin(["7-8-foo"])] })
    const para2 = view.dom.lastChild
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(2, 3))
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(2, 3))
    ist(view.dom.lastChild, para2)
  })

  it("can add a widget on a node boundary", () => {
    const view = tempEditor({ doc: doc(p("foo", em("bar"))), plugins: [decoPlugin([])] })
    updateDeco(view, [make("4-widget")])
    ist(view.dom.querySelectorAll("button").length, 1)
  })

  it("can remove a widget on a node boundary", () => {
    const dec = make("4-widget")
    const view = tempEditor({ doc: doc(p("foo", em("bar"))), plugins: [decoPlugin([dec])] })
    updateDeco(view, [], [dec])
    ist(view.dom.querySelector("button"), null)
  })

  it("can remove the class from a text node", () => {
    const dec = make("1-4-foo")
    const view = tempEditor({ doc: doc(p("abc")), plugins: [decoPlugin([dec])] })
    ist(view.dom.querySelector(".foo"))
    updateDeco(view, [], [dec])
    ist(view.dom.querySelector(".foo"), null)
  })

  it("can remove the class from part of a text node", () => {
    const dec = make("2-4-foo")
    const view = tempEditor({ doc: doc(p("abcd")), plugins: [decoPlugin([dec])] })
    ist(view.dom.querySelector(".foo"))
    updateDeco(view, [], [dec])
    ist(view.dom.querySelector(".foo"), null)
    ist(instanceOf(HTMLElement, view.dom.firstChild).innerHTML, "abcd")
  })

  it("can remove the class for part of a text node", () => {
    const dec = make("2-4-foo")
    const view = tempEditor({ doc: doc(p("abcd")), plugins: [decoPlugin([dec])] })
    ist(view.dom.querySelector(".foo"))
    updateDeco(view, [make("2-4-bar")], [dec])
    ist(view.dom.querySelector(".foo"), null)
    ist(view.dom.querySelector(".bar"))
  })

  it("draws a widget added in the middle of a text node", () => {
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin([])] })
    updateDeco(view, [make("3-widget")])
    ist(instanceOf(HTMLElement, view.dom.firstChild).textContent, "foωo")
  })

  it("can update a text node around a widget", () => {
    const view = tempEditor({ doc: doc(p("bar")), plugins: [decoPlugin(["3-widget"])] })
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(1, 2))
    ist(view.dom.querySelectorAll("button").length, 1)
    ist(instanceOf(HTMLElement, view.dom.firstChild).textContent, "aωr")
  })

  it("can update a text node with an inline decoration", () => {
    const view = tempEditor({ doc: doc(p("bar")), plugins: [decoPlugin(["1-3-foo"])] })
    view.dispatchUnsafe(view.state.tr.deleteUnsafe(1, 2))
    const foo = instanceOf(HTMLElement, view.dom.querySelector(".foo"))
    ist(foo)
    ist(foo.textContent, "a")
    ist(present(foo.nextSibling).textContent, "r")
  })

  it("correctly redraws a partially decorated node when a widget is added", () => {
    const view = tempEditor({ doc: doc(p("one", em("two"))), plugins: [decoPlugin(["1-6-foo"])] })
    updateDeco(view, [make("6-widget")])
    const foos = view.dom.querySelectorAll(".foo")
    ist(foos.length, 2)
    ist(foos[0].textContent, "one")
    ist(foos[1].textContent, "tw")
  })

  it("correctly redraws when skipping split text node", () => {
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin(["3-widget", "3-4-foo"])] })
    updateDeco(view, [make("4-widget")])
    ist(view.dom.querySelectorAll("button").length, 2)
  })

  it("drops removed node decorations from the view", () => {
    const deco = Decoration.node(1, 6, { class: "cls" })
    const view = tempEditor({ doc: doc(blockquote(p("foo"), p("bar"))), plugins: [decoPlugin([deco])] })
    updateDeco(view, [], [deco])
    ist(!view.dom.querySelector(".cls"))
  })

  it("can update a node's attributes without replacing the node", () => {
    const deco = Decoration.node(0, 5, { title: "title", class: "foo" })
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin([deco])] })
    const para = instanceOf(HTMLElement, view.dom.querySelector("p"))
    updateDeco(view, [Decoration.node(0, 5, { class: "foo bar" })], [deco])
    ist(view.dom.querySelector("p"), para)
    ist(para.className, "foo bar")
    ist(!para.title)
  })

  it("can add and remove CSS custom properties from a node", () => {
    const deco = Decoration.node(0, 5, { style: "--my-custom-property:36px" })
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin([deco])] })
    ist(present(view.dom.querySelector("p")).style.getPropertyValue("--my-custom-property"), "36px")
    updateDeco(view, [], [deco])
    ist(present(view.dom.querySelector("p")).style.getPropertyValue("--my-custom-property"), "")
  })

  it("updates decorated nodes even if a widget is added before them", () => {
    const view = tempEditor({ doc: doc(p("a"), p("b")), plugins: [decoPlugin([])] })
    const lastP = view.dom.querySelectorAll("p")[1]
    updateDeco(view, [make("3-widget"), Decoration.node(3, 6, { style: "color: red" })])
    ist(lastP.style.color, "red")
  })

  it("doesn't redraw nodes when a widget before them is replaced", () => {
    const w0 = make("3-widget")
    const view = tempEditor({ doc: doc(h1("a"), p("b")), plugins: [decoPlugin([w0])] })
    const initialP = view.dom.querySelector("p")
    view.dispatchUnsafe(
      view.state.tr.setMeta("updateDecorations", { add: [make("3-widget")], remove: [w0] }).insertTextUnsafe("c", 5)
    )
    ist(view.dom.querySelector("p"), initialP)
  })

  it("can add and remove inline style", () => {
    const deco = Decoration.inline(1, 6, { style: "color: rgba(0,10,200,.4); text-decoration: underline" })
    const view = tempEditor({ doc: doc(p("al", img(), "lo")), plugins: [decoPlugin([deco])] })
    ist(/rgba/.test(present(view.dom.querySelector("img")).style.color))
    ist(
      instanceOf(HTMLElement, present(view.dom.querySelector("img")).previousSibling).style.textDecoration,
      "underline"
    )
    updateDeco(view, [], [deco])
    ist(present(view.dom.querySelector("img")).style.color, "")
    ist(present(view.dom.querySelector("img")).style.textDecoration, "")
  })

  it("passes decorations to a node view", () => {
    let current = ""
    const view = tempEditor({
      doc: doc(p("foo"), hr()),
      plugins: [decoPlugin([])],
      nodeViews: {
        horizontal_rule: () => ({
          dom: document.createElement("hr"),
          update(_, decos) {
            current = decos.map((deco) => deco.spec.name).join()
            return false
          }
        })
      }
    })
    const decoration = Decoration.node(5, 6, {}, { name: "a" })
    updateDeco(view, [decoration], [])
    ist(current, "a")
    updateDeco(view, [Decoration.node(5, 6, {}, { name: "b" }), Decoration.node(5, 6, {}, { name: "c" })], [decoration])
    ist(current, "b,c")
  })

  it("draws the specified marks around a widget", () => {
    const view = tempEditor({
      doc: doc(p("foobar")),
      plugins: [decoPlugin([Decoration.widget(4, document.createElement("img"), { marks: [schema.markUnsafe("em")] })])]
    })
    ist(view.dom.querySelector("em img"))
  })

  it("draws widgets inside the marks for their side", () => {
    const view = tempEditor({
      doc: doc(p(em("foo"), strong("bar"))),
      plugins: [
        decoPlugin([Decoration.widget(4, document.createElement("img"), { side: -1 })]),
        decoPlugin([Decoration.widget(4, document.createElement("br"))]),
        decoPlugin([Decoration.widget(7, document.createElement("span"), { side: 1 })])
      ]
    })
    ist(view.dom.querySelector("em img"))
    ist(!view.dom.querySelector("strong img"))
    ist(view.dom.querySelector("strong br"))
    ist(!view.dom.querySelector("em br"))
    ist(!view.dom.querySelector("strong span"))
  })

  it("draws decorations inside node views", () => {
    const view = tempEditor({
      doc: doc(p("foo")),
      nodeViews: {
        paragraph() {
          const element = document.createElement("p")
          return { dom: element, contentDOM: element }
        }
      },
      plugins: [decoPlugin([Decoration.widget(2, document.createElement("img"))])]
    })
    ist(view.dom.querySelector("img"))
  })

  it("can delay widget drawing to render time", () => {
    const view = tempEditor({
      doc: doc(p("hi")),
      decorations(state) {
        return DecorationSet.create(state.doc, [
          Decoration.widget(3, (view) => {
            ist(view.state, state)
            const elt = document.createElement("span")
            elt.textContent = "!"
            return elt
          })
        ])
      }
    })
    ist(view.dom.textContent, "hi!")
  })

  it("supports widgets querying their own position", () => {
    let get: () => Option.Option<number> = Option.none
    tempEditor({
      doc: doc(p("hi")),
      decorations(state) {
        return DecorationSet.create(state.doc, [
          Decoration.widget(3, (_view, getPos) => {
            ist(getSome(getPos()), 3)
            get = getPos
            return document.createElement("button")
          })
        ])
      }
    })
    ist(getSome(get()), 3)
  })

  it("doesn't redraw widgets with matching keys", () => {
    const view = tempEditor({
      doc: doc(p("hi")),
      decorations(state) {
        return DecorationSet.create(state.doc, [Decoration.widget(2, mkButton, { key: "myButton" })])
      }
    })
    const widgetDOM = view.dom.querySelector("button")
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("!", 2, 2))
    ist(view.dom.querySelector("button"), widgetDOM)
  })

  it("doesn't redraw widgets with identical specs", () => {
    const view = tempEditor({
      doc: doc(p("hi")),
      decorations(state) {
        return DecorationSet.create(state.doc, [Decoration.widget(2, toDOM, { side: 1 })])
      }
    })
    const widgetDOM = view.dom.querySelector("button")
    view.dispatchUnsafe(view.state.tr.insertTextUnsafe("!", 2, 2))
    ist(view.dom.querySelector("button"), widgetDOM)
  })

  it("doesn't get confused by split text nodes", () => {
    const view = tempEditor({
      doc: doc(p("abab")),
      decorations(state) {
        return state.selection.from <= 1
          ? DecorationSet.empty
          : DecorationSet.create(view.state.doc, [
              Decoration.inline(1, 2, { class: "foo" }),
              Decoration.inline(3, 4, { class: "foo" })
            ])
      }
    })
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(view.state.doc, 5)))
    ist(view.dom.textContent, "abab")
  })

  it("only draws inline decorations on the innermost level", () => {
    const docSchema = thingSchema()
    const view = tempEditor({
      doc: docSchema.nodeUnsafe("doc", undefined, [
        docSchema.textUnsafe("abc"),
        docSchema.nodeUnsafe("thing", undefined, [docSchema.textUnsafe("def")]),
        docSchema.textUnsafe("ghi")
      ]),
      decorations: (editorState) => DecorationSet.create(editorState.doc, [Decoration.inline(1, 10, { class: "dec" })])
    })
    const styled = view.dom.querySelectorAll(".dec")
    ist(styled.length, 3)
    ist(globalThis.Array.prototype.map.call(styled, (node) => node.textContent).join(), "bc,def,gh")
    ist(present(styled[1].parentNode).nodeName, "STRONG")
  })

  it("can handle inline decorations ending on inline node boundaries", () => {
    const docSchema = thingSchema()
    const view = tempEditor({
      doc: docSchema.nodeUnsafe("doc", undefined, [
        docSchema.nodeUnsafe("thing", undefined, docSchema.textUnsafe("abc")),
        docSchema.textUnsafe("def")
      ]),
      decorations: (editorState) => DecorationSet.create(editorState.doc, [Decoration.inline(3, 5, { class: "c" })])
    })
    ist(view.dom.querySelectorAll(".c").length, 1)
  })

  it("can handle nodeName decoration overlapping with classes", () => {
    const view = tempEditor({
      doc: doc(p("one two three")),
      plugins: [decoPlugin([Decoration.inline(2, 13, { class: "foo" }), Decoration.inline(5, 8, { nodeName: "em" })])]
    })
    ist(
      instanceOf(HTMLElement, view.dom.firstChild).innerHTML,
      'o<span class="foo">ne </span><em class="foo">two</em><span class="foo"> thre</span>e'
    )
  })

  it("can handle combining decorations from parent editors in child editors", () => {
    let decosFromFirstEditor: DecorationSource = DecorationSet.empty
    let view = tempEditor({
      doc: doc(p("one two three")),
      plugins: [
        decoPlugin([Decoration.inline(2, 13, { class: "foo" })]),
        decoPlugin([Decoration.inline(2, 13, { class: "bar" })])
      ],
      nodeViews: {
        paragraph: (_node, _view, _getPos, _decos, innerDecos) => {
          decosFromFirstEditor = innerDecos
          return { dom: document.createElement("p") }
        }
      }
    })

    view = tempEditor({
      doc: doc(p("one two three")),
      plugins: [decoPlugin([Decoration.inline(1, 12, { class: "baz" })])],
      decorations: () => decosFromFirstEditor
    })

    ist(view.dom.querySelectorAll(".foo").length, 1)
    ist(view.dom.querySelectorAll(".bar").length, 1)
    ist(view.dom.querySelectorAll(".baz").length, 1)
  })

  // prosemirror-view 1.42.3
  it("keeps a widget's own contenteditable attribute", () => {
    const widget = document.createElement("span")
    widget.setAttribute("contenteditable", "true")
    const view = tempEditor({ doc: doc(p("foo")), plugins: [decoPlugin([Decoration.widget(2, widget)])] })
    const drawn = present(view.dom.querySelector(".ProseMirror-widget"))
    ist(drawn.getAttribute("contenteditable"), "true")
  })
})
