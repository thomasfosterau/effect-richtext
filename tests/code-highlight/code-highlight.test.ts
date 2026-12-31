import { it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { describe, expect } from "vite-plus/test"
import {
  allGrammars,
  codeBlockSpec,
  codeHighlight,
  codeHighlightKey,
  css,
  defineCodeHighlight,
  highlightSerializer,
  html,
  json,
  languageOf,
  python,
  regexHighlighter,
  rust,
  shell,
  sql,
  type Token,
  tokenize,
  typescript
} from "@thomasfosterau/effect-richtext/CodeHighlight"
import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
import { fromHTMLUnsafe, makeDocument, toHTML } from "@thomasfosterau/effect-richtext/Html"
import { schema as markdownSchema } from "@thomasfosterau/effect-richtext/Markdown"
import { Content, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { getSome } from "../utils/option.ts"

const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    paragraph: { content: Content.zeroOrMore("text"), group: "block", toDOM: () => ["p", 0] },
    code_block: codeBlockSpec,
    text: {}
  }
})
const highlighter = regexHighlighter(allGrammars)
const document = makeDocument()

const code = (language: string, text: string) =>
  schema.nodes.code_block.createUnsafe({ language }, text ? schema.textUnsafe(text) : undefined)
const para = (text: string) => schema.nodes.paragraph.createUnsafe({}, schema.textUnsafe(text))
const docOf = (...blocks: ReadonlyArray<Node<any, any>>) => schema.nodes.doc.createUnsafe(undefined, blocks)

const pieces = (text: string, tokens: ReadonlyArray<Token>) =>
  Array.map(tokens, (token) => [text.slice(token.from, token.to), token.className.replace("tok-", "")])

const highlight = (grammar: Parameters<typeof tokenize>[0], text: string) => pieces(text, tokenize(grammar, text))

