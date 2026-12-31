import { assert as effectAssert, it } from "@effect/vitest"
import { assert, describe, expect } from "vite-plus/test"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { fromHTMLUnsafe, makeDocument, toHTML } from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  gfmParser,
  MarkdownParser,
  MarkdownSerializer,
  marks,
  nodes
} from "@thomasfosterau/effect-richtext/Markdown"
import {
  fromMathML,
  MathNode,
  mathBlockInputRule,
  mathInlineInputRule,
  mathMarkdownRules,
  mathNodes,
  mathToMarkdown,
  mathViewPlugin,
  parseTex,
  parseTexLenient,
  parseTexUnsafe,
  styledChar,
  toTex
} from "@thomasfosterau/effect-richtext/Maths"
import { DocFromJSON, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, NodeSelection, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import { getSome } from "../utils/option.ts"

const schema = DocSchema.makeUnsafe({ nodes: { ...nodes, ...mathNodes }, marks })

const inline = (tex: string) => schema.nodes.math_inline.createUnsafe({ math: parseTexUnsafe(tex) })
const block = (tex: string) => schema.nodes.math_block.createUnsafe({ math: parseTexUnsafe(tex) })
const para = (...content: ReadonlyArray<Node<any> | string>) =>
  schema.nodes.paragraph.createUnsafe(
    {},
    content.map((part): Node<any, any> => (Predicate.isString(part) ? schema.textUnsafe(part) : part))
  )
const mathOf = (node: Node<any, any>): MathNode => node.attrs.math
const jsonCodec = Schema.toCodecJson(MathNode)

const sample = schema.nodes.doc.createUnsafe(undefined, [
  para("Euler: ", inline("e^{i\\pi} + 1 = 0"), "."),
  block("\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}"),
  para("A matrix ", inline("\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"), " and ", inline("\\mathbb{R}^n"))
])

const roundTrips = [
  "x",
  "x^2 + y^2 = z^2",
  "\\frac{a+b}{c}",
  "\\sqrt{2}",
  "\\sqrt[3]{x}",
  "a_{ij}^{2}",
  "f'(x)",
  "\\sin \\theta",
  "\\left( \\frac{1}{2} \\right)",
  "\\left. x \\right|",
  "\\hat{x} + \\vec{v}",
  "\\mathbb{N} \\subseteq \\mathbb{Z}",
  "\\text{if } x > 0",
  "a \\, b \\quad c",
  "|x| = \\begin{cases} x & x \\geq 0 \\\\ -x & x < 0 \\end{cases}",
  "\\int_0^1 x \\, dx",
  "\\lim_{n \\to \\infty} a_n",
  "3.14",
  "\\{1, 2\\}"
]

describe("TeX", () => {
  it("reads the structure", () => {
    expect(parseTexUnsafe("\\frac{1}{x_2}")).toEqual({
      _tag: "Frac",
      num: { _tag: "Num", value: "1" },
      den: { _tag: "Sub", base: { _tag: "Identifier", name: "x" }, sub: { _tag: "Num", value: "2" } }
    })
    expect(parseTexUnsafe("\\alpha - 1")).toEqual({
      _tag: "Row",
      children: [
        { _tag: "Identifier", name: "α" },
        { _tag: "Operator", op: "−" },
        { _tag: "Num", value: "1" }
      ]
    })
  })

  it.each(roundTrips)("prints %s so that it reads back the same", (tex) => {
    const ast = parseTexUnsafe(tex)
    expect(parseTexUnsafe(toTex(ast))).toEqual(ast)
    expect(Schema.decodeSync(jsonCodec)(Schema.encodeSync(jsonCodec)(ast))).toEqual(ast)
  })

  it("reads matrices by rows", () => {
    const ast = parseTexUnsafe("\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\\\ \\end{bmatrix}")
    assert(Predicate.isTagged(ast, "Matrix"))
    expect(ast.rows.map((row) => row.length)).toEqual([2, 2])
  })

  it("fails with the offset of the problem", () => {
    const failures: ReadonlyArray<readonly [string, number]> = [
      ["\\frac{1}", 8],
      ["x^", 2],
      ["{x", 2],
      ["x}", 1],
      ["\\nope", 5],
      ["a & b", 2],
      ["\\begin{pmatrix} a", 17]
    ]
    failures.forEach(([tex, offset]) => {
      const result = parseTex(tex)
      expect(Result.isFailure(result) && result.failure.offset).toBe(offset)
    })
  })

  it("keeps what it can't read as Unparsed", () => {
    expect(parseTexLenient("\\frac{1}")).toEqual({ _tag: "Unparsed", tex: "\\frac{1}" })
    expect(toTex(parseTexLenient("\\frac{1}"))).toBe("\\frac{1}")
  })
})

describe("MathML", () => {
  const document = makeDocument()
  const render = (tex: string, display: "inline" | "block" = "inline") =>
    toHTML(schema.nodes.doc.createUnsafe(undefined, [display === "inline" ? para(inline(tex)) : block(tex)]), {
      document
    })

  it("renders presentation MathML with a TeX annotation", () => {
    expect(render("\\frac{1}{2}")).toBe(
      '<p><math display="inline"><semantics><mfrac><mn>1</mn><mn>2</mn></mfrac><annotation encoding="application/x-tex">\\frac{1}{2}</annotation></semantics></math></p>'
    )
  })

  it("puts the limits of large operators under and over them", () => {
    expect(render("\\sum_{i=0}^n i", "block")).toContain("<munderover><mo>∑</mo>")
    expect(render("\\lim_{x \\to 0} f")).toContain('<munder><mo movablelimits="true" form="prefix">lim</mo>')
    expect(render("\\int_0^1")).toContain("<msubsup><mo>∫</mo>")
  })

  it("renders matrices, fences, accents and alphabets", () => {
    expect(render("\\begin{pmatrix} a \\end{pmatrix}")).toContain(
      '<mrow><mo fence="true" form="prefix" stretchy="true">(</mo><mtable><mtr><mtd><mi>a</mi></mtd></mtr></mtable><mo fence="true" form="postfix" stretchy="true">)</mo></mrow>'
    )
    expect(render("\\hat{x}")).toContain('<mover accent="true"><mi>x</mi><mo stretchy="false">^</mo></mover>')
    expect(render("\\mathbb{R} \\mathbf{v} \\mathrm{d}")).toContain(
      '<mi>ℝ</mi><mi>𝐯</mi><mi mathvariant="normal">d</mi>'
    )
    expect(render("\\text{a < b}")).toContain("<mtext>a &lt; b</mtext>")
  })

  it("maps letters into mathematical alphabets", () => {
    expect(["R", "Z", "a", "1"].map((character) => styledChar(character, "double-struck")).join("")).toBe("ℝℤ𝕒𝟙")
    expect(["H", "L", "x"].map((character) => styledChar(character, "script")).join("")).toBe("ℋℒ𝓍")
    expect(styledChar("g", "fraktur")).toBe("𝔤")
    expect(styledChar("α", "bold")).toBe("α")
  })

  it("reads MathML that has no annotation", () => {
    const root = fromHTMLUnsafe(
      schema,
      '<p><math><mrow><mo fence="true">(</mo><mfrac><mi>a</mi><mn>2</mn></mfrac><mo fence="true">)</mo></mrow><msup><mi>x</mi><mn>2</mn></msup></math></p>',
      { document }
    )
    expect(toTex(mathOf(root.childUnsafe(0).childUnsafe(0)))).toBe("\\left( \\frac{a}{2} \\right)x^2")
    const element = makeDocument().createElementNS("http://www.w3.org/1998/Math/MathML", "mover")
    element.setAttribute("accent", "true")
    element.innerHTML = "<mi>v</mi><mo>→</mo>"
    expect(fromMathML(element)).toEqual({ _tag: "Accent", accent: "vec", base: { _tag: "Identifier", name: "v" } })
  })

  it.each([
    "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
    "\\begin{cases} 1 & x > 0 \\\\ 0 \\end{cases}",
    "\\left[ x + 1 \\right]",
    "\\left| x \\right|y"
  ])("reads the structure back from rendered MathML: %s", (tex) => {
    const bare = render(tex).replace(/<annotation[^>]*>.*?<\/annotation>/, "")
    expect(bare).not.toContain("annotation")
    const root = fromHTMLUnsafe(schema, bare, { document })
    expect(mathOf(root.childUnsafe(0).childUnsafe(0))).toEqual(parseTexUnsafe(tex))
  })
})

describe("documents", () => {
  const document = makeDocument()

  it("round-trip through JSON", () => {
    const codec = DocFromJSON(schema)
    expect(Schema.decodeSync(codec)(Schema.encodeSync(codec)(sample)).eq(sample)).toBe(true)
  })

  it("round-trip through HTML", () => {
    const html = toHTML(sample, { document })
    expect(html).toContain('<math display="block">')
    expect(fromHTMLUnsafe(schema, html, { document }).eq(sample)).toBe(true)
  })

  const parser = new MarkdownParser(
    schema,
    { ...defaultMarkdownParser.rules, ...mathMarkdownRules },
    { extensions: { math: true } }
  )
  const serializer = new MarkdownSerializer(
    { ...defaultMarkdownSerializer.nodes, ...mathToMarkdown },
    defaultMarkdownSerializer.marks
  )

  it.effect("round-trip through Markdown", () =>
    Effect.gen(function* () {
      const markdown = yield* serializer.serialize(sample)
      effectAssert.strictEqual(
        markdown,
        [
          "Euler: $e^{i\\pi} + 1 = 0$.",
          "",
          "$$",
          "\\sum_{n = 1}^{\\infty}\\frac{1}{n^2} = \\frac{\\pi^2}{6}",
          "$$",
          "",
          "A matrix $\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$ and $\\mathbb{R}^n$"
        ].join("\n")
      )
      effectAssert.isTrue((yield* parser.parse(markdown)).eq(sample))
    })
  )

  it.effect("is read by a GFM parser given its rules", () =>
    Effect.gen(function* () {
      const parsed = yield* gfmParser(schema, { rules: mathMarkdownRules }).parse("$x$ www.a.org")
      effectAssert.deepStrictEqual(mathOf(parsed.childUnsafe(0).childUnsafe(0)), parseTexUnsafe("x"))
    })
  )

  it.effect("reads display maths on one line, and leaves prices as text", () =>
    Effect.gen(function* () {
      const parsed = yield* parser.parse("$$x^2$$\n\nIt costs $5 and $10, or $x$.")
      effectAssert.strictEqual(parsed.childUnsafe(0).type.name, "math_block")
      effectAssert.strictEqual(parsed.childUnsafe(1).childCount, 3)
      effectAssert.strictEqual(parsed.childUnsafe(1).childUnsafe(0).textContent, "It costs $5 and $10, or ")
      effectAssert.deepStrictEqual(mathOf(parsed.childUnsafe(1).childUnsafe(1)), parseTexUnsafe("x"))
    })
  )

  it.effect("keeps an escaped $ inside maths", () =>
    Effect.gen(function* () {
      const parsed = yield* parser.parse("$\\text{a \\$ b}$")
      effectAssert.strictEqual(parsed.childUnsafe(0).childCount, 1)
      effectAssert.deepStrictEqual(mathOf(parsed.childUnsafe(0).childUnsafe(0)), parseTexUnsafe("\\text{a \\$ b}"))
    })
  )
})

const stateWith = (text: string) => {
  const doc = schema.nodes.doc.createUnsafe(undefined, [para(...(text === "" ? [] : [text]))])
  return EditorState.createUnsafe({ doc, selection: TextSelection.createUnsafe(doc, 1 + text.length) })
}

const typeInto = (text: string, typed: string, rule: typeof mathInlineInputRule) => {
  const state = stateWith(text)
  const match = getSome(Option.fromNullishOr(rule.match.exec(text + typed)))
  const result = rule.handler(state, match, 1 + text.length - (match[0].length - typed.length), 1 + text.length)
  // SAFETY: the maths rules return an Option of a transaction.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return result as Option.Option<EditorState<any>["tr"]>
}

describe("input rules", () => {
  it("turns $…$ into inline maths", () => {
    const tr = getSome(typeInto("so $x^2", "$", mathInlineInputRule))
    expect(tr.doc.childUnsafe(0).childCount).toBe(2)
    expect(mathOf(tr.doc.childUnsafe(0).childUnsafe(1))).toEqual(parseTexUnsafe("x^2"))
    expect(mathInlineInputRule.match.test("costs $5 $")).toBe(false)
  })

  it("turns $$ and a space in an empty paragraph into display maths", () => {
    const tr = getSome(typeInto("$$", " ", mathBlockInputRule))
    expect(tr.doc.childUnsafe(0).type.name).toBe("math_block")
    expect(tr.selection instanceof NodeSelection).toBe(true)
  })
})

// The view selects a node view only when the selection changes, so each test selects one itself.
const mountMaths = (node: Node<any, any>) => {
  const state = EditorState.createUnsafe({
    schema,
    doc: schema.nodes.doc.createUnsafe(undefined, [para("x"), node]),
    plugins: [mathViewPlugin()]
  })
  const view = EditorView.makeUnsafe(document.body.appendChild(document.createElement("div")), { state })
  return view
}

const sourceOf = (view: EditorView<any>): HTMLTextAreaElement =>
  view.dom.querySelector("textarea") ?? assert.fail("no source field")

const press = (target: HTMLElement, key: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }))

