// URL policies applied by role, on every path into and out of a document.
import { describe, expect, it } from "vite-plus/test"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  MarkdownParser,
  schema as markdownSchema
} from "@thomasfosterau/effect-richtext/Markdown"
import { Content, DocFromJSON, DocSchema, markSpec, Role } from "@thomasfosterau/effect-richtext/Model"
import * as UrlPolicy from "@thomasfosterau/effect-richtext/UrlPolicy"

// A schema with no URL checks of its own: the policy finds its URLs by role.
const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("paragraph") },
    paragraph: { content: Content.zeroOrMore("inline"), toDOM: () => ["p", 0], parseDOM: [{ tag: "p" }] },
    text: { group: "inline" },
    picture: {
      group: "inline",
      inline: true,
      attrs: { src: Schema.String },
      roles: [
        Role.play(Role.image, {
          set: ({ src }) => ({ src }),
          get: ({ src }) => ({ src, alt: Option.none(), title: Option.none() })
        })
      ],
      toDOM: (node) => ["img", { src: node.attrs.src }],
      parseDOM: [{ tag: "img", getAttrs: (dom: HTMLElement) => ({ src: dom.getAttribute("src") ?? "" }) }]
    }
  },
  marks: {
    anchor: markSpec({
      attrs: { href: Schema.String },
      roles: [
        Role.play(Role.link, {
          set: ({ href }) => ({ href }),
          get: ({ href }) => ({ href, title: Option.none() })
        })
      ],
      toDOM: (mark) => ["a", { href: mark.attrs.href }, 0],
      parseDOM: [{ tag: "a", getAttrs: (dom: HTMLElement) => ({ href: dom.getAttribute("href") ?? "" }) }]
    })
  }
})

const linked = (href: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "go", marks: [{ type: "anchor", attrs: { href } }] },
        { type: "picture", attrs: { src: href } }
      ]
    }
  ]
})

const unsafe = [
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "java\tscript:alert(1)",
  "\u0001\u0002 javascript:alert(1)",
  "vbscript:x",
  "data:text/html,<script>alert(1)</script>"
]

describe("isAllowed", () => {
  it("refuses script URLs however they are written", () => {
    expect(unsafe.filter((url) => UrlPolicy.isAllowed(UrlPolicy.safe, url))).toEqual([])
  })

  it("admits relative, protocol-relative and the safe schemes", () => {
    const urls = ["/a", "a/b", "?q", "#x", "//example.com", "https://x", "mailto:a@b", "tel:+61"]
    expect(urls.filter((url) => !UrlPolicy.isAllowed(UrlPolicy.safe, url))).toEqual([])
  })

  it("admits only safe raster data: URLs in images", () => {
    const accepted = ["png", "jpeg", "gif", "webp", "avif"].map((type) => `data:image/${type};base64,AAAA`)
    accepted.forEach((url) => expect(UrlPolicy.isAllowed(UrlPolicy.safe, url, "image")).toBe(true))
    expect(UrlPolicy.isAllowed(UrlPolicy.safe, accepted[0])).toBe(false)
    expect(UrlPolicy.isAllowed(UrlPolicy.make({ allowDataImages: false }), accepted[0], "image")).toBe(false)

    const rejected = [
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:text/html;base64,PHNjcmlwdD4=",
      "data:image/jpg;base64,AAAA",
      "data:;base64,AAAA"
    ]
    rejected.forEach((url) => expect(UrlPolicy.isAllowed(UrlPolicy.safe, url, "image")).toBe(false))
  })

  it("can refuse relative URLs", () => {
    const absolute = UrlPolicy.make({ schemes: ["https"], allowRelative: false })
    expect(UrlPolicy.isAllowed(absolute, "/a")).toBe(false)
    expect(UrlPolicy.isAllowed(absolute, "//example.com")).toBe(false)
    expect(UrlPolicy.isAllowed(absolute, "https://x")).toBe(true)
    expect(UrlPolicy.isAllowed(absolute, "http://x")).toBe(false)
  })

  it("admits everything when unrestricted", () => {
    expect(unsafe.filter((url) => !UrlPolicy.isAllowed(UrlPolicy.unrestricted, url))).toEqual([])
    expect(UrlPolicy.isAllowed(UrlPolicy.unrestricted, "data:text/html,<script>alert(1)</script>", "image")).toBe(true)
  })

  it("checks attribute values with Url", () => {
    const Src = UrlPolicy.Url(UrlPolicy.safe)
    expect(Schema.is(Src)("https://x")).toBe(true)
    expect(Schema.is(Src)("javascript:x")).toBe(false)
  })
})

describe("DocFromJSON", () => {
  it("strips refused links and images by default", () => {
    const doc = Schema.decodeSync(DocFromJSON(schema))(linked("javascript:alert(1)"))
    expect(doc.toJSON()).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "go" }] }]
    })
  })

  it("keeps allowed URLs and the same document", () => {
    const doc = Schema.decodeSync(DocFromJSON(schema))(linked("https://example.com"))
    expect(doc.toJSON()).toEqual(linked("https://example.com"))
  })

  it("fails with the URL's path when asked to", () => {
    const codec = DocFromJSON(schema, { onDisallowed: "fail" })
    expect(() => Schema.decodeSync(codec)(linked("vbscript:x"))).toThrow(
      'Disallowed link URL "vbscript:x" at content.0.content.0.marks.0'
    )
  })

  it("leaves URLs alone when unrestricted", () => {
    const doc = Schema.decodeSync(DocFromJSON(schema, { urlPolicy: UrlPolicy.unrestricted }))(linked("vbscript:x"))
    expect(doc.toJSON()).toEqual(linked("vbscript:x"))
  })
})

describe("Html", () => {
  const stored = schema.nodeFromJSONUnsafe(linked("javascript:alert(1)"))

  it("drops refused URLs on output", () => {
    expect(Html.toHTML(stored)).toBe("<p>go</p>")
    expect(Html.toHTML(stored, { urlPolicy: UrlPolicy.unrestricted })).toBe(
      '<p><a href="javascript:alert(1)">go</a><img src="javascript:alert(1)"></p>'
    )
  })

  it("drops refused URLs on input", () => {
    const html = '<p><a href=" JaVa&#9;script:x">go</a><img src="vbscript:x"><img src="/a.png"></p>'
    expect(Html.fromHTMLUnsafe(schema, html).toJSON()).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "go" },
            { type: "picture", attrs: { src: "/a.png" } }
          ]
        }
      ]
    })
    const slice = Html.sliceFromHTMLUnsafe(schema, html)
    expect(slice.toJSON()).toEqual(Html.sliceFromHTMLUnsafe(schema, '<p>go<img src="/a.png"></p>').toJSON())
  })
})

describe("MarkdownParser", () => {
  it("applies the parser's policy after markdown-it's own check", () => {
    const httpsOnly = new MarkdownParser(
      markdownSchema,
      defaultMarkdownParser.tokenizer,
      defaultMarkdownParser.tokens,
      {
        urlPolicy: UrlPolicy.make({ schemes: ["https"], allowRelative: false })
      }
    )
    const doc = httpsOnly.parseUnsafe("[a](http://x) [b](https://x) ![c](/c.png)")
    expect(doc.toJSON()).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a " },
            { type: "text", text: "b", marks: [{ type: "link", attrs: { href: "https://x", title: null } }] },
            { type: "text", text: " " }
          ]
        }
      ]
    })
  })
})
