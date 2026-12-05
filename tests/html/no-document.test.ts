// Runs alone in its file: the node project runs a file's tests concurrently,
// and this one removes the global document.
import { describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { vi } from "vite-plus/test"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import { doc, em, eq, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

vi.stubGlobal("document", undefined)

describe("without a global document", () => {
  it("falls back to the built-in DOM", () => {
    const d = doc(p("a ", em("b")))
    const html = Html.toHTML(d)
    ist(html, "<p>a <em>b</em></p>")
    ist(Html.fromHTMLUnsafe(schema, html), d, eq)
  })

  it.layer(Html.HtmlEnvironment.layerGlobal)("layerGlobal", (withGlobal) => {
    withGlobal.effect("falls back to the built-in DOM", () =>
      Effect.gen(function* () {
        const html = yield* Html.serialize(doc(p("x")))
        ist(html, "<p>x</p>")
        ist(yield* Html.parse(schema, html), doc(p("x")), eq)
      })
    )
  })
})