describe("node view", () => {
  it("renders MathML and edits the TeX of a selected node", () => {
    const view = mountMaths(block("x^2"))
    assert.isNotNull(view.dom.querySelector("math"))
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(NodeSelection.createUnsafe(view.state.doc, 3)))
    const source = sourceOf(view)
    assert.strictEqual(source.value, "x^2")
    source.value = "y^3"
    press(source, "Enter")
    assert.deepEqual(mathOf(view.state.doc.childUnsafe(1)), parseTexUnsafe("x^2"))
    press(source, "Enter", { ctrlKey: true })
    assert.deepEqual(mathOf(view.state.doc.childUnsafe(1)), parseTexUnsafe("y^3"))
    assert.isNull(view.dom.querySelector("textarea"))
    view.destroy()
  })

  it("discards the edit on Escape", () => {
    const view = mountMaths(para(inline("a + b")))
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(NodeSelection.createUnsafe(view.state.doc, 4)))
    const field = sourceOf(view)
    field.value = "c"
    press(field, "Escape")
    assert.isNull(view.dom.querySelector("textarea"))
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(view.state.doc, 1)))
    assert.deepEqual(mathOf(view.state.doc.childUnsafe(1).childUnsafe(0)), parseTexUnsafe("a + b"))
    view.destroy()
  })

  it("saves inline maths on Enter, and when the selection leaves it", () => {
    const view = mountMaths(para(inline("a"), " and ", inline("b")))
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(NodeSelection.createUnsafe(view.state.doc, 4)))
    const first = sourceOf(view)
    first.value = "\\alpha"
    press(first, "Enter")
    assert.deepEqual(mathOf(view.state.doc.childUnsafe(1).childUnsafe(0)), parseTexUnsafe("\\alpha"))
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(NodeSelection.createUnsafe(view.state.doc, 10)))
    const second = sourceOf(view)
    second.value = "\\beta"
    view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(view.state.doc, 1)))
    assert.deepEqual(mathOf(view.state.doc.childUnsafe(1).childUnsafe(2)), parseTexUnsafe("\\beta"))
    view.destroy()
  })
})
