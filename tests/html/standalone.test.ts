import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import { assert, describe, it } from "@effect/vitest"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import { DocSchema, DOMSpecError, type Node } from "@thomasfosterau/effect-richtext/Model"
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

const thrownName = (transform: () => void): string =>
  Result.match(Result.try(transform), {
    onSuccess: () => "no error",
    onFailure: (error) => (Predicate.hasProperty(error, "name") ? String(error.name) : "unnamed")
  })

describe("makeDocument", () => {
  it("serializes like the DOM", () => {
    docs.forEach((node) => ist(Html.toHTML(node, { document: standalone }), Html.toHTML(node)))
  })

  it("escapes attributes as browsers do", () => {
    // happy-dom leaves `<`, `>` and no-break spaces in attribute values unescaped.
    ist(
      Html.toHTML(doc(p(a({ href: "?a<b>c", title: "t\u00a0t" }, "x"))), { document: standalone }),
      '<p><a href="?a&lt;b&gt;c" title="t&nbsp;t">x</a></p>'
    )
  })

  it("parses like the DOM", () => {
    docs.forEach((node) => {
      const html = Html.toHTML(node)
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

  it("ends abruptly closed empty comments at once", () => {
    ist(Html.fromHTMLUnsafe(schema, "<p><!-->a<!--->b<!-- c -->d</p>", { document: standalone }), doc(p("abd")), eq)
  })

  it("rejects comment data that could break out during serialization", () => {
    const div = standalone.createElement("div")
    const invalid = [
      "two--dashes",
      "--><img src=x onerror=alert(1)>",
      "><img src=x onerror=alert(1)>",
      "-><img src=x onerror=alert(1)>",
      "trailing-"
    ]
    invalid.forEach((data) => {
      div.replaceChildren(standalone.createComment(data))
      ist(
        thrownName(() => div.innerHTML),
        "InvalidCharacterError"
      )
    })
    div.replaceChildren(standalone.createComment(" ordinary comment "))
    ist(div.innerHTML, "<!-- ordinary comment -->")
  })

  it("reads malformed integer attributes leniently", () => {
    const parsed = Html.fromHTMLUnsafe(
      schema,
      '<ol start="x"><li><p>a</p></li></ol><ol start="3rd"><li><p>b</p></li></ol>',
      {
        document: standalone
      }
    )
    ist(parsed, doc(ol(li(p("a"))), ol({ order: 3 }, li(p("b")))), eq)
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

  it("rejects element and attribute names a browser's DOM rejects", () => {
    const el = standalone.createElement("span")
    const svg = "http://www.w3.org/2000/svg"
    const invalid = ["", "img src=x", "a>b", "a/b", 'a"b', "a'b", "a=b", "a<b", "a\0b"]
    invalid.forEach((name) => {
      ist(
        thrownName(() => standalone.createElement(name)),
        "InvalidCharacterError"
      )
      ist(
        thrownName(() => standalone.createElementNS(svg, name)),
        "InvalidCharacterError"
      )
      ist(
        thrownName(() => el.setAttribute(name, "x")),
        "InvalidCharacterError"
      )
      ist(
        thrownName(() => el.setAttributeNS(null, name, "x")),
        "InvalidCharacterError"
      )
    })
    ;[":a", "a:", "a:b:c"].forEach((name) => {
      ist(
        thrownName(() => standalone.createElementNS(svg, name)),
        "InvalidCharacterError"
      )
      ist(
        thrownName(() => el.setAttributeNS("urn:x", name, "x")),
        "InvalidCharacterError"
      )
    })
    el.setAttribute("data-x", "1")
    el.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#a")
    ist(el.outerHTML, '<span data-x="1" xlink:href="#a"></span>')
  })

  it("parses the names its tokenizer accepts", () => {
    const el = standalone.createElement("div")
    el.innerHTML = '<p a"b=1 c<d=2>x</p>'
    ist(el.innerHTML, '<p a"b="1" c<d="2">x</p>')
  })

  it("refuses a toDOM name built from document data", () => {
    const loose = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: "block+" },
        element: {
          group: "block",
          content: "text*",
          attrs: { tag: { default: "p" }, attr: { default: "title" } },
          toDOM: (node) => [node.attrs.tag, { [node.attrs.attr]: "x" }, 0]
        },
        text: {}
      }
    })
    const render = (attrs: Record<string, string>) => () =>
      Html.toHTML(loose.nodeUnsafe("doc", {}, [loose.nodeUnsafe("element", attrs, [loose.textUnsafe("hi")])]), {
        document: standalone
      })
    ist(render({})(), '<p title="x">hi</p>')
    assert.throws(render({ tag: "img src=x onerror=alert(1)" }), DOMSpecError, /Invalid element name/)
    assert.throws(render({ attr: "onmouseover=alert(1)" }), DOMSpecError, /Invalid attribute name/)
  })
})
