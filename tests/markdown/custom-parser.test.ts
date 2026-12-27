// Ported from prosemirror-markdown/test/test-custom-parser.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import { defaultMarkdownParser, MarkdownParser, schema } from "@thomasfosterau/effect-richtext/Markdown"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { eq } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { br, doc, p } from "./build.ts"

const ignoreBlockquoteParser = new MarkdownParser(schema, {
  blockquote: { ignore: true },
  paragraph: { block: "paragraph" },
  softBreak: { node: "hard_break" }
})

function parseWith(parser: MarkdownParser<any>) {
  return (text: string, doc: Node<any>) => {
    ist(parser.parseUnsafe(text), doc, eq)
  }
}

describe("custom markdown parser", () => {
  it("ignores a blockquote", () => parseWith(ignoreBlockquoteParser)("> hello!", doc(p("hello!"))))

  it("converts softbreaks to hard_break nodes", () =>
    parseWith(ignoreBlockquoteParser)("hello\nworld!", doc(p("hello", br(), "world!"))))

  it("reads tags as text without a rule for html, and as raw HTML with one", () => {
    // The builders would take `<div>` for a position tag.
    ist(
      defaultMarkdownParser.parseUnsafe("<div>\n*a*\n</div>").toString(),
      'doc(paragraph("<div> ", em("a"), " </div>"))'
    )
    const dropHtml = new MarkdownParser(schema, { ...defaultMarkdownParser.rules, html: { ignore: true } })
    parseWith(dropHtml)("<div>\n*a*\n</div>\n\nb<i>c</i>", doc(p("bc")))
  })
})
