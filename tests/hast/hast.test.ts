import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { fromHtml } from "hast-util-from-html"
import * as Hast from "@thomasfosterau/effect-richtext/Hast"
import { fromHTMLUnsafe } from "@thomasfosterau/effect-richtext/Html"
import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { eq } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

const element = (
  tagName: string,
  properties: Hast.Properties,
  ...children: Array<Hast.ElementContent>
): Hast.Element => ({ type: "element", tagName, properties, children })
const text = (value: string): Hast.Text => ({ type: "text", value })
const root = (...children: Array<Hast.RootContent>): Hast.Root => ({ type: "root", children })

const drawing = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.zeroOrMore("drawing") },
    drawing: {
      toDOM: () => [
        "http://www.w3.org/2000/svg svg",
        { viewBox: "0 0 1 1", class: "a b" },
        ["http://www.w3.org/2000/svg path", { "stroke-width": "2", "stroke-linecap": "round", d: "M0 0" }]
      ],
      parseDOM: [{ tag: "svg" }]
    },
    text: {}
  }
})

describe("fromDoc", () => {
  it("gives SVG its own properties", () => {
    const doc = drawing.nodes.doc.createUnsafe({}, drawing.nodes.drawing.createUnsafe())
    assert.deepStrictEqual(
      Hast.fromDoc(doc),
      root(
        element(
          "svg",
          { viewBox: "0 0 1 1", className: ["a", "b"] },
          element("path", { strokeWidth: "2", strokeLineCap: "round", d: "M0 0" })
        )
      )
    )
    assert.isTrue(Hast.toDocUnsafe(drawing, Hast.fromDoc(doc)).eq(doc))
  })
})

describe("toDoc", () => {
  it("reads what rehype reads from HTML as the HTML itself", () => {
    const html =
      '<h2 class="x">T</h2><!--c--><p>a <em>b</em><br><a href="http://x" title="t">l</a></p>\n' +
      "<blockquote><p>q</p></blockquote><pre><code>x\n y</code></pre><hr><p><img src=i.png alt=j></p>"
    ist(Hast.toDocUnsafe(schema, fromHtml(html, { fragment: true })), fromHTMLUnsafe(schema, html), eq)
    ist(Hast.toDocUnsafe(schema, fromHtml(html)), fromHTMLUnsafe(schema, html), eq)
  })

  it("leaves out what is no element, attribute or text", () => {
    const tree: any = root(
      element("p", { "a b": "c", onclick: null, hidden: false, title: undefined }, text("a")),
      { type: "doctype" },
      element("not a tag", {}, text("b"))
    )
    tree.children.push(null, { type: "raw", value: "<p>c</p>" }, { type: "element" })
    assert.strictEqual(Hast.toDocUnsafe(schema, tree).toString(), 'doc(paragraph("a"))')
  })

  it.effect("applies the URL policy, and options", () =>
    Effect.gen(function* () {
      const tree = root(element("p", {}, element("a", { href: "javascript:x" }, text("a  b"))))
      const doc = yield* Hast.toDoc(schema, tree, { preserveWhitespace: true })
      assert.strictEqual(doc.toString(), 'doc(paragraph("a  b"))')
    })
  )
})
