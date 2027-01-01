// Ported from prosemirror-markdown/test/test-parse.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownSerializer,
  schema
} from "@thomasfosterau/effect-richtext/Markdown"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { eq } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { a, blockquote, br, code, doc, em, h1, h2, hr, img, li, link, ol, ol3, p, pre, strong, ul } from "./build.ts"

function parse(text: string, doc: Node<any>) {
  ist(defaultMarkdownParser.parseUnsafe(text), doc, eq)
}

function serialize(doc: Node<any>, text: string) {
  ist(defaultMarkdownSerializer.serializeUnsafe(doc), text)
}

function same(text: string, doc: Node<any>) {
  parse(text, doc)
  serialize(doc, text)
}

const roundTrip = (document: Node<any>) =>
  defaultMarkdownParser.parseUnsafe(defaultMarkdownSerializer.serializeUnsafe(document)).toString()

const image = (alt: string) => schema.nodeUnsafe("image", { src: "x", alt })

const titled = (title: string) =>
  doc(p(link({ href: "x", title }, "a")), p(schema.nodeUnsafe("image", { src: "x", title, alt: "b" })))

const fenced = (params: string) => doc(schema.nodeUnsafe("code_block", { params }, [schema.textUnsafe("<i>")]))

const linkedImage = () => em(strong(link({ href: "https://x.org" }, img({ src: "x.png", alt: "" }))))

const callback = (level: number, text: string) => schema.nodeUnsafe("heading", { level }, [schema.textUnsafe(text)])

