// Ported from prosemirror-view/test/webtest-clipboard.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../utils/ist.ts, ./view.js -> ./compat-view.ts, mocha describe/it ->
// @effect/vitest; type-only imports marked as such) and dprint formatting
import { describe, it } from "@effect/vitest"
import { Fragment, Schema, Slice } from "@thomasfosterau/effect-richtext/compat/model"
import { NodeSelection, TextSelection } from "@thomasfosterau/effect-richtext/compat/state"
import { blockquote, br, doc, eq, hr, li, ol, p, strong, ul } from "@thomasfosterau/effect-richtext/compat/test-builder"
import ist from "../utils/ist.ts"
import { tagsOf } from "../utils/tags.ts"
import { tempEditor } from "./compat-view.ts"

import { __parseFromClipboard as parseFromClipboard } from "@thomasfosterau/effect-richtext/compat/view"

function tableSchema() {
  return new Schema({
    nodes: {
      td: { content: "text*", toDOM: () => ["td", 0], parseDOM: [{ tag: "td" }] },
      tr: { content: "td+", toDOM: () => ["tr", 0], parseDOM: [{ tag: "tr" }] },
      table: { content: "tr+", toDOM: () => ["table", ["tbody", 0]], parseDOM: [{ tag: "table" }] },
      doc: { content: "table+" },
      text: {}
    }
  })
}