describe("grammars", () => {
  it("highlights TypeScript, and finds keywords only as whole words", () => {
    expect(highlight(typescript, 'const index: string = "in" // note')).toEqual([
      ["const", "keyword"],
      [":", "operator"],
      ["string", "type"],
      ["=", "operator"],
      ['"in"', "string"],
      ["// note", "comment"]
    ])
    expect(highlight(typescript, "foo(/a+b/g, `t${x}`)")).toEqual([
      ["foo", "function"],
      ["(", "punctuation"],
      ["/a+b/g", "regexp"],
      [",", "punctuation"],
      ["`t${x}`", "string"],
      [")", "punctuation"]
    ])
  })

  it("tells JSON properties from strings", () => {
    expect(highlight(json, '{"a": "b", "n": -1.5e3, "t": true}')).toEqual([
      ["{", "punctuation"],
      ['"a"', "property"],
      [":", "punctuation"],
      ['"b"', "string"],
      [",", "punctuation"],
      ['"n"', "property"],
      [":", "punctuation"],
      ["-1.5e3", "number"],
      [",", "punctuation"],
      ['"t"', "property"],
      [":", "punctuation"],
      ["true", "constant"],
      ["}", "punctuation"]
    ])
  })

  it("highlights Python, the shell, SQL, Rust, HTML and CSS", () => {
    expect(highlight(python, '@app\ndef f(x): return """a\nb""" # c')).toEqual([
      ["@app", "meta"],
      ["def", "keyword"],
      ["f", "function"],
      ["(", "punctuation"],
      [")", "punctuation"],
      [":", "operator"],
      ["return", "keyword"],
      ['"""a\nb"""', "string"],
      ["# c", "comment"]
    ])
    expect(highlight(shell, "echo $HOME a#b # done")).toEqual([
      ["echo", "function"],
      ["$HOME", "variable"],
      ["# done", "comment"]
    ])
    expect(Array.filter(highlight(sql, "Select id FROM t where x = $1"), ([, kind]) => kind === "keyword")).toEqual([
      ["Select", "keyword"],
      ["FROM", "keyword"],
      ["where", "keyword"]
    ])
    expect(highlight(rust, 'fn f<\'a>() { println!("{}", 1u8) }')).toContainEqual(["'a", "variable"])
    expect(highlight(rust, "println!(1)")[0]).toEqual(["println!", "function"])
    expect(highlight(html, '<a href="x">t</a><!-- c -->')).toEqual([
      ["<a", "tag"],
      ["href", "attribute"],
      ['"x"', "string"],
      [">", "punctuation"],
      ["</a", "tag"],
      [">", "punctuation"],
      ["<!-- c -->", "comment"]
    ])
    expect(highlight(css, "a:hover, b { margin: 1.5rem }")).toEqual([
      [":", "punctuation"],
      [",", "punctuation"],
      ["{", "punctuation"],
      ["margin", "property"],
      [":", "punctuation"],
      ["1.5rem", "number"],
      ["}", "punctuation"]
    ])
    expect(highlight(css, "@media x { a { margin: 1.5rem !important } }")).toEqual([
      ["@media", "keyword"],
      ["{", "punctuation"],
      ["{", "punctuation"],
      ["margin", "property"],
      [":", "punctuation"],
      ["1.5rem", "number"],
      ["!important", "keyword"],
      ["}", "punctuation"],
      ["}", "punctuation"]
    ])
  })

  it.each(allGrammars)("tokenizes any text in order, within it, without overlaps: $name", (grammar) => {
    const samples = [
      '"unterminated',
      "/* open",
      "'",
      "`",
      "a\\",
      "",
      "#!x",
      "<",
      "$$",
      'r#"',
      "\u00e9\u{1F600} \t\n",
      "0x 1e 2."
    ]
    samples.forEach((text) => {
      const tokens = tokenize(grammar, text)
      const ends = Array.reduce(tokens, 0, (previous, token) => {
        expect(token.from).toBeGreaterThanOrEqual(previous)
        expect(token.from).toBeLessThan(token.to)
        return token.to
      })
      expect(ends).toBeLessThanOrEqual(text.length)
    })
  })

  it("finds grammars by name or alias, in any case, and knows no others", () => {
    expect(Option.isSome(highlighter("x", "TSX"))).toBe(true)
    expect(Option.isSome(highlighter("x", "postgres"))).toBe(true)
    expect(Option.isNone(highlighter("x", "cobol"))).toBe(true)
  })
})

describe("languageOf", () => {
  it("reads the language attribute, a Markdown fence's info string, and nothing else", () => {
    expect(languageOf(code("ts", "x"))).toEqual(Option.some("ts"))
    expect(languageOf(code("", "x"))).toEqual(Option.none())
    expect(languageOf(para("x"))).toEqual(Option.none())
    const fenced = markdownSchema.nodes.code_block.createUnsafe({ params: " py title=a.py" })
    expect(languageOf(fenced)).toEqual(Option.some("py"))
  })

  it("parses the language from data-language or a language- class", () => {
    const parsed = fromHTMLUnsafe(
      schema,
      '<pre data-language="rust">a</pre><pre><code class="hljs language-py">b</code></pre><pre>c</pre>',
      { document }
    )
    expect(Array.map(parsed.content.content, (node: Node<any, any>) => node.attrs.language)).toEqual(["rust", "py", ""])
  })
})

const stateOf = (doc: Node<any, any>) =>
  EditorState.createUnsafe({ schema, doc, plugins: [codeHighlight({ highlighter })] })
const decorations = (state: EditorState<any, any, any>) =>
  Array.map(getSome(codeHighlightKey.getState(state)).find(), (deco) => [
    state.doc.textBetween(deco.from, deco.to),
    deco.from
  ])

