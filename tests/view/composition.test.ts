// Ported from prosemirror-view/test/webtest-composition.ts (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import type { EditorState } from "@thomasfosterau/effect-richtext/State"
import { Plugin } from "@thomasfosterau/effect-richtext/State"
import { code, doc, em, eq, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
import type { EditorView } from "@thomasfosterau/effect-richtext/View"
import { __endComposition, Decoration, DecorationSet } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf, present } from "../utils/present.ts"
import { findTextNode, flush, requireFocus, tempEditor } from "./helpers.ts"

function event(pm: EditorView, type: string) {
  pm.dom.dispatchEvent(new CompositionEvent(type))
}

function edit(node: Text, text = "", from = node.data.length, to = from) {
  const val = node.data
  node.nodeValue = val.slice(0, from) + text + val.slice(to)
  present(document.getSelection()).collapse(node, from + text.length)
  return node
}

function hasCompositionNode(_pm: EditorView) {
  const withDesc = (node: globalThis.Node): Option.Option<globalThis.Node> =>
    node.pmViewDesc ? Option.some(node) : Option.flatMap(Option.fromNullishOr(node.parentNode), withDesc)
  return Option.flatMap(Option.fromNullishOr(present(document.getSelection()).focusNode), withDesc).pipe(
    Option.exists((node) => node.pmViewDesc?.constructor.name == "CompositionViewDesc")
  )
}

function compose(pm: EditorView, start: () => Text, update: ((node: Text) => void)[], options: any = {}) {
  event(pm, "compositionstart")
  ist(pm.composing)
  const sel = present(document.getSelection())
  const node = start()
  // -1 checks the state before the first update.
  Array.range(-1, update.length - 1).forEach((index) => {
    if (index >= 0) update[index](node)
    const { focusNode, focusOffset } = sel
    flush(pm)

    if (options.cancel && index == update.length - 1) {
      ist(!hasCompositionNode(pm))
    } else {
      ist(node.parentNode && pm.dom.contains(node.parentNode))
      ist(sel.focusNode, focusNode)
      ist(sel.focusOffset, focusOffset)
      if (options.node) ist(hasCompositionNode(pm))
    }
  })
  event(pm, "compositionend")
  if (options.end) {
    options.end(node)
    flush(pm)
  }
  __endComposition(pm)
  ist(!pm.composing)
  ist(!hasCompositionNode(pm))
}

function wordDeco(state: EditorState) {
  const re = /\w+/g,
    deco: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (node.isText) {
      globalThis.Array.from(node.textContent.matchAll(re)).forEach((match) => {
        deco.push(Decoration.inline(pos + match.index, pos + match.index + match[0].length, { class: "word" }))
      })
    }
  })
  return DecorationSet.create(state.doc, deco)
}

const wordHighlighter = new Plugin({
  props: { decorations: wordDeco }
})

function widgets(positions: number[], sides: number[]) {
  return new Plugin({
    state: {
      init(state) {
        const deco = positions.map((position, index) =>
          Decoration.widget(
            position,
            () => {
              const element = document.createElement("var")
              element.textContent = "×"
              return element
            },
            { side: sides[index] }
          )
        )
        return DecorationSet.create(present(state.doc), deco)
      },
      apply(tr, deco) {
        return deco.map(tr.mapping, tr.doc)
      }
    },
    props: {
      decorations(this: Plugin, state) {
        return Option.getOrNull(this.getState(state))
      }
    }
  })
}

