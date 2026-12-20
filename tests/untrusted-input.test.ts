// Untrusted HTML, JSON and Markdown: URL policy, parser bounds and table spans.
import { assert, describe, it } from "@effect/vitest"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  schema as markdownSchema
} from "@thomasfosterau/effect-richtext/Markdown"
import { DocSchema, imageUrlSchemes, isSafeUrl, linkUrlSchemes } from "@thomasfosterau/effect-richtext/Model"
import { linkSpec, marks, nodes, schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { schema as compatSchema } from "@thomasfosterau/effect-richtext/compat/schema-basic"
import { DOMParser as CompatDOMParser } from "@thomasfosterau/effect-richtext/compat/model"
import { TableMap } from "@thomasfosterau/effect-richtext/Tables"
import * as UrlPolicy from "@thomasfosterau/effect-richtext/UrlPolicy"
import ist from "./utils/ist.ts"
import { schema as tableSchema } from "./tables/build.ts"

const standalone = Html.makeDocument()

// Milliseconds to parse a tag with `n` attributes.
const timeManyAttributes = (n: number) => {
  const attrs = Array.from({ length: n }, (_, i) => ` a${i}="${i}"`).join("")
  const div = standalone.createElement("div")
  const start = performance.now()
  div.innerHTML = `<p${attrs}>x</p>`
  const elapsed = performance.now() - start
  ist(div.querySelector("p")?.attributes.length, 1024)
  return elapsed
}

describe("isSafeUrl", () => {
  it("admits relative URLs and the default schemes", () => {
    ;["", "/a", "a/b", "?q", "#frag", "//example.com", "https://x", "HTTP://x", "mailto:a@b"].forEach((url) =>
      assert.isTrue(isSafeUrl(url), url)
    )
  })

  it("rejects other schemes however they are obfuscated", () => {
    ;[
      "javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "vbscript:x",
      "data:text/html,<script>alert(1)</script>"
    ].forEach((url) => assert.isFalse(isSafeUrl(url), url))
  })

  it("treats a colon after a non-scheme character as a relative URL", () => {
    assert.isTrue(isSafeUrl("./javascript:alert(1)"))
    assert.isTrue(isSafeUrl("a b:c"))
  })

  it("widens to the given schemes", () => {
    assert.isFalse(isSafeUrl("tel:1"))
    assert.isTrue(isSafeUrl("tel:1", { allowedSchemes: [...linkUrlSchemes, "tel"] }))
    assert.isFalse(isSafeUrl("https://x", { allowedSchemes: ["tel"] }))
  })

  it("admits only safe raster data URL media types", () => {
    const accepted = ["png", "jpeg", "gif", "webp", "avif"].map((type) => `data:image/${type};base64,AAAA`)
    accepted.forEach((url) => assert.isTrue(isSafeUrl(url, { allowedSchemes: imageUrlSchemes }), url))
    assert.isTrue(isSafeUrl(" \tDaTa:IMAGE/PNG;charset=utf-8;base64,AAAA", { allowedSchemes: imageUrlSchemes }))

    const rejected = [
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:text/html;base64,PHNjcmlwdD4=",
      "data:image/jpg;base64,AAAA",
      "data:;base64,AAAA",
      "da\tta:image/svg+xml;base64,PHN2Zz4=",
      "data:image/png;base64"
    ]
    rejected.forEach((url) => assert.isFalse(isSafeUrl(url, { allowedSchemes: imageUrlSchemes }), url))
  })
})

describe("the stock schemas' URL policy", () => {
  const evil = '<p><a href="javascript:alert(1)">x</a><img src="javascript:alert(2)"><a href="/ok">y</a></p>'

  it("drops unsafe links and images when parsing HTML", () => {
    ;[{}, { document: standalone }].forEach((options) => {
      const parsed = Html.fromHTMLUnsafe(schema, evil, options)
      ist(parsed.toString(), 'doc(paragraph("x", link("y")))')
      ist(Html.toHTML(parsed), '<p>x<a href="/ok">y</a></p>')
    })
  })

  it("keeps safe raster data: images and drops other media types", () => {
    ;[{}, { document: standalone }].forEach((options) => {
      ;["png", "jpeg", "gif", "webp", "avif"].forEach((type) => {
        const parsed = Html.fromHTMLUnsafe(schema, `<p><img src="data:image/${type};base64,AA=="></p>`, options)
        ist(parsed.toString(), "doc(paragraph(image))")
      })
      ;["data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PHNjcmlwdD4="].forEach((src) => {
        const parsed = Html.fromHTMLUnsafe(schema, `<p><img src="${src}"></p>`, options)
        ist(parsed.toString(), "doc(paragraph)")
      })
    })
  })

  it("leaves an unsafe URL out when rendering a stored document", () => {
    const stored = schema.nodeFromJSONUnsafe({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
            { type: "image", attrs: { src: "vbscript:x" } }
          ]
        }
      ]
    })
    // The default URL policy drops the link and the image; without it, the
    // schemas still leave the URLs out.
    ist(Html.toHTML(stored, { document: standalone }), "<p>x</p>")
    ist(Html.toHTML(stored, { document: standalone, urlPolicy: UrlPolicy.unrestricted }), "<p><a>x</a><img></p>")
  })

  it("can be widened per schema", () => {
    const telSchema = DocSchema.makeUnsafe({
      nodes,
      marks: { ...marks, link: linkSpec({ allowedSchemes: [...linkUrlSchemes, "tel"] }) }
    })
    const parsed = Html.fromHTMLUnsafe(telSchema, '<p><a href="tel:123">call</a></p>')
    ist(Html.toHTML(parsed), '<p><a href="tel:123">call</a></p>')
  })

  it("applies to the Markdown schema and compat/schema-basic", () => {
    const md = Html.fromHTMLUnsafe(markdownSchema, evil)
    ist(Html.toHTML(md), '<p>x<a href="/ok">y</a></p>')
    const container = document.createElement("div")
    container.innerHTML = evil
    const compat = CompatDOMParser.fromSchema(compatSchema).parse(container)
    ist(compat.toString(), 'doc(paragraph("x", link("y")))')
  })
})