describe("editor", () => {
  it("highlights code blocks and follows edits", () => {
    const state = stateOf(docOf(para("let x"), code("ts", "let x = 1")))
    expect(decorations(state)).toEqual([
      ["let", 8],
      ["=", 14],
      ["1", 16]
    ])
    // Typing in the paragraph maps the decorations.
    const moved = state.applyUnsafe(state.tr.insertTextUnsafe("ab", 1))
    expect(decorations(moved)).toEqual([
      ["let", 10],
      ["=", 16],
      ["1", 18]
    ])
    // Typing in the code block re-highlights it.
    const typed = moved.applyUnsafe(moved.tr.insertTextUnsafe("const ", 10))
    expect(Array.map(decorations(typed), ([text]) => text)).toEqual(["const", "let", "=", "1"])
    // Changing the language does too.
    const plain = typed.applyUnsafe(typed.tr.setNodeMarkupUnsafe(9, undefined, { language: "cobol" }))
    expect(decorations(plain)).toEqual([])
    const back = plain.applyUnsafe(plain.tr.setNodeMarkupUnsafe(9, undefined, { language: "python" }))
    expect(Array.map(decorations(back), ([text]) => text)).toEqual(["=", "1"])
  })

  it("leaves the decorations alone when only the selection moves", () => {
    const state = stateOf(docOf(code("json", "[1]")))
    const next = state.applyUnsafe(state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, 2)))
    expect(codeHighlightKey.getState(next)).toEqual(codeHighlightKey.getState(state))
  })

  it("adds a language attribute to code_block in an extension", () => {
    const editor = createEditorUnsafe(union(defineBasicExtension(), defineCodeHighlight({ highlighter })))
    const block = editor.schema.nodes.code_block.createUnsafe({ language: "sql" }, editor.schema.textUnsafe("x"))
    expect(block.attrs.language).toBe("sql")
  })
})

describe("HTML", () => {
  const serializer = highlightSerializer(schema, highlighter)

  it("writes token spans and the language class", () => {
    expect(toHTML(docOf(code("py", "x = 'a' # c")), { serializer, document })).toBe(
      '<pre data-language="py"><code class="language-py">x <span class="tok-operator">=</span> ' +
        '<span class="tok-string">\'a\'</span> <span class="tok-comment"># c</span></code></pre>'
    )
  })

  it("writes code in an unknown language, and other nodes, as before", () => {
    const doc = docOf(code("cobol", "x < 1"), para("y"), code("", "z"))
    expect(toHTML(doc, { serializer, document })).toBe(toHTML(doc, { document }))
  })

  it("keeps the base serializer's attributes", () => {
    const fenced = markdownSchema.nodes.doc.createUnsafe(undefined, [
      markdownSchema.nodes.code_block.createUnsafe({ params: "json" }, markdownSchema.textUnsafe("1"))
    ])
    expect(toHTML(fenced, { serializer: highlightSerializer(markdownSchema, highlighter), document })).toBe(
      '<pre data-params="json"><code class="language-json"><span class="tok-number">1</span></code></pre>'
    )
  })

  it("writes a language class the base serializer already writes once", () => {
    const classed = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.oneOrMore("code_block") },
        code_block: {
          ...codeBlockSpec,
          toDOM: (node: Node<any, any>) => ["pre", ["code", { class: `code language-${node.attrs.language}` }, 0]]
        },
        text: {}
      }
    })
    const doc = classed.nodes.doc.createUnsafe(undefined, [
      classed.nodes.code_block.createUnsafe({ language: "json" }, classed.textUnsafe("1"))
    ])
    expect(toHTML(doc, { serializer: highlightSerializer(classed, highlighter), document })).toBe(
      '<pre><code class="code language-json"><span class="tok-number">1</span></code></pre>'
    )
  })

  it("round-trips through HTML", () => {
    const doc = docOf(code("ts", "let a = 1"))
    expect(fromHTMLUnsafe(schema, toHTML(doc, { serializer, document }), { document }).eq(doc)).toBe(true)
  })
})