describe("markdown", () => {
  it("parses a paragraph", () => same("hello!", doc(p("hello!"))))

  it("parses headings", () => same("# one\n\n## two\n\nthree", doc(h1("one"), h2("two"), p("three"))))

  it("parses a blockquote", () =>
    same("> once\n\n> > twice", doc(blockquote(p("once")), blockquote(blockquote(p("twice"))))))

  // FIXME bring back testing for preserving bullets and tight attrs
  // when supported again

  it("parses a bullet list", () =>
    same("* foo\n\n  * bar\n\n  * baz\n\n* quux", doc(ul(li(p("foo"), ul(li(p("bar")), li(p("baz")))), li(p("quux"))))))

  it("parses an ordered list", () =>
    same(
      "1. Hello\n\n2. Goodbye\n\n3. Nest\n\n   1. Hey\n\n   2. Aye",
      doc(ol(li(p("Hello")), li(p("Goodbye")), li(p("Nest"), ol(li(p("Hey")), li(p("Aye"))))))
    ))

  it("preserves ordered list start number", () => same("3. Foo\n\n4. Bar", doc(ol3(li(p("Foo")), li(p("Bar"))))))

  it("can parse a heading in a list", () => same("* # Foo", doc(ul(li(h1("Foo"))))))

  it("parses a code block", () =>
    same(
      "Some code:\n\n```\nHere it is\n```\n\nPara",
      doc(
        p("Some code:"),
        schema.nodeUnsafe("code_block", { params: "" }, [schema.textUnsafe("Here it is")]),
        p("Para")
      )
    ))

  it("parses an intended code block", () =>
    parse("Some code:\n\n    Here it is\n\nPara", doc(p("Some code:"), pre("Here it is"), p("Para"))))

  it("parses a fenced code block with info string", () =>
    same(
      "foo\n\n```javascript\n1\n```",
      doc(p("foo"), schema.nodeUnsafe("code_block", { params: "javascript" }, [schema.textUnsafe("1")]))
    ))

  it("parses inline marks", () =>
    same(
      "Hello. Some *em* text, some **strong** text, and some `code`",
      doc(p("Hello. Some ", em("em"), " text, some ", strong("strong"), " text, and some ", code("code")))
    ))

  it("parses overlapping inline marks", () =>
    same(
      "This is **strong *emphasized text with `code` in* it**",
      doc(p("This is ", strong("strong ", em("emphasized text with ", code("code"), " in"), " it")))
    ))

  it("parses links inside strong text", () => same("**[link](foo) is bold**", doc(p(strong(a("link"), " is bold")))))

  it("parses emphasis inside links", () =>
    same("[link *foo **bar** `#`*](foo)", doc(p(a("link ", em("foo ", strong("bar"), " ", code("#")))))))

  it("parses code mark inside strong text", () => same("**`code` is bold**", doc(p(strong(code("code"), " is bold")))))

  it("parses code mark containing backticks", () =>
    same("``` one backtick: ` two backticks: `` ```", doc(p(code("one backtick: ` two backticks: ``")))))

  it("parses code mark containing only whitespace", () =>
    serialize(doc(p("Three spaces: ", code("   "))), "Three spaces: `   `"))

  it("parses hard breaks", () => {
    same("foo\\\nbar", doc(p("foo", br(), "bar")))
    same("*foo\\\nbar*", doc(p(em("foo", br(), "bar"))))
  })

  it("parses links", () => same("My [link](foo) goes to foo", doc(p("My ", a("link"), " goes to foo"))))

  it("parses urls", () =>
    same(
      "Link to <https://prosemirror.net>",
      doc(p("Link to ", link({ href: "https://prosemirror.net" }, "https://prosemirror.net")))
    ))

  it("correctly serializes relative urls", () => {
    same("[foo.html](foo.html)", doc(p(link({ href: "foo.html" }, "foo.html"))))
  })

  it("can handle link titles", () => {
    same('[a](x.html "title \\"quoted\\"")', doc(p(link({ href: "x.html", title: 'title "quoted"' }, "a"))))
  })

  // Each value used to end its own construct, leaving the rest as live Markdown.
  it("keeps a title inside its quotes", () => {
    same('[a](x "\\\\\\"><i>")\n\n![b](x "\\\\\\"><i>")', titled('\\"><i>'))
    same('[a](x "1&#10;&#10;<i>")\n\n![b](x "1&#10;&#10;<i>")', titled("1\n\n<i>"))
    same('[a](x "\\&quot;")\n\n![b](x "\\&quot;")', titled("&quot;"))
  })

  it("keeps a code block's info string on its line", () => {
    same("```js&#10;&#96;&#96;&#96;\n<i>\n```", fenced("js\n```"))
    same("```a\\\\b\n<i>\n```", fenced("a\\b"))
  })

  it("keeps a blank line in inline code inside the code", () => serialize(doc(p(code("a\r\n\n# b"))), "`a  # b`"))

  it("indents a line after a carriage return", () => serialize(doc(ul(li(pre("a\r# b")))), "* ```\n  a\n  # b\n  ```"))

  it("doesn't escape underscores in link", () => {
    same("[link](http://foo.com/a_b_c)", doc(p(link({ href: "http://foo.com/a_b_c" }, "link"))))
  })

  it("parses emphasized urls", () =>
    same(
      "Link to *<https://prosemirror.net>*",
      doc(p("Link to ", em(link({ href: "https://prosemirror.net" }, "https://prosemirror.net"))))
    ))

  it("parses an image", () => same("Here's an image: ![x](img.png)", doc(p("Here's an image: ", img()))))

  it("parses a line break", () => same("line one\\\nline two", doc(p("line one", br(), "line two"))))

  it("parses a horizontal rule", () => same("one two\n\n---\n\nthree", doc(p("one two"), hr(), p("three"))))

  it("ignores HTML tags", () => same("Foo < img> bar", doc(p("Foo < img> bar"))))

  it("doesn't accidentally generate list markup", () => same("1\\. foo", doc(p("1. foo"))))

  it("doesn't fail with line break inside inline mark", () =>
    serialize(doc(p(strong("text1\ntext2"))), "**text1\ntext2**"))

  it("drops trailing hard breaks", () => serialize(doc(p("a", br(), br())), "a"))

  it("expels enclosing whitespace from inside emphasis", () =>
    serialize(
      doc(p("Some emphasized text with", strong(em("  whitespace   ")), "surrounding the emphasis.")),
      "Some emphasized text with  ***whitespace***   surrounding the emphasis."
    ))

  it("expels whitespace from emphasis with a nested mark", () =>
    serialize(doc(p("One", em(" two ", a("three"), " four "), "five")), "One *two [three](foo) four* five"))

  it("properly expels whitespace before a hard break", () =>
    serialize(doc(p(strong("foo ", br()), "bar")), "**foo** \\\nbar"))

  it("doesn't crash when a block ends in a hard break", () => serialize(doc(p(strong("foo", br()))), "**foo**"))

  it("drops nodes when all whitespace is expelled from them", () =>
    serialize(doc(p("Text with", em(" "), "an emphasized space")), "Text with an emphasized space"))

  it("preserves list tightness", () => {
    same("* foo\n* bar", doc(ul({ tight: true }, li(p("foo")), li(p("bar")))))
    same("1. foo\n2. bar", doc(ol({ tight: true }, li(p("foo")), li(p("bar")))))
  })

  it("doesn't put a code block after a list item inside the list item", () =>
    same("* list item\n\n```\ncode\n```", doc(ul({ tight: true }, li(p("list item"))), pre("code"))))

  it("doesn't escape characters in code", () => same("foo`*`", doc(p("foo", code("*")))))

  it("doesn't escape underscores between word characters", () => same("abc_def", doc(p("abc_def"))))

  it("doesn't escape strips of underscores between word characters", () => same("abc___def", doc(p("abc___def"))))

  it("escapes underscores at word boundaries", () => same("\\_abc\\_", doc(p("_abc_"))))

  it("escapes underscores surrounded by non-word characters", () => same("/\\_abc\\_)", doc(p("/_abc_)"))))

  it("ensure no escapes in url", () =>
    parse(
      "[text](https://example.com/_file/#~anchor)",
      doc(p(a({ href: "https://example.com/_file/#~anchor" }, "text")))
    ))

  it("ensure no escapes in autolinks", () =>
    same(
      "<https://example.com/_file/#~anchor>",
      doc(p(a({ href: "https://example.com/_file/#~anchor" }, "https://example.com/_file/#~anchor")))
    ))

  it("escape ! in front of links", () => serialize(doc(p("!", a("text"))), "\\![text](foo)"))

  it("escape of URL in links and images", () => {
    serialize(doc(p(a({ href: "foo):" }, "link"))), "[link](foo\\):)")
    serialize(doc(p(a({ href: "(foo" }, "link"))), "[link](\\(foo)")
    serialize(doc(p(img({ src: "foo):" }))), "![x](foo\\):)")
    serialize(doc(p(img({ src: "(foo" }))), "![x](\\(foo)")
    serialize(doc(p(a({ title: "bar", href: 'foo%20"' }, "link"))), '[link](foo%20\\" "bar")')
  })

  it("escapes extra characters from options", () => {
    const markdownSerializer = new MarkdownSerializer(
      defaultMarkdownSerializer.nodes,
      defaultMarkdownSerializer.marks,
      { escapeExtraCharacters: /[|!]/g }
    )
    ist(markdownSerializer.serializeUnsafe(doc(p("foo|bar!"))), "foo\\|bar\\!")
  })

  it("escapes list markers inside lists", () => {
    same("* 1\\. hi\n\n* x", doc(ul(li(p("1. hi")), li(p("x")))))
  })

  it("does not escape list markers in the middle of paragraphs", () => {
    same("123 [0. com](foo)\n\n123 [2. 2](foo)", doc(p("123 ", a("0. com")), p("123 ", a("2. 2"))))
  })

  it("does not escape list markers without space after them", () => {
    same("1.2kg", doc(p("1.2kg")))
  })

  it("escapes ATX heading markers with space after them", () => {
    same("\\### text", doc(p("### text")))
  })

  it("escapes ATX heading markers followed by the end of line", () => {
    same("\\###", doc(p("###")))
  })

  it("does not escape ATX heading markers without space after them", () => {
    same("#hashtag", doc(p("#hashtag")))
  })

  it("does not escape ATX heading markers consisting of more than 6 in a sequence", () => {
    same("#######", doc(p("#######")))
  })

  it("keeps Unicode space after ATX heading markers when escaping", () => {
    same("\\#　こんにちは", doc(p("#　こんにちは")))
  })

  it("doesn't escape block-start characters in header", () => {
    same("# 1. foo", doc(h1("1. foo")))
  })
  it("doesn't escape +++", () => {
    same("+++", doc(p("+++")))
  })

  it("code block fence adjusts to content", () => {
    same("````\n```\ncode\n```\n````", doc(pre("```\ncode\n```")))
  })

  it("parses a code block ends with empty line", () => {
    const originalText = "1\n"
    const mdText = defaultMarkdownSerializer.serializeUnsafe(
      doc(schema.nodeUnsafe("code_block", { params: "" }, [schema.textUnsafe(originalText)]))
    )
    same(mdText, doc(schema.nodeUnsafe("code_block", { params: "" }, [schema.textUnsafe(originalText)])))
  })

  // prosemirror-markdown 1.13.6 / 1.13.7: whitespace is only expelled from
  // marks that open or close at that node, so no stray delimiters appear.
  it("expels whitespace correctly when a mark run is broken up", () =>
    serialize(doc(p(em(strong("a")), strong(" b"), "c")), "***a*** **b**c"))

  // prosemirror-markdown 1.13.5
  it("keeps an ordered list starting at 0", () =>
    serialize(doc(schema.nodeUnsafe("ordered_list", { order: 0 }, [li(p("x"))])), "0. x"))

  it("escapes entity references and autolinks", () =>
    same("AT\\&amp;T \\&copy; see \\<https://a.example>", doc(p("AT&amp;T &copy; see <https://a.example>"))))

  it("escapes a `N)` list marker at line start", () => same("1\\) first", doc(p("1) first"))))

  it("keeps a paragraph's leading spaces", () => same("&#32;   indented", doc(p("    indented"))))

  it("escapes line-start text after a hard break", () =>
    same("a\\\n\\# b\\\n\\> c\\\n\\- d\\\n1\\. e", doc(p("a", br(), "# b", br(), "> c", br(), "- d", br(), "1. e"))))

  it("keeps adjacent lists of the same kind apart", () => {
    const twoBullets = doc(ul(li(p("a"))), ul(li(p("b"))))
    ist(roundTrip(twoBullets), twoBullets.toString())
    const threeOrdered = doc(ol(li(p("a"))), ol(li(p("b"))), ol(li(p("c"))))
    ist(roundTrip(threeOrdered), threeOrdered.toString())
    const rules = doc(blockquote(ul(li(hr())), ul(li(hr()))))
    ist(roundTrip(rules), rules.toString())
  })

  it("escapes a bullet marker that is a whole line", () => {
    const plus = doc(p("+"), p("-"), p("*"))
    ist(roundTrip(plus), plus.toString())
  })

  it("escapes a heading's last word when it would close the heading", () => {
    same("##### \\#", doc(callback(5, "#")))
    same("# a \\##", doc(callback(1, "a ##")))
    serialize(doc(h1("a#")), "# a#")
  })

  it("escapes an exclamation mark after an escaped backslash before a link", () =>
    same("a \\\\\\![b](foo)", doc(p("a \\!", a("b")))))

  it("keeps an image's whole alt text", () => {
    parse("![a *b* c](x)", doc(p(image("a b c"))))
    parse("![AT&amp;T](x)", doc(p(image("AT&T"))))
    same("![a \\[b\\]](x)", doc(p(image("a [b]"))))
  })

  it("parses an ordered list starting at 0", () =>
    ist(defaultMarkdownSerializer.serializeUnsafe(defaultMarkdownParser.parseUnsafe("0. x")), "0. x"))

  it("pads inline code that starts and ends with a space", () => same("`  a  `", doc(p(code(" a ")))))

  it("round-trips emphasis next to other inline delimiters", () => {
    const documents = [
      doc(p(em("a"), linkedImage())),
      doc(h1(linkedImage(), link({ href: "https://x.org" }, code("# 1")))),
      doc(p(em(strong(img())), em(br()), em("ba"), linkedImage())),
      doc(p(em(strong(img())), em("~."), em(strong(link({ href: "https://x.org" }, code("a")))))),
      doc(p(em(link({ href: "x(1)" }, "a~~`b")), "a[a_<"))
    ]
    documents.forEach((document) => {
      const text = defaultMarkdownSerializer.serializeUnsafe(document)
      const parsed = defaultMarkdownParser.parseUnsafe(text)
      ist(parsed.toString(), document.toString())
      ist(defaultMarkdownSerializer.serializeUnsafe(parsed), text)
    })
  })

  it("round-trips emphasis next to punctuation and parsed delimiter runs", () => {
    const documents: Array<Node<any>> = [
      doc(p(em(img()), "b1")),
      doc(p("a", em("!"))),
      ...["#### *[alt](x.png)**", "*a**[[](x.png)](https://x.org)***"].map((source) =>
        defaultMarkdownParser.parseUnsafe(source)
      )
    ]
    documents.forEach((document) => {
      const text = defaultMarkdownSerializer.serializeUnsafe(document)
      const parsed = defaultMarkdownParser.parseUnsafe(text)
      ist(parsed.toString(), document.toString())
      ist(defaultMarkdownSerializer.serializeUnsafe(parsed), text)
    })
  })
})
