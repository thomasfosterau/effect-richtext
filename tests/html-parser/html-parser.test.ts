import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import * as HtmlParser from "@thomasfosterau/effect-richtext/HtmlParser"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"

const bodyOf = (html: string, options?: Html.StandaloneDocumentOptions): string =>
  HtmlParser.make(options).parseFromString(html, "text/html").body.innerHTML

describe("HtmlParser", () => {
  it.layer(Html.HtmlEnvironment.layerStandalone)("with an HtmlEnvironment", (standalone) => {
    standalone.effect("reads documents and slices for /Html", () =>
      Effect.gen(function* () {
        const htmlParser = HtmlParser.make()
        const html = '<p><em>one<strong>two</em>three</strong> <a href="javascript:x">four</a></p>'
        const doc = yield* Html.parse(schema, html, { htmlParser })
        assert.strictEqual(doc.toString(), 'doc(paragraph(em("one"), em(strong("two")), strong("three"), " four"))')
        const slice = yield* Html.parseSlice(schema, "<h1>a</h1>b", { htmlParser })
        assert.strictEqual(slice.toString(), '<heading("a"), "b">(1,0)')
      })
    )
  })

  it("reads HTML over a limit as the built-in parser does", () => {
    assert.strictEqual(bodyOf("<div><div><div>x", { maxDepth: 2 }), "<div><div><div></div>x</div></div>")
    assert.strictEqual(bodyOf("<p a=1 b=2 c=3>x</p>", { maxAttributes: 2 }), '<p a="1" b="2">x</p>')
  })

  it("reads deeply nested HTML without failing", () => {
    const depth = 50_000
    assert.strictEqual(bodyOf("<b>x".repeat(depth)).split("x").length, depth + 1)
  })
})
