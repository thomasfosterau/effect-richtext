import { it } from "@effect/vitest"
import type * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import { assert, describe } from "vite-plus/test"
import { allGrammars, tokenize } from "@thomasfosterau/effect-richtext/CodeHighlight"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  gfmParser,
  gfmSerializer
} from "@thomasfosterau/effect-richtext/Markdown"
import * as Maths from "@thomasfosterau/effect-richtext/Maths"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { failingSeeds } from "./utils/fuzz.ts"

type Samples = Arr.NonEmptyReadonlyArray<string>

const MARKDOWN: Samples = [
  '# H\n\npara *em* **strong** `code` [l](http://x "t") ![i](y.png)\\\nbr\n\n> q\n> - a\n>   1. b\n\n```js\nx\n```\n\n---\n\n* x\n\n  y\n',
  "a_b_c **a*b** <http://x.y> &amp; \\* [r][1]\n\n[1]: http://z\n\n    code\n\nSetext\n==="
]
const GFM: Samples = [
  "| a | b\\|c |\n| :-- | --: |\n| ~~x~~ | `y` |\n\n- [x] done www.x.org\n- [ ] a@b.org\n\nn[^1]\n\n[^1]: note\n\n    more\n",
  ...MARKDOWN
]
const HTML: Samples = [
  "<p>a <em>b</em><strong>c</strong></p><ul><li><p>x</p></li></ul><pre>c\n</pre><blockquote><p>q<br>z</p></blockquote><h2>t</h2><img src=x alt='y'><a href=\"http://x\">l</a>"
]
const TEX: Samples = [
  "\\frac{a_1^2}{\\sqrt[3]{x+y}} \\le \\sum_{i=0}^{\\infty} \\left( \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} \\right) \\text{if x} \\mathbf{v}' \\hat{x} \\alpha\\, \\operatorname{foo}"
]
const CODE: Samples = [
  "const x = `a${1}` // c\n/re/g 'q\\'' 1e5",
  '{"a": [1.5e3, null, "\\u00"]}',
  "a{color:#fff;/*x*/}@media (x){}",
  "<a href='x'>y</a><!--c-->",
  'def f(x): return f"""a{b}""" # c',
  "fn main<'a>() { r#\"x\"#; '\\n' } /* /* */ */",
  "SELECT 'a''b' FROM \"t\" -- c"
]

describe("mutated input", () => {
  it.effect("Markdown parses and serializes", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* failingSeeds(MARKDOWN, (text: string) =>
          defaultMarkdownParser.parse(text).pipe(
            Effect.flatMap((doc) => defaultMarkdownSerializer.serialize(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("GFM parses and serializes", () =>
    Effect.gen(function* () {
      const parser = gfmParser()
      assert.deepStrictEqual(
        yield* failingSeeds(GFM, (text: string) =>
          parser.parse(text).pipe(
            Effect.flatMap((doc) => gfmSerializer.serialize(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("HTML parses and serializes", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* failingSeeds(HTML, (text: string) =>
          Effect.gen(function* () {
            const document = Html.makeDocument()
            Html.toHTML(yield* Html.fromHTML(schema, text, { document }), { document })
            return true
          })
        ),
        []
      )
    })
  )

  it.effect("TeX reads back as it was printed", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* failingSeeds(TEX, (text: string) =>
          Effect.gen(function* () {
            const printed = Maths.toTex(yield* Effect.fromResult(Maths.parseTex(text)))
            return Maths.toTex(yield* Effect.orDie(Effect.fromResult(Maths.parseTex(printed)))) === printed
          })
        ),
        []
      )
    })
  )

  it.effect("highlighted code keeps its tokens in order and in bounds", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* failingSeeds(CODE, (text: string) =>
          Effect.sync(() =>
            allGrammars.every((grammar) =>
              tokenize(grammar, text).every(
                ({ from, to }, index, tokens) => from >= (tokens[index - 1]?.to ?? 0) && from < to && to <= text.length
              )
            )
          )
        ),
        []
      )
    })
  )
})
