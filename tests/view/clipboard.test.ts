// Ported from prosemirror-view/test/webtest-clipboard.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { Content, DocSchema, Fragment, Slice } from "@thomasfosterau/effect-richtext/Model"
import { NodeSelection, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { blockquote, br, doc, eq, hr, li, ol, p, strong, tagsOf, ul } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { tempEditor } from "./helpers.ts"
import * as UrlPolicy from "@thomasfosterau/effect-richtext/UrlPolicy"

import { __parseFromClipboard } from "@thomasfosterau/effect-richtext/View"

const embedContext = (url: string) => `<p data-pm-slice='1 1 ["embed",{"url":"${url}"}]'>hi</p>`

const parseFromClipboard = (...args: Parameters<typeof __parseFromClipboard>) =>
  getSome(__parseFromClipboard(...args), "expected a pasted slice")

function tableSchema() {
  return DocSchema.makeUnsafe({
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
    const taggedNode = doc(blockquote(p("a"), "<a>", hr()), p("b"))
    const view = tempEditor({ doc: taggedNode })
    const { dom } = view.serializeForClipboard(NodeSelection.createUnsafe(taggedNode, tagsOf(taggedNode).a).content())
    ist(dom.innerHTML, '<hr data-pm-slice="0 0 []">')
    ist(
      parseFromClipboard(view, "", dom.innerHTML, false, taggedNode.resolveUnsafe(1)),
      taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).a + 1),
      eq
    )
  })

  it("includes context for text selections", () => {
    const taggedNode = doc(blockquote(ul(li(p("fo<a>o"), p("b<b>ar")))))
    const view = tempEditor({ doc: taggedNode })
    const slice = TextSelection.createUnsafe(taggedNode, tagsOf(taggedNode).a, tagsOf(taggedNode).b).content()
    const { dom, text } = view.serializeForClipboard(slice)
    ist(
      dom.innerHTML,
      '<li data-pm-slice="2 2 [&quot;blockquote&quot;,{},&quot;bullet_list&quot;,{}]"><p>o</p><p>b</p></li>'
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, false, taggedNode.resolveUnsafe(1)),
      taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b, true),
      eq
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, true, taggedNode.resolveUnsafe(1)),
      new Slice(doc(p("o"), p("b")).content, 1, 1),
      eq
    )
  })

  it("preserves open nodes", () => {
    const taggedNode = doc(blockquote(blockquote(p("foo"))))
    const view = tempEditor({ doc: taggedNode })
    const slice = new Slice(Fragment.from(taggedNode.content.content[0]), 1, 1)
    const html = view.serializeForClipboard(slice).dom.innerHTML
    const parsed = parseFromClipboard(view, "-", html, false, taggedNode.resolveUnsafe(1))
    ist(parsed, slice, eq)
  })

  it("uses clipboardTextSerializer when given", () => {
    const view = tempEditor({
      doc: doc(p("hello")),
      clipboardTextSerializer(_) {
        return "OK"
      }
    })
    const { text } = view.serializeForClipboard(view.state.doc.sliceUnsafe(1, 6))
    ist(text, "OK")
  })

  it("can read external HTML", () => {
    const view = tempEditor(),
      $p = view.state.doc.resolveUnsafe(1)
    ist(parseFromClipboard(view, "", "<p>hello</p><hr>", false, $p), new Slice(doc(p("hello"), hr()).content, 1, 0), eq)
    ist(
      parseFromClipboard(view, "", "<p>hello</p>bar", false, $p),
      new Slice(doc(p("hello"), p("bar")).content, 1, 1),
      eq
    )
  })

  it("will sanely clean up top-level nodes in HTML", () => {
    const view = tempEditor(),
      $p = view.state.doc.resolveUnsafe(1)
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
      parseFromClipboard(view, "", "<p><strong>a<br></strong> b</p>", false, view.state.doc.resolveUnsafe(1)),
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
    ist(
      parseFromClipboard(view, "", "def", false, view.state.doc.resolveUnsafe(1)),
      new Slice(p("abc").content, 0, 0),
      eq
    )
  })

  it("will call transformPastedText", () => {
    const view = tempEditor({
      transformPastedText(_) {
        return "abc"
      }
    })
    ist(
      parseFromClipboard(view, "def", "", false, view.state.doc.resolveUnsafe(1)),
      new Slice(doc(p("abc")).content, 1, 1),
      eq
    )
  })

  it("allows text parsing to be overridden with clipboardTextParser", () => {
    const view = tempEditor({
      clipboardTextParser(text) {
        return Option.some(doc(p(text.toUpperCase())).sliceUnsafe(1, text.length + 1))
      }
    })
    ist(
      parseFromClipboard(view, "abc", "", false, view.state.doc.resolveUnsafe(1)),
      new Slice(p("ABC").content, 0, 0),
      eq
    )
  })

  it("preserves attributes", () => {
    const taggedNode = doc(ol({ order: 3 }, li(p("f<a>o<b>o"))))
    const view = tempEditor({ doc: taggedNode })
    const { dom, text } = view.serializeForClipboard(
      TextSelection.createUnsafe(taggedNode, tagsOf(taggedNode).a, tagsOf(taggedNode).b).content()
    )
    ist(
      parseFromClipboard(view, text, dom.innerHTML, false, taggedNode.resolveUnsafe(1)),
      taggedNode.sliceUnsafe(tagsOf(taggedNode).a, tagsOf(taggedNode).b, true),
      eq
    )
  })

  it("adds necessary wrappers for parsing", () => {
    const docSchema = tableSchema()
    const doc = docSchema.nodeUnsafe("doc", undefined, [
      docSchema.nodeUnsafe("table", undefined, [
        docSchema.nodeUnsafe("tr", undefined, [
          docSchema.nodeUnsafe("td", undefined, [docSchema.textUnsafe("A")]),
          docSchema.nodeUnsafe("td", undefined, [docSchema.textUnsafe("B")])
        ])
      ])
    ])
    const view = tempEditor({ doc })
    const slice = doc.sliceUnsafe(3, 4, true)
    const html = view.serializeForClipboard(slice).dom.innerHTML
    ist(/<table/.test(html))
    ist(parseFromClipboard(view, "", html, false, doc.resolveUnsafe(3)), slice, eq)
  })

  it("can parse content wrapped in comments", () => {
    const docSchema = tableSchema()
    const doc = docSchema.nodeUnsafe("doc", undefined, [
      docSchema.nodeUnsafe("table", undefined, [docSchema.nodeUnsafe("tr", undefined, [docSchema.nodeUnsafe("td")])])
    ])
    const html = `<html><body><!--StartFragment--><table data-pm-slice="1 1 -2 []"><tbody><tr><td class="PROSEMIRROR_TABLE_TD_CLS" align="left"><p>123</p></td></tr><tr><td class="PROSEMIRROR_TABLE_TD_CLS" align="left"><p>123</p></td></tr></tbody></table><!--EndFragment--></body></html>`
    ist(
      parseFromClipboard(tempEditor({ doc }), "", html, false, doc.resolveUnsafe(1)) + "",
      '<tr(td("123")), tr(td("123"))>(1,1)'
    )
  })

  // prosemirror-view 1.42.3 (XSS): context attributes in a pasted
  // data-pm-slice go through the schema's validators.
  it("drops slice context whose attributes the schema rejects", () => {
    const docSchema = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.parse("block+") },
        paragraph: { group: "block", content: Content.parse("text*"), parseDOM: [{ tag: "p" }], toDOM: () => ["p", 0] },
        embed: {
          group: "block",
          content: Content.parse("block+"),
          attrs: {
            url: {
              default: "https://ok.example",
              validate: (input) => {
                if (!String(input).startsWith("https:")) throw new RangeError("bad url")
              }
            }
          },
          toDOM: (value) => ["div", { "data-url": value.attrs.url }, 0]
        },
        text: {}
      }
    })
    const node = docSchema.nodeUnsafe("doc", undefined, [docSchema.nodeUnsafe("paragraph")])
    const view = tempEditor({ doc: node })
    const evil = parseFromClipboard(view, "", embedContext("javascript:alert(1)"), false, node.resolveUnsafe(1))
    ist(getSome(evil.content.firstChild).type.name, "paragraph")
    const fine = getSome(
      parseFromClipboard(view, "", embedContext("https://fine.example"), false, node.resolveUnsafe(1)).content
        .firstChild
    )
    ist(fine.type.name, "embed")
    ist(fine.attrs.url, "https://fine.example")
  })

  // prosemirror-view 1.42.0
  it("applies style sheets in pasted HTML before parsing", () => {
    const view = tempEditor({ doc: doc(p("<a>")) })
    const html = '<style>.b { font-weight: bold }</style><p><span class="b">bold</span> plain</p>'
    ist(
      parseFromClipboard(view, "", html, false, view.state.doc.resolveUnsafe(1)),
      doc(p(strong("bold"), " plain")).sliceUnsafe(1, 11, true),
      eq
    )
  })

  it("drops links the clipboard URL policy refuses", () => {
    const view = tempEditor({
      doc: doc(p("<a>")),
      clipboardUrlPolicy: UrlPolicy.make({ schemes: ["https"] })
    })
    const html = '<p><a href="http://x">a</a> <a href="https://x">b</a></p>'
    const pasted = parseFromClipboard(view, "", html, false, view.state.doc.resolveUnsafe(1))
    ist(getSome(pasted.content.firstChild, "a paragraph").childCount, 2)
    ist(pasted.content.textBetween(0, pasted.content.size), "a b")
  })
})
