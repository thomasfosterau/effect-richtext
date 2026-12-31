import { it } from "@effect/vitest"
import type * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { assert, describe } from "vite-plus/test"
import * as Doc from "@thomasfosterau/effect-document/schema"
import { allGrammars, tokenize } from "@thomasfosterau/effect-richtext/CodeHighlight"
import * as EffectMarkdown from "@thomasfosterau/effect-richtext/EffectMarkdown"
import * as Hast from "@thomasfosterau/effect-richtext/Hast"
import * as Html from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  gfmParser,
  gfmSchema,
  gfmSerializer,
  type MarkdownParser,
  type MarkdownSerializer
} from "@thomasfosterau/effect-richtext/Markdown"
import * as Maths from "@thomasfosterau/effect-richtext/Maths"
import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
import * as Pandoc from "@thomasfosterau/effect-richtext/Pandoc"
import * as PortableText from "@thomasfosterau/effect-richtext/PortableText"
import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { failingSeeds } from "./utils/fuzz.ts"

type Samples = Array.NonEmptyReadonlyArray<string>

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
// Mutations of the JSON of a tree, so that what isn't JSON is no tree.
const MDAST: Samples = [
  '{"type":"root","children":[{"type":"list","ordered":true,"start":1,"spread":false,"children":[{"type":"listItem","checked":true,"children":[{"type":"paragraph","children":[{"type":"link","url":"http://x","title":null,"children":[{"type":"text","value":"a"}]}]}]}]}]}',
  '{"type":"root","children":[{"type":"table","align":["left"],"children":[{"type":"tableRow","children":[{"type":"tableCell","children":[{"type":"inlineCode","value":"a"}]}]}]},{"type":"definition","identifier":"b","url":"c"}]}',
  '{"type":"root","children":[{"type":"heading","depth":1,"children":[{"type":"imageReference","identifier":"b","referenceType":"full"}]},{"type":"code","lang":"js","value":"x"}]}'
]
const HAST: Samples = [
  '{"type":"root","children":[{"type":"element","tagName":"p","properties":{"className":["a"],"dataFoo":1},"children":[{"type":"text","value":"a"},{"type":"element","tagName":"a","properties":{"href":"http://x"},"children":[]}]}]}',
  '{"type":"root","children":[{"type":"element","tagName":"svg","properties":{"viewBox":"0 0 1 1"},"children":[]},{"type":"comment","value":"a"}]}'
]
const PORTABLE_TEXT: Samples = [
  '[{"_type":"block","_key":"a","style":"h1","markDefs":[{"_type":"link","_key":"b","href":"http://x"}],"children":[{"_type":"span","text":"a\\nb","marks":["b","strong"]},{"_type":"image","src":"y"}]},{"_type":"code","language":"js","code":"x"}]',
  '[{"_type":"block","listItem":"bullet","level":1,"children":[]},{"_type":"block","listItem":"task","checked":true,"level":2,"children":[]},{"_type":"block","style":"blockquote","listItem":"number","level":3,"children":[]}]'
]
const EFFECT_MARKDOWN: Samples = [
  '{"blocks":[{"_tag":"List","isOrdered":true,"startNumber":1,"items":[{"_tag":"ListItem","checked":true,"blocks":[{"_tag":"Paragraph","content":[{"_tag":"Link","url":"http://x","title":null,"content":[{"_tag":"Text","value":"a"}]}]}]}]}]}',
  '{"blocks":[{"_tag":"Table","alignments":["Left"],"headerRow":{"_tag":"TableRow","cells":[{"_tag":"TableCell","content":[]}]},"bodyRows":[]},{"_tag":"Island","name":"Note","attributes":{},"blocks":[{"_tag":"Heading","level":1,"content":[]}]}]}'
]
const EFFECT_DOCUMENT: Samples = [
  '{"meta":{},"blocks":[{"_tag":"OrderedList","start":2,"items":[[{"_tag":"Plain","content":[{"_tag":"Str","text":"☒"},{"_tag":"Space"},{"_tag":"Link","content":[{"_tag":"Code","text":"a"}],"target":{"url":"http://x","title":"t"}}]}]]},{"_tag":"CodeBlock","attr":{"data":{"meta":"m"}},"text":"x","language":"js"}]}',
  '{"meta":{},"blocks":[{"_tag":"Table","caption":[{"_tag":"Str","text":"a"}],"colSpecs":[{"align":"left"}],"head":[{"cells":[{"colSpan":2,"content":[]}]}],"body":[{"cells":[{"rowSpan":2,"align":"right","content":[{"_tag":"Para","content":[{"_tag":"Note","content":[]}]}]}]}],"foot":[]}]}',
  '{"meta":{},"blocks":[{"_tag":"Figure","caption":[],"content":[{"_tag":"Plain","content":[{"_tag":"Image","alt":[],"target":{"url":"y"}}]}]},{"_tag":"LineBlock","lines":[[{"_tag":"Quoted","quoteType":"single","content":[]}],[{"_tag":"Emph","content":[{"_tag":"SoftBreak"}]}]]}]}'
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

// Characters no parser reads back as they were: controls and lone surrogates
// can't be written as references, and a byte order mark is trimmed as a space.
const UNWRITABLE = /[^\P{Cc}\t\n\r]|\p{Cs}|\uFEFF/u

const trimmed = (text: string): string => text.replace(/[^\S\n]+$/gm, "")

// Whether text is written the same after it is read again, but for spaces at the ends of lines.
const isStable = (parser: MarkdownParser<any>, serializer: MarkdownSerializer<any>) => (text: string) =>
  Effect.gen(function* () {
    const written = yield* serializer.serialize(yield* parser.parse(text))
    const again = yield* serializer.serialize(yield* parser.parse(written))

    return UNWRITABLE.test(written) || trimmed(written) === trimmed(again)
  })

describe("mutated input", () => {
  it.effect("Markdown parses, and serializes to the same text again", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* failingSeeds(MARKDOWN, isStable(defaultMarkdownParser, defaultMarkdownSerializer)),
        []
      )
    })
  )

  it.effect("GFM parses, and serializes to the same text again", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* failingSeeds(GFM, isStable(gfmParser(), gfmSerializer)), [])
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

  it.effect("mdast decodes and encodes", () =>
    Effect.gen(function* () {
      const codec = Mdast.codec(gfmSchema)
      const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(codec))
      assert.deepStrictEqual(
        yield* failingSeeds(MDAST, (text: string) =>
          decode(text).pipe(
            Effect.flatMap((doc) => Schema.encodeEffect(codec)(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("effect-document's documents decode and encode", () =>
    Effect.gen(function* () {
      const codec = Pandoc.codec(gfmSchema)
      const parse = Schema.decodeUnknownEffect(Schema.fromJsonString(Doc.Document))
      assert.deepStrictEqual(
        yield* failingSeeds(EFFECT_DOCUMENT, (text: string) =>
          parse(text).pipe(
            Effect.flatMap(Schema.decodeEffect(codec)),
            Effect.flatMap((doc) => Schema.encodeEffect(codec)(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("Portable Text decodes and encodes", () =>
    Effect.gen(function* () {
      const codec = PortableText.codec(gfmSchema)
      const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(codec))
      assert.deepStrictEqual(
        yield* failingSeeds(PORTABLE_TEXT, (text: string) =>
          decode(text).pipe(
            Effect.flatMap((doc) => Schema.encodeEffect(codec)(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("Effect's Markdown decodes and encodes", () =>
    Effect.gen(function* () {
      const codec = EffectMarkdown.codec(gfmSchema, { islands: { Note: { node: "blockquote" } } })
      const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(codec))
      assert.deepStrictEqual(
        yield* failingSeeds(EFFECT_MARKDOWN, (text: string) =>
          decode(text).pipe(
            Effect.flatMap((doc) => Schema.encodeEffect(codec)(doc)),
            Effect.as(true)
          )
        ),
        []
      )
    })
  )

  it.effect("hast reads", () =>
    Effect.gen(function* () {
      const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Any))
      assert.deepStrictEqual(
        yield* failingSeeds(HAST, (text: string) =>
          decode(text).pipe(
            Effect.flatMap((tree) => Hast.toDoc(schema, tree)),
            Effect.map((doc) => Hast.fromDoc(doc).type === "root")
          )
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