describe("EditorView composition", () => {
  it("supports composition in an empty block", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("<a>")) }))
    compose(
      pm,
      () => edit(present(pm.dom.firstChild).appendChild(document.createTextNode("a"))),
      [(text) => edit(text, "b"), (text) => edit(text, "c")],
      { node: true }
    )
    ist(pm.state.doc, doc(p("abc")), eq)
  })

  it("supports composition at end of block", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("foo")) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "foo"))), [
      (text) => edit(text, "!"),
      (text) => edit(text, "?")
    ])
    ist(pm.state.doc, doc(p("foo!?")), eq)
  })

  it("supports composition at end of block in a new node", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("foo")) }))
    compose(
      pm,
      () => edit(present(pm.dom.firstChild).appendChild(document.createTextNode("!"))),
      [(text) => edit(text, "?")],
      {
        node: true
      }
    )
    ist(pm.state.doc, doc(p("foo!?")), eq)
  })

  it("supports composition at start of block in a new node", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("foo")) }))
    compose(
      pm,
      () => {
        const childNode = present(pm.dom.firstChild)
        return edit(childNode.insertBefore(document.createTextNode("!"), childNode.firstChild))
      },
      [(text) => edit(text, "?")],
      { node: true }
    )
    ist(pm.state.doc, doc(p("!?foo")), eq)
  })

  it("supports composition inside existing text", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("foo")) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "foo"))), [
      (text) => edit(text, "x", 1),
      (text) => edit(text, "y", 2),
      (text) => edit(text, "z", 3)
    ])
    ist(pm.state.doc, doc(p("fxyzoo")), eq)
  })

  it("can deal with Android-style newline-after-composition", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("abcdef")) }))
    compose(
      pm,
      () => edit(getSome(findTextNode(pm.dom, "abcdef"))),
      [(text) => edit(text, "x", 3), (text) => edit(text, "y", 4)],
      {
        end: (text: Text) => {
          const line = pm.dom.appendChild(document.createElement("div"))
          line.textContent = "def"
          text.nodeValue = "abcxy"
          present(document.getSelection()).collapse(line, 0)
        }
      }
    )
    ist(pm.state.doc, doc(p("abcxy"), p("def")), eq)
  })

  it("handles replacement of existing words", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one two three")) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "one two three")), "five", 4, 7), [
      (text) => edit(text, "seven", 4, 8),
      (text) => edit(text, "zero", 4, 9)
    ])
    ist(pm.state.doc, doc(p("one zero three")), eq)
  })

  it("handles composition inside marks", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one ", em("two"))) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "two")), "o"), [
      (text) => edit(text, "o"),
      (text) => edit(text, "w")
    ])
    ist(pm.state.doc, doc(p("one ", em("twooow"))), eq)
  })

  it("handles composition in a mark that has multiple children", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one ", em("two", strong(" three")))) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "two")), "o"), [
      (text) => edit(text, "o"),
      (text) => edit(text, "w")
    ])
    ist(pm.state.doc, doc(p("one ", em("twooow", strong(" three")))), eq)
  })

  it("supports composition in a cursor wrapper", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("<a>")) }))
    pm.dispatchUnsafe(pm.state.tr.addStoredMark(schema.marks.em.createUnsafe()))
    compose(
      pm,
      () => edit(present(pm.dom.firstChild).appendChild(document.createTextNode("")), "a"),
      [(text) => edit(text, "b"), (text) => edit(text, "c")],
      { node: true }
    )
    ist(pm.state.doc, doc(p(em("abc"))), eq)
  })

  it("handles composition in a multi-child mark with a cursor wrapper", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one ", em("two<a>", strong(" three")))) }))
    pm.dispatchUnsafe(pm.state.tr.addStoredMark(schema.marks.code.createUnsafe()))
    const emNode = present(pm.dom.querySelector("em"))
    compose(
      pm,
      () => edit(emNode.insertBefore(document.createTextNode(""), emNode.querySelector("strong")), "o"),
      [(text) => edit(text, "o"), (text) => edit(text, "w")],
      { node: true }
    )
    ist(pm.state.doc, doc(p("one ", em("two", code("oow"), strong(" three")))), eq)
  })

  it("doesn't get interrupted by changes in decorations", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("foo ...")), plugins: [wordHighlighter] }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, " ..."))), [(text) => edit(text, "hi", 1, 4)])
    ist(pm.state.doc, doc(p("foo hi")), eq)
  })

  it("works inside highlighted text", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one two")), plugins: [wordHighlighter] }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "one")), "x"), [
      (text) => edit(text, "y"),
      (text) => edit(text, ".")
    ])
    ist(pm.state.doc, doc(p("onexy. two")), eq)
  })

  it("can handle compositions spanning multiple nodes", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one two")), plugins: [wordHighlighter] }))
    compose(
      pm,
      () => edit(getSome(findTextNode(pm.dom, "two")), "a"),
      [(text) => edit(text, "b"), (text) => edit(text, "c")],
      {
        end: (text: Text) => {
          present(present(text.parentNode).previousSibling).remove()
          present(present(text.parentNode).previousSibling).remove()
          return edit(text, "xyzone ", 0)
        }
      }
    )
    ist(pm.state.doc, doc(p("xyzone twoabc")), eq)
  })

  it("doesn't overwrite widgets next to the composition", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("")), plugins: [widgets([1, 1], [-1, 1])] }))
    compose(
      pm,
      () => {
        const childNode = present(pm.dom.firstChild)
        return edit(childNode.insertBefore(document.createTextNode("a"), childNode.lastChild))
      },
      [(text) => edit(text, "b", 0, 1)],
      {
        end: () => {
          ist(pm.dom.querySelectorAll("var").length, 2)
        }
      }
    )
    ist(pm.state.doc, doc(p("b")), eq)
  })

  it("cancels composition when a change fully overlaps with it", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one"), p("two"), p("three")) }))
    compose(
      pm,
      () => edit(getSome(findTextNode(pm.dom, "two")), "x"),
      [() => pm.dispatchUnsafe(pm.state.tr.insertTextUnsafe("---", 3, 13))],
      { cancel: true }
    )
    ist(pm.state.doc, doc(p("on---hree")), eq)
  })

  it("cancels composition when a change partially overlaps with it", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one"), p("two"), p("three")) }))
    compose(
      pm,
      () => edit(getSome(findTextNode(pm.dom, "two")), "x", 0),
      [() => pm.dispatchUnsafe(pm.state.tr.insertTextUnsafe("---", 7, 15))],
      { cancel: true }
    )
    ist(pm.state.doc, doc(p("one"), p("x---ee")), eq)
  })

  it("cancels composition when a change happens inside of it", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one"), p("two"), p("three")) }))
    compose(
      pm,
      () => edit(getSome(findTextNode(pm.dom, "two")), "x", 0),
      [() => pm.dispatchUnsafe(pm.state.tr.insertTextUnsafe("!", 7, 8))],
      { cancel: true }
    )
    ist(pm.state.doc, doc(p("one"), p("x!wo"), p("three")), eq)
  })

  it("doesn't cancel composition when a change happens elsewhere", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one"), p("two"), p("three")) }))
    compose(pm, () => edit(getSome(findTextNode(pm.dom, "two")), "x", 0), [
      (text) => edit(text, "y", 1),
      () => pm.dispatchUnsafe(pm.state.tr.insertTextUnsafe("!", 2, 3)),
      (text) => edit(text, "z", 2)
    ])
    ist(pm.state.doc, doc(p("o!e"), p("xyztwo"), p("three")), eq)
  })

  it("handles compositions rapidly following each other", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one"), p("two")) }))
    event(pm, "compositionstart")
    const one = getSome(findTextNode(pm.dom, "one"))
    edit(one, "!")
    flush(pm)
    event(pm, "compositionend")
    one.nodeValue = "one!!"
    const L2 = pm.dom.lastChild
    event(pm, "compositionstart")
    const two = getSome(findTextNode(pm.dom, "two"))
    ist(pm.dom.lastChild, L2)
    edit(two, ".")
    flush(pm)
    ist(present(document.getSelection()).focusNode, two)
    ist(present(document.getSelection()).focusOffset, 4)
    ist(pm.composing)
    event(pm, "compositionend")
    flush(pm)
    ist(pm.state.doc, doc(p("one!!"), p("two.")), eq)
  })

  it("can handle cross-paragraph compositions", () => {
    const pm = requireFocus(tempEditor({ doc: doc(p("one <a>two"), p("three"), p("four<b> five")) }))
    compose(pm, () => {
      const target = instanceOf(Text, present(pm.dom.firstChild).firstChild)
      target.nodeValue = "one A five"
      present(document.getSelection()).collapse(target, 5)
      return target
    }, [(text) => edit(text, "B", 4, 5), (text) => edit(text, "C", 4, 5)])
    ist(pm.state.doc, doc(p("one C five")), eq)
  })
})