describe("Markdown link destinations", () => {
  it("escapes characters that would end or reopen the destination", () => {
    const d = markdownSchema.nodeUnsafe("doc", undefined, [
      markdownSchema.nodeUnsafe("paragraph", undefined, [
        markdownSchema.textUnsafe("a", [markdownSchema.markUnsafe("link", { href: "/x y)<b>\\" })]),
        markdownSchema.nodeUnsafe("image", { src: "/i (1).png" })
      ])
    ])
    const text = defaultMarkdownSerializer.serializeUnsafe(d)
    ist(text, "[a](/x%20y\\)\\<b\\>\\\\)![](/i%20\\(1\\).png)")
    const back = defaultMarkdownParser.parseUnsafe(text)
    ist(back.toString(), 'doc(paragraph(link("a"), image))')
  })

  it("doesn't write an autolink that would break out of its brackets", () => {
    const href = "https://x/a>b"
    const d = markdownSchema.nodeUnsafe("doc", undefined, [
      markdownSchema.nodeUnsafe("paragraph", undefined, [
        markdownSchema.textUnsafe(href, [markdownSchema.markUnsafe("link", { href })])
      ])
    ])
    ist(defaultMarkdownSerializer.serializeUnsafe(d), "[https://x/a>b](https://x/a\\>b)")
  })
})

describe("the standalone HTML parser's bounds", () => {
  it("keeps the first of repeated attributes", () => {
    const div = standalone.createElement("div")
    div.innerHTML = '<p class="a" CLASS="b" id="c">x</p>'
    ist(div.innerHTML, '<p class="a" id="c">x</p>')
  })

  it("keeps at most maxAttributes attributes", () => {
    const d = Html.makeDocument({ maxAttributes: 2 })
    const div = d.createElement("div")
    div.innerHTML = '<p a="1" b="2" c="3">x</p>'
    ist(div.innerHTML, '<p a="1" b="2">x</p>')
  })

  it("stops nesting at maxDepth", () => {
    const d = Html.makeDocument({ maxDepth: 3 })
    const inert = d.implementation.createHTMLDocument("")
    inert.body.innerHTML = "<span><span><span><span>x</span></span></span></span>"
    ist(inert.body.innerHTML, "<span><span><span><span></span>x</span></span></span>")
  })

  it("parses a tag with many attributes in linear time", () => {
    timeManyAttributes(25_000)
    // Four times the attributes takes about four times as long; a quadratic tokenizer takes sixteen.
    assert.isBelow(timeManyAttributes(100_000) / Math.max(timeManyAttributes(25_000), 1), 10)
  })
})

const parseTable = (html: string) => Html.fromHTMLUnsafe(tableSchema, html)

const cell = (colspan: number) => ({
  type: "table_cell",
  attrs: { colspan },
  content: [{ type: "paragraph" }]
})

const stored = (colspan: number) => ({
  type: "doc",
  content: [{ type: "table", content: [{ type: "table_row", content: [cell(colspan)] }] }]
})

describe("table cell spans", () => {
  it("reads an out-of-range or fractional span from HTML as 1", () => {
    const d = parseTable(
      '<table><tr><td colspan="100000000" rowspan="1.5"><p>x</p></td><td colspan="0"><p>y</p></td></tr></table>'
    )
    const table = d.childUnsafe(0)
    ist(TableMap.get(table).width, 2)
    table.descendants((node) => {
      if ("colspan" in node.attrs) {
        ist(node.attrs.colspan, 1)
        ist(node.attrs.rowspan, 1)
      }
      return true
    })
  })

  it("rejects a stored document with an oversized span", () => {
    assert.doesNotThrow(() => tableSchema.nodeFromJSONUnsafe(stored(1000)))
    assert.throws(() => tableSchema.nodeFromJSONUnsafe(stored(1001)))
  })
})
