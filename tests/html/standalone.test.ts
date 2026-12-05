import { describe, it } from "@effect/vitest"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import { DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import {
  a,
  blockquote,
  br,
  code,
  code_block,
  doc,
  em,
  eq,
  h1,
  h2,
  hr,
  img,
  li,
  ol,
  p,
  schema,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

const standalone = Html.makeDocument()

const docs: ReadonlyArray<Node<any>> = [
  doc(p("plain")),
  doc(h1("Title"), p("one ", em("two ", strong("three")), " four"), hr()),
  doc(p("a & b < c > d   \"quoted\" 'single'")),
  doc(p(a({ href: 'https://x.test/?a=1&b="2"', title: "t" }, "link"))),
  doc(blockquote(p("x", br(), "y")), ul(li(p("a")), li(p("b", code("c"))))),
  doc(ol({ order: 3 }, li(p("three")), li(h2("four"))), code_block("let x = 1 < 2\n  && y")),
  doc(p(img({ src: "i.png", alt: "alt", title: "a&b" }), "after"))
]

describe("makeDocument", () => {
  it("serializes like the DOM", () => {
    docs.forEach((d) => ist(Html.toHTML(d, { document: standalone }), Html.toHTML(d)))
  })

  it("escapes attributes as browsers do", () => {
    // happy-dom leaves `<`, `>` and no-break spaces in attribute values unescaped.
    ist(
      Html.toHTML(doc(p(a({ href: "?a<b>c", title: "t\u00a0t" }, "x"))), { document: standalone }),
      '<p><a href="?a&lt;b&gt;c" title="t&nbsp;t">x</a></p>'
    )
  })

  it("parses like the DOM", () => {
    docs.forEach((d) => {
      const html = Html.toHTML(d)
      ist(Html.fromHTMLUnsafe(schema, html, { document: standalone }), Html.fromHTMLUnsafe(schema, html), eq)
    })
  })

  it("parses HTML that leaves end tags implied", () => {
    const html = "<h1>T<p>one<p>two<ul><li>a<li>b</ul><ol><li><p>c</ol><blockquote>q</blockquote>"
    ist(Html.fromHTMLUnsafe(schema, html, { document: standalone }), Html.fromHTMLUnsafe(schema, html), eq)
  })

  it("decodes character references in text and attributes", () => {
    const parsed = Html.fromHTMLUnsafe(
      schema,
      '<p>&amp; &lt; &copy &#169; &#xa9; &bogus; <a href="?a=1&amp;b=2&c">x</a></p>',
      { document: standalone }
    )
    ist(parsed, doc(p("& < © © © &bogus; ", a({ href: "?a=1&b=2&c" }, "x"))), eq)
  })

  it("skips comments, doctypes and raw text elements", () => {
    const html = "<!doctype html><p>a<!-- <p>no</p> --><script>if (a < b) '<p>'</script><style>p{}</style>b</p>"
    ist(Html.fromHTMLUnsafe(schema, html, { document: standalone }), doc(p("ab")), eq)
  })

  it("keeps a pre's text, dropping its leading newline", () => {
    ist(Html.fromHTMLUnsafe(schema, "<pre>\n  a\n  b</pre>", { document: standalone }), doc(code_block("  a\n  b")), eq)
  })

  it("keeps inline styles", () => {
    const el = standalone.createElement("span")
    el.style.cssText = "font-weight:bold;  color : red"
    ist(el.getAttribute("style"), "font-weight: bold; color: red;")
    ist(el.style.getPropertyValue("color"), "red")
    ist(el.style.length, 2)
    const styled = DocSchema.makeUnsafe({
      nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*", toDOM: () => ["p", 0] }, text: {} },
      marks: {
        strong: {
          parseDOM: [{ style: "font-weight=bold" }],
          toDOM: () => ["span", { style: "font-weight: bold" }, 0]
        }
      }
    })
    const parsed = Html.fromHTMLUnsafe(styled, '<p>a<span style="font-weight:bold">b</span></p>', {
      document: standalone
    })
    ist(Html.toHTML(parsed, { document: standalone }), '<p>a<span style="font-weight: bold;">b</span></p>')
  })
})