describe("Clipboard interface", () => {
  it("copies only the node for a node selection", () => {
    const docResult = doc(blockquote(p("a"), "<a>", hr()), p("b"))
    const view = tempEditor({ doc: docResult })
    const { dom } = view.serializeForClipboard(NodeSelection.create(docResult, tagsOf(docResult).a).content())
    ist(dom.innerHTML, '<hr data-pm-slice="0 0 []">')
    ist(
      parseFromClipboard(view, "", dom.innerHTML, false, docResult.resolve(1)),
      docResult.slice(tagsOf(docResult).a, tagsOf(docResult).a + 1),
      eq
    )
  })

  it("includes context for text selections", () => {
    const docResult = doc(blockquote(ul(li(p("fo<a>o"), p("b<b>ar")))))
    const view = tempEditor({ doc: docResult })
    const slice = TextSelection.create(docResult, tagsOf(docResult).a, tagsOf(docResult).b).content()
    const { dom, text } = view.serializeForClipboard(slice)
    ist(
      dom.innerHTML,
      '<li data-pm-slice="2 2 [&quot;blockquote&quot;,{},&quot;bullet_list&quot;,{}]"><p>o</p><p>b</p></li>'
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, false, docResult.resolve(1)),
      docResult.slice(tagsOf(docResult).a, tagsOf(docResult).b, true),
      eq
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, true, docResult.resolve(1)),
      new Slice(doc(p("o"), p("b")).content, 1, 1),
      eq
    )
  })

  it("preserves open nodes", () => {
    const docResult = doc(blockquote(blockquote(p("foo"))))
    const view = tempEditor({ doc: docResult })
    const slice = new Slice(Fragment.from(docResult.firstChild), 1, 1)
    const html = view.serializeForClipboard(slice).dom.innerHTML
    const parsed = parseFromClipboard(view, "-", html, false, docResult.resolve(1))
    ist(parsed, slice, eq)
  })

  it("uses clipboardTextSerializer when given", () => {
    const view = tempEditor({
      doc: doc(p("hello")),
      clipboardTextSerializer(_) {
        return "OK"
      }
    })
    const { text } = view.serializeForClipboard(view.state.doc.slice(1, 6))
    ist(text, "OK")
  })

  it("can read external HTML", () => {
    const view = tempEditor(),
      $p = view.state.doc.resolve(1)
    ist(parseFromClipboard(view, "", "<p>hello</p><hr>", false, $p), new Slice(doc(p("hello"), hr()).content, 1, 0), eq)
    ist(
      parseFromClipboard(view, "", "<p>hello</p>bar", false, $p),
      new Slice(doc(p("hello"), p("bar")).content, 1, 1),
      eq
    )
  })

  it("will sanely clean up top-level nodes in HTML", () => {
    const view = tempEditor(),
      $p = view.state.doc.resolve(1)
    ist(
      parseFromClipboard(view, "", "<ul><li>foo</li></ul>bar<br>baz", false, $p),
      new Slice(doc(ul(li(p("foo"))), p("bar", br(), "baz")).content, 3, 1),
      eq
    )
    ist(
      parseFromClipboard(view, "", "<ul><li>foo</li></ul>bar<br><p>x</p>", false, $p),
      new Slice(doc(ul(li(p("foo"))), p("bar", br()), p("x")).content, 3, 1),
      eq
    )
    ist(
      parseFromClipboard(view, "", "<li>foo</li><li>bar</li><p>x</p>", false, $p),
      new Slice(doc(ol(li(p("foo")), li(p("bar"))), p("x")).content, 3, 1),
      eq
    )
  })

  it("only drops trailing br nodes in block parents", () => {
    const view = tempEditor()
    ist(
      parseFromClipboard(view, "", "<p><strong>a<br></strong> b</p>", false, view.state.doc.resolve(1)),
      new Slice(doc(p(strong("a"), strong(br), " b")).content, 1, 1),
      eq
    )
  })

  it("will call transformPastedHTML", () => {
    const view = tempEditor({
      transformPastedHTML(_) {
        return "abc"
      }
    })
    ist(parseFromClipboard(view, "", "def", false, view.state.doc.resolve(1)), new Slice(p("abc").content, 0, 0), eq)
  })

  it("will call transformPastedText", () => {
    const view = tempEditor({
      transformPastedText(_) {
        return "abc"
      }
    })
    ist(
      parseFromClipboard(view, "def", null, false, view.state.doc.resolve(1)),
      new Slice(doc(p("abc")).content, 1, 1),
      eq
    )
  })

  it("allows text parsing to be overridden with clipboardTextParser", () => {
    const view = tempEditor({
      clipboardTextParser(text) {
        return doc(p(text.toUpperCase())).slice(1, text.length + 1)
      }
    })
    ist(parseFromClipboard(view, "abc", null, false, view.state.doc.resolve(1)), new Slice(p("ABC").content, 0, 0), eq)
  })

  it("preserves attributes", () => {
    const docResult = doc(ol({ order: 3 }, li(p("f<a>o<b>o"))))
    const view = tempEditor({ doc: docResult })
    const { dom, text } = view.serializeForClipboard(
      TextSelection.create(docResult, tagsOf(docResult).a, tagsOf(docResult).b).content()
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, false, docResult.resolve(1)),
      docResult.slice(tagsOf(docResult).a, tagsOf(docResult).b, true),
      eq
    )
  })

  it("adds necessary wrappers for parsing", () => {
    const schema = tableSchema()
    const doc = schema.node("doc", null, [
      schema.node("table", null, [
        schema.node("tr", null, [
          schema.node("td", null, [schema.text("A")]),
          schema.node("td", null, [schema.text("B")])
        ])
      ])
    ])
    const view = tempEditor({ doc })
    const slice = doc.slice(3, 4, true)
    const html = view.serializeForClipboard(slice).dom.innerHTML
    ist(/<table/.test(html))
    ist(parseFromClipboard(view, "", html, false, doc.resolve(3)), slice, eq)
  })

  it("can parse content wrapped in comments", () => {
    const schema = tableSchema()
    const doc = schema.node("doc", null, [schema.node("table", null, [schema.node("tr", null, [schema.node("td")])])])
    const html = `<html><body><!--StartFragment--><table data-pm-slice="1 1 -2 []"><tbody><tr><td class="PROSEMIRROR_TABLE_TD_CLS" align="left"><p>123</p></td></tr><tr><td class="PROSEMIRROR_TABLE_TD_CLS" align="left"><p>123</p></td></tr></tbody></table><!--EndFragment--></body></html>`
    ist(
      parseFromClipboard(tempEditor({ doc }), "", html, false, doc.resolve(1)) + "",
      '<tr(td("123")), tr(td("123"))>(1,1)'
    )
  })
})
