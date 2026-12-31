// Ported from prosemirror-model/test/test-dom.ts
// (MIT licensed, copyright Marijn Haverbeke and others).
import * as Predicate from "effect/Predicate"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import {
  Content,
  DocSchema,
  type DOMOutputSpec,
  DOMParser,
  type DOMPosition,
  DOMSerializer,
  Fragment,
  type Mark,
  type Node as PMNode,
  type ParseOptions,
  Slice
} from "@thomasfosterau/effect-richtext/Model"
import {
  a,
  blockquote,
  br,
  builders,
  code,
  doc,
  em,
  eq,
  h1,
  h2,
  hr,
  img,
  li,
  ol,
  p,
  pre,
  schema,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf, present } from "../utils/present.ts"

const xmlDocument = document.implementation.createDocument(null, "tag", null)

const parser = DOMParser.fromSchema(schema)
const serializer = DOMSerializer.fromSchema(schema)

const nodeSpecs = schema.spec.nodes
const markSpecs = schema.spec.marks

function domFrom(html: string, document_: Document = document) {
  const dom = document_.createElement("div")
  dom.innerHTML = html
  return dom
}

function recover(html: string | HTMLElement, doc: PMNode<any>, options?: ParseOptions<any>) {
  return () => {
    const dom = document.createElement("div")
    if (Predicate.isString(html)) dom.innerHTML = html
    else dom.appendChild(html)
    ist(parser.parseUnsafe(dom, options), doc, eq)
  }
}

function parse(html: string, options: ParseOptions<any>, doc: PMNode<any>) {
  return () => {
    const dom = document.createElement("div")
    dom.innerHTML = html
    const result = parser.parseUnsafe(dom, options)
    ist(result, doc, eq)
  }
}

function open(
  html: string,
  nodes: Array<string | PMNode<any>>,
  openStart: number,
  openEnd: number,
  options?: ParseOptions<any>
) {
  return () => {
    const dom = document.createElement("div")
    dom.innerHTML = html
    const result = parser.parseSliceUnsafe(dom, options)
    ist(
      result,
      new Slice(
        Fragment.from(nodes.map((node) => (Predicate.isString(node) ? schema.textUnsafe(node) : node))),
        openStart,
        openEnd
      ),
      eq
    )
  }
}

function find(html: string, doc: PMNode<any> & { readonly tag: { readonly [tag: string]: number } }) {
  return () => {
    const dom = document.createElement("div")
    dom.innerHTML = html
    const tag = present(dom.querySelector("var")),
      parent = present(tag.parentNode),
      prev = tag.previousSibling,
      next = tag.nextSibling
    let pos: DOMPosition
    if (prev && next && prev.nodeType == 3 && next.nodeType == 3) {
      pos = { node: prev, offset: present(prev.nodeValue).length }
      prev.nodeValue += present(next.nodeValue)
      parent.removeChild(next)
    } else {
      pos = { node: parent, offset: Array.prototype.indexOf.call(parent.childNodes, tag) }
    }
    parent.removeChild(tag)
    const result = parser.parseUnsafe(dom, {
      findPositions: [pos]
    })
    ist(result, doc, eq)
    ist(pos.pos, doc.tag.a)
  }
}

function contextParser(context: string) {
  return new DOMParser(schema, [{ tag: "foo", node: "horizontal_rule", context }, ...DOMParser.schemaRules(schema)])
}

function nsParse(doc: Node, namespace?: string) {
  const schema = DocSchema.makeUnsafe({
    nodes: {
      doc: { content: Content.zeroOrMore("h") },
      text: {},
      h: { parseDOM: [{ tag: "h", ...(namespace !== undefined && { namespace: Option.some(namespace) }) }] }
    }
  })
  return DOMParser.fromSchema(schema).parseUnsafe(doc)
}

function test(doc: PMNode<any>, html: string, document_: Document = document) {
  return () => {
    const derivedDOM = document_.createElement("div"),
      schema = doc.type.schema
    derivedDOM.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document: document_ }))
    const declaredDOM = domFrom(html, document_)

    ist(derivedDOM.innerHTML, declaredDOM.innerHTML)
    ist(DOMParser.fromSchema(schema).parseUnsafe(derivedDOM), doc, eq)
  }
}

describe("DOMParser", () => {
  describe("parse", () => {
    it("can represent simple node", test(doc(p("hello")), "<p>hello</p>"))

    it("can represent a line break", test(doc(p("hi", br(), "there")), "<p>hi<br/>there</p>"))

    it(
      "can represent an image",
      test(doc(p("hi", img({ alt: "x" }), "there")), '<p>hi<img src="img.png" alt="x"/>there</p>')
    )

    it(
      "joins styles",
      test(
        doc(p("one", strong("two", em("three")), em("four"), "five")),
        "<p>one<strong>two</strong><em><strong>three</strong>four</em>five</p>"
      )
    )

    it(
      "can represent links",
      test(
        doc(p("a ", a({ href: "foo" }, "big ", a({ href: "bar" }, "nested"), " link"))),
        '<p>a <a href="foo">big </a><a href="bar">nested</a><a href="foo"> link</a></p>'
      )
    )

    it(
      "can represent and unordered list",
      test(
        doc(ul(li(p("one")), li(p("two")), li(p("three", strong("!")))), p("after")),
        "<ul><li><p>one</p></li><li><p>two</p></li><li><p>three<strong>!</strong></p></li></ul><p>after</p>"
      )
    )

    it(
      "can represent an ordered list",
      test(
        doc(ol(li(p("one")), li(p("two")), li(p("three", strong("!")))), p("after")),
        "<ol><li><p>one</p></li><li><p>two</p></li><li><p>three<strong>!</strong></p></li></ol><p>after</p>"
      )
    )

    it(
      "can represent a blockquote",
      test(doc(blockquote(p("hello"), p("bye"))), "<blockquote><p>hello</p><p>bye</p></blockquote>")
    )

    it(
      "can represent a nested blockquote",
      test(
        doc(blockquote(blockquote(blockquote(p("he said"))), p("i said"))),
        "<blockquote><blockquote><blockquote><p>he said</p></blockquote></blockquote><p>i said</p></blockquote>"
      )
    )

    it("can represent headings", test(doc(h1("one"), h2("two"), p("text")), "<h1>one</h1><h2>two</h2><p>text</p>"))

    it(
      "can represent inline code",
      test(
        doc(p("text and ", code("code that is ", em("emphasized"), "..."))),
        "<p>text and <code>code that is </code><em><code>emphasized</code></em><code>...</code></p>"
      )
    )

    it(
      "can represent a code block",
      test(
        doc(blockquote(pre("some code")), p("and")),
        "<blockquote><pre><code>some code</code></pre></blockquote><p>and</p>"
      )
    )

    it("supports leaf nodes in marks", test(doc(p(em("hi", br(), "x"))), "<p><em>hi<br>x</em></p>"))

    it("doesn't collapse non-breaking spaces", test(doc(p("   hello ")), "<p>   hello </p>"))

    it("can parse marks on block nodes", () => {
      const commentSchema = DocSchema.makeUnsafe({
        nodes: { ...nodeSpecs, doc: { marks: "comment", ...nodeSpecs.doc } },
        marks: {
          ...markSpecs,
          comment: {
            parseDOM: [{ tag: "div.comment" }],
            toDOM(): DOMOutputSpec {
              return ["div", { class: "comment" }, 0]
            }
          }
        }
      })
      const buildersResult = builders(commentSchema)
      test(
        buildersResult.doc(
          buildersResult.paragraph("one"),
          buildersResult.comment(
            buildersResult.paragraph("two"),
            buildersResult.paragraph(buildersResult.strong("three"))
          ),
          buildersResult.paragraph("four")
        ),
        '<p>one</p><div class="comment"><p>two</p><p><strong>three</strong></p></div><p>four</p>'
      )()
    })

    it.effect("parses unique, non-exclusive, same-typed marks", () =>
      Effect.gen(function* () {
        const commentSchema = DocSchema.makeUnsafe({
          nodes: nodeSpecs,
          marks: {
            ...markSpecs,
            comment: {
              attrs: { id: { default: null } },
              parseDOM: [
                {
                  tag: "span.comment",
                  getAttrs(dom: HTMLElement) {
                    return { id: parseInt(present(dom.getAttribute("data-id")), 10) }
                  }
                }
              ],
              excludes: "",
              toDOM(mark: Mark<any, any>): DOMOutputSpec {
                return ["span", { class: "comment", "data-id": mark.attrs.id }, 0]
              }
            }
          }
        })
        const currentCommentSchema = commentSchema
        const text = yield* currentCommentSchema.text("double comment", [
          yield* currentCommentSchema.marks.comment.create({ id: 1 }),
          yield* currentCommentSchema.marks.comment.create({ id: 2 })
        ])
        const para = yield* currentCommentSchema.nodes.paragraph.createAndFill(undefined, [text])
        const andFill = yield* currentCommentSchema.nodes.doc.createAndFill(undefined, [para])
        test(
          andFill,
          '<p><span class="comment" data-id="1"><span class="comment" data-id="2">double comment</span></span></p>'
        )()
      })
    )

    it("serializes non-spanning marks correctly", () => {
      const markSchema = DocSchema.makeUnsafe({
        nodes: nodeSpecs,
        marks: {
          ...markSpecs,
          test: {
            parseDOM: [{ tag: "test" }],
            toDOM(): DOMOutputSpec {
              return ["test", 0]
            },
            spanning: false
          }
        }
      })
      const buildersResult = builders(markSchema)
      test(
        buildersResult.doc(buildersResult.paragraph(buildersResult.test("a", buildersResult.image({ src: "x" }), "b"))),
        '<p><test>a</test><test><img src="x"></test><test>b</test></p>'
      )()
    })

    it("serializes an element and an attribute with XML namespace", () => {
      const xmlnsSchema = DocSchema.makeUnsafe({
        nodes: {
          doc: { content: Content.zeroOrMore("svg") },
          text: {},
          svg: {
            parseDOM: [{ tag: "svg", namespace: Option.some("http://www.w3.org/2000/svg") }],
            group: "block",
            toDOM() {
              return ["http://www.w3.org/2000/svg svg", ["use", { "http://www.w3.org/1999/xlink href": "#svg-id" }]]
            }
          }
        }
      })

      const buildersResult = builders(xmlnsSchema)
      const taggedNode = buildersResult.doc(buildersResult.svg())
      // The original compares against the `innerHTML` of
      // '<svg xmlns="http://www.w3.org/2000/svg"><use xmlns:ns1="http://www.w3.org/1999/xlink" ns1:href="#svg-id"/></svg>'
      // parsed in an XML document. happy-dom parses `innerHTML` as HTML
      // even in XML documents and serializes namespaced nodes without
      // namespace declarations, so we compare against HTML serialization
      // (happy-dom drops the `xlink:` prefix that browsers and
      // `Html.makeDocument()` write) and check the namespaces explicitly
      // below.
      const derivedDOM = xmlDocument.createElement("div")
      derivedDOM.appendChild(
        DOMSerializer.fromSchema(xmlnsSchema).serializeFragment(taggedNode.content, { document: xmlDocument })
      )
      ist(
        ['<svg><use href="#svg-id"></use></svg>', '<svg><use xlink:href="#svg-id"></use></svg>'].includes(
          derivedDOM.innerHTML
        )
      )
      ist(DOMParser.fromSchema(xmlnsSchema).parseUnsafe(derivedDOM), taggedNode, eq)

      const dom = xmlDocument.createElement("div")
      dom.appendChild(
        DOMSerializer.fromSchema(xmlnsSchema).serializeFragment(taggedNode.content, { document: xmlDocument })
      )
      ist(present(dom.querySelector("svg")).namespaceURI, "http://www.w3.org/2000/svg")
      ist(present(dom.querySelector("use")).namespaceURI, "http://www.w3.org/2000/svg")
      ist(present(dom.querySelector("use")).attributes[0].namespaceURI, "http://www.w3.org/1999/xlink")
    })

    it("can recover a list item", recover("<ol><p>Oh no</p></ol>", doc(ol(li(p("Oh no"))))))

    it("wraps a list item in a list", recover("<li>hey</li>", doc(ol(li(p("hey"))))))

    it("can turn divs into paragraphs", recover("<div>hi</div><div>bye</div>", doc(p("hi"), p("bye"))))

    it(
      "interprets <i> and <b> as emphasis and strong",
      recover("<p><i>hello <b>there</b></i></p>", doc(p(em("hello ", strong("there")))))
    )

    it("wraps stray text in a paragraph", recover("hi", doc(p("hi"))))

    it("ignores an extra wrapping <div>", recover("<div><p>one</p><p>two</p></div>", doc(p("one"), p("two"))))

    it(
      "ignores meaningless whitespace",
      recover(" <blockquote> <p>woo  \n  <em> hooo</em></p> </blockquote> ", doc(blockquote(p("woo ", em("hooo")))))
    )

    it("removes whitespace after a hard break", recover("<p>hello<br>\n  world</p>", doc(p("hello", br(), "world"))))

    it(
      "converts br nodes to newlines when they would otherwise be ignored",
      recover("<pre>foo<br>bar</pre>", doc(pre("foo\nbar")))
    )

    it(
      "finds a valid place for invalid content",
      recover("<ul><li>hi</li><p>whoah</p><li>again</li></ul>", doc(ul(li(p("hi")), li(p("whoah")), li(p("again")))))
    )

    it(
      "moves nodes up when they don't fit the current context",
      recover("<div>hello<hr/>bye</div>", doc(p("hello"), hr(), p("bye")))
    )

    it(
      "doesn't ignore whitespace-only text nodes",
      recover("<p><em>one</em> <strong>two</strong></p>", doc(p(em("one"), " ", strong("two"))))
    )

    it("can handle stray tab characters", recover("<p> <b>&#09;</b></p>", doc(p())))

    it("normalizes random spaces", recover("<p><b>1 </b>  </p>", doc(p(strong("1")))))

    it("can parse an empty code block", recover("<pre></pre>", doc(pre())))

    it("preserves trailing space in a code block", recover("<pre>foo\n</pre>", doc(pre("foo\n"))))

    it(
      "normalizes newlines when preserving whitespace",
      recover("<p>foo  bar\nbaz</p>", doc(p("foo  bar baz")), { preserveWhitespace: true })
    )

    it("ignores <script> tags", recover("<p>hello<script>alert('x')</script>!</p>", doc(p("hello!"))))

    it(
      "can handle a head/body input structure",
      recover("<head><title>T</title><meta charset='utf8'/></head><body>hi</body>", doc(p("hi")))
    )

    it(
      "only applies a mark once",
      recover(
        "<p>A <strong>big <strong>strong</strong> monster</strong>.</p>",
        doc(p("A ", strong("big strong monster"), "."))
      )
    )

    it(
      "interprets font-style: italic as em",
      recover("<p><span style='font-style: italic'>Hello</span>!</p>", doc(p(em("Hello"), "!")))
    )

    it(
      "interprets font-weight: bold as strong",
      recover("<p style='font-weight: bold'>Hello</p>", doc(p(strong("Hello"))))
    )

    it(
      "allows clearing of pending marks",
      // The original input ends in an unterminated `</blockquote`, which
      // browsers and jsdom drop but happy-dom parses as text, so the tag
      // is closed here.
      recover(
        "<blockquote style='font-style: italic'><p style='font-style: normal'>One</p><p>Two</p></blockquote>",
        doc(blockquote(p("One"), p(em("Two"))))
      )
    )

    it(
      "allo clearing of active marks",
      recover(
        "<ul><li style='font-style:italic'><p><span>Foo</span><span></span>" +
          "<span style='font-style:normal'>Bar</span></p></li></ul>",
        doc(ul(li(p(em("Foo"), "Bar"))))
      )
    )

    it("ignores unknown inline tags", recover("<p><u>a</u>bc</p>", doc(p("abc"))))

    it(
      "can add marks specified before their parent node is opened",
      recover("<em>hi</em> you", doc(p(em("hi"), " you")))
    )

    it(
      "keeps applying a mark for the all of the node's content",
      recover("<p><strong><span>xx</span>bar</strong></p>", doc(p(strong("xxbar"))))
    )

    it(
      "doesn't ignore whitespace-only nodes in preserveWhitespace full mode",
      recover("<span> </span>x", doc(p(" x")), { preserveWhitespace: "full" })
    )

    it(
      "closes block with inline content on seeing block-level children",
      recover("<div><br><div>CCC</div><div>DDD</div><br></div>", doc(p(br()), p("CCC"), p("DDD"), p(br())))
    )

    it("can move a block node out of a paragraph", () => {
      const dom = document.createElement("p")
      dom.appendChild(document.createTextNode("Hello"))
      dom.appendChild(document.createElement("hr"))
      recover(dom, doc(p("Hello"), hr()))()
    })

    it(
      "accepts the topNode option",
      parse(
        "<li>wow</li><li>such</li>",
        { topNode: Effect.runSync(schema.nodes.bullet_list.createAndFill()) },
        ul(li(p("wow")), li(p("such")))
      )
    )

    const item = Effect.runSync(schema.nodes.list_item.createAndFill())
    it(
      "accepts the topMatch option",
      parse("<ul><li>x</li></ul>", { topNode: item, topMatch: item.contentMatchAtUnsafe(1) }, li(ul(li(p("x")))))
    )

    it(
      "accepts from and to options",
      parse("<hr><p>foo</p><p>bar</p><img>", { from: 1, to: 3 }, doc(p("foo"), p("bar")))
    )

    it("accepts the preserveWhitespace option", parse("foo   bar", { preserveWhitespace: true }, doc(p("foo   bar"))))

    it("can parse an open slice", open("foo", ["foo"], 0, 0))

    it("will accept weird siblings", open("foo<p>bar</p>", ["foo", p("bar")], 0, 1))

    it(
      "will open all the way to the inner nodes",
      open("<ul><li>foo</li><li>bar<br></li></ul>", [ul(li(p("foo")), li(p("bar", br())))], 3, 3)
    )

    it("accepts content open to the left", open("<li><ul><li>a</li></ul></li>", [li(ul(li(p("a"))))], 4, 4))

    it("accepts content open to the right", open("<li>foo</li><li></li>", [li(p("foo")), li()], 2, 1))

    it(
      "will create textblocks for block nodes",
      open("<div><div>foo</div><div>bar</div></div>", [p("foo"), p("bar")], 1, 1)
    )

    it(
      "can parse marks at the start of defaulted textblocks",
      open("<div>foo</div><div><em>bar</em></div>", [p("foo"), p(em("bar"))], 1, 1)
    )

    it(
      "will not apply invalid marks to nodes",
      open("<ul style='font-weight: bold'><li>foo</li></ul>", [ul(li(p(strong("foo"))))], 3, 3)
    )

    it(
      "will apply pending marks from parents to all children",
      open(
        "<ul style='font-weight: bold'><li>foo</li><li>bar</li></ul>",
        [ul(li(p(strong("foo"))), li(p(strong("bar"))))],
        3,
        3
      )
    )

    it(
      "can parse nested mark with same type",
      open(
        "<p style='font-weight: bold'>foo<strong style='font-weight: bold;'>bar</strong>baz</p>",
        [p(strong("foobarbaz"))],
        1,
        1
      )
    )

    it("drops block-level whitespace", open("<div> </div>", [], 0, 0, { preserveWhitespace: true }))

    it(
      "keeps whitespace in inline elements",
      open("<b> </b>", [p(strong(" ")).childUnsafe(0)], 0, 0, { preserveWhitespace: true })
    )

    it("can parse nested mark with same type but different attrs", () => {
      const markSchema = DocSchema.makeUnsafe({
        nodes: nodeSpecs,
        marks: {
          ...markSpecs,
          s: {
            attrs: {
              "data-s": { default: "tag" }
            },
            excludes: "",
            parseDOM: [
              {
                tag: "s"
              },
              {
                style: "text-decoration",
                getAttrs() {
                  return {
                    "data-s": "style"
                  }
                }
              }
            ]
          }
        }
      })
      const currentMarkSchema = markSchema
      const dom = document.createElement("div")
      dom.innerHTML = "<p style='text-decoration: line-through;'>o<s style='text-decoration: line-through;'>o</s>o</p>"
      let result = DOMParser.fromSchema(markSchema).parseSliceUnsafe(dom)
      ist(
        result,
        new Slice(
          Fragment.from(
            currentMarkSchema.nodes.paragraph.createUnsafe(undefined, [
              currentMarkSchema.textUnsafe("o", [currentMarkSchema.marks.s.createUnsafe({ "data-s": "style" })]),
              currentMarkSchema.textUnsafe("o", [
                currentMarkSchema.marks.s.createUnsafe({ "data-s": "style" }),
                currentMarkSchema.marks.s.createUnsafe({ "data-s": "tag" })
              ]),
              currentMarkSchema.textUnsafe("o", [currentMarkSchema.marks.s.createUnsafe({ "data-s": "style" })])
            ])
          ),
          1,
          1
        ),
        eq
      )

      dom.innerHTML =
        "<p><span style='text-decoration: line-through;'><s style='text-decoration: line-through;'>o</s>o</span>o</p>"
      result = DOMParser.fromSchema(markSchema).parseSliceUnsafe(dom)
      ist(
        result,
        new Slice(
          Fragment.from(
            currentMarkSchema.nodes.paragraph.createUnsafe(undefined, [
              currentMarkSchema.textUnsafe("o", [
                currentMarkSchema.marks.s.createUnsafe({ "data-s": "style" }),
                currentMarkSchema.marks.s.createUnsafe({ "data-s": "tag" })
              ]),
              currentMarkSchema.textUnsafe("o", [currentMarkSchema.marks.s.createUnsafe({ "data-s": "style" })]),
              currentMarkSchema.textUnsafe("o")
            ])
          ),
          1,
          1
        ),
        eq
      )
    })

    it("can temporary shadow a mark with another configuration of the same type", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: nodeSpecs,
        marks: {
          color: {
            attrs: { color: {} },
            toDOM: (mark: Mark<any, any>): DOMOutputSpec => ["span", { style: `color: ${mark.attrs.color}` }],
            parseDOM: [{ style: "color", getAttrs: (value: string) => ({ color: value }) }]
          }
        }
      })
      const node = DOMParser.fromSchema(docSchema).parseUnsafe(
        domFrom('<p><span style="color: red">abc<span style="color: blue">def</span>ghi</span></p>')
      )
      ist(
        node,
        docSchema.nodeUnsafe("doc", undefined, [
          docSchema.nodeUnsafe("paragraph", undefined, [
            docSchema.textUnsafe("abc", [docSchema.markUnsafe("color", { color: "red" })]),
            docSchema.textUnsafe("def", [docSchema.markUnsafe("color", { color: "blue" })]),
            docSchema.textUnsafe("ghi", [docSchema.markUnsafe("color", { color: "red" })])
          ])
        ]),
        eq
      )
    })

    it("can find a position at the start of a paragraph", find("<p><var></var>hello</p>", doc(p("<a>hello"))))

    it("can find a position at the end of a paragraph", find("<p>hello<var></var></p>", doc(p("hello<a>"))))

    it("can find a position inside text", find("<p>hel<var></var>lo</p>", doc(p("hel<a>lo"))))

    it(
      "can find a position inside an ignored node",
      find("<p>hi</p><object><var></var>foo</object><p>ok</p>", doc(p("hi"), "<a>", p("ok")))
    )

    it(
      "can find a position between nodes",
      find("<ul><li>foo</li><var></var><li>bar</li></ul>", doc(ul(li(p("foo")), "<a>", li(p("bar")))))
    )

    it("can find a position at the start of the document", find("<var></var><p>hi</p>", doc("<a>", p("hi"))))

    it("can find a position at the end of the document", find("<p>hi</p><var></var>", doc(p("hi"), "<a>")))

    const quoteSchema = DocSchema.makeUnsafe({ nodes: nodeSpecs, marks: markSpecs, topNode: "blockquote" })

    it(
      "uses a custom top node when parsing",
      test(
        quoteSchema.nodeUnsafe(
          "blockquote",
          undefined,
          quoteSchema.nodeUnsafe("paragraph", undefined, quoteSchema.textUnsafe("hello"))
        ),
        "<p>hello</p>"
      )
    )

    it("recognizes context restrictions", () => {
      ist(
        contextParser("blockquote/").parseUnsafe(
          domFrom("<foo></foo><blockquote><foo></foo><p><foo></foo></p></blockquote>")
        ),
        doc(blockquote(hr(), p())),
        eq
      )
    })

    it("accepts group names in contexts", () => {
      ist(
        contextParser("block/").parseUnsafe(domFrom("<foo></foo><blockquote><foo></foo><p></p></blockquote>")),
        doc(blockquote(hr(), p())),
        eq
      )
    })

    it("understands nested context restrictions", () => {
      ist(
        contextParser("blockquote/ordered_list//").parseUnsafe(
          domFrom("<foo></foo><blockquote><foo></foo><ol><li><p>a</p><foo></foo></li></ol></blockquote>")
        ),
        doc(blockquote(ol(li(p("a"), hr())))),
        eq
      )
    })

    it("understands double slashes in context restrictions", () => {
      ist(
        contextParser("blockquote//list_item/").parseUnsafe(
          domFrom("<foo></foo><blockquote><foo></foo><ol><foo></foo><li><p>a</p><foo></foo></li></ol></blockquote>")
        ),
        doc(blockquote(ol(li(p("a"), hr())))),
        eq
      )
    })

    it("understands pipes in context restrictions", () => {
      ist(
        contextParser("list_item/|blockquote/").parseUnsafe(
          domFrom("<foo></foo><blockquote><p></p><foo></foo></blockquote><ol><li><p>a</p><foo></foo></li></ol>")
        ),
        doc(blockquote(p(), hr()), ol(li(p("a"), hr()))),
        eq
      )
    })

    it("uses the passed context", () => {
      const cxDoc = doc(blockquote("<a>", hr()))
      ist(
        contextParser("doc//blockquote/").parseUnsafe(domFrom("<blockquote><foo></foo></blockquote>"), {
          topNode: blockquote(),
          context: cxDoc.resolveUnsafe(cxDoc.tag.a)
        }),
        blockquote(blockquote(hr())),
        eq
      )
    })

    it("uses the passed context when parsing a slice", () => {
      const cxDoc = doc(blockquote("<a>", hr()))
      ist(
        contextParser("doc//blockquote/").parseSliceUnsafe(domFrom("<foo></foo>"), {
          context: cxDoc.resolveUnsafe(cxDoc.tag.a)
        }),
        new Slice(blockquote(hr()).content, 0, 0),
        eq
      )
    })

    it("can close parent nodes from a rule", () => {
      const closeParser = new DOMParser(schema, [{ tag: "br", closeParent: true }, ...DOMParser.schemaRules(schema)])
      ist(closeParser.parseUnsafe(domFrom("<p>one<br>two</p>")), doc(p("one"), p("two")), eq)
    })

    it("supports non-consuming node rules", () => {
      const parser = new DOMParser(schema, [
        { tag: "ol", consuming: false, node: "blockquote" },
        ...DOMParser.schemaRules(schema)
      ])
      ist(parser.parseUnsafe(domFrom("<ol><p>one</p></ol>")), doc(blockquote(ol(li(p("one"))))), eq)
    })

    it("supports non-consuming style rules", () => {
      const parser = new DOMParser(schema, [
        { style: "font-weight", consuming: false, mark: "em" },
        ...DOMParser.schemaRules(schema)
      ])
      ist(
        parser.parseUnsafe(domFrom("<p><span style='font-weight: 800'>one</span></p>")),
        doc(p(em(strong("one")))),
        eq
      )
    })

    it(
      "doesn't get confused by nested mark tags",
      recover("<div><strong><strong>A</strong></strong>B</div><span>C</span>", doc(p(strong("A"), "B"), p("C")))
    )

    it("ignores styles on skipped nodes", () => {
      const dom = document.createElement("div")
      dom.innerHTML = "<p>abc <span style='font-weight: strong'>def</span></p>"
      ist(
        parser.parseUnsafe(dom, {
          ruleFromNode: (node) => {
            return node instanceof HTMLElement && node.tagName == "SPAN" ? Option.some({ skip: node }) : Option.none()
          }
        }),
        doc(p("abc def")),
        eq
      )
    })

    it("preserves whitespace in <pre> elements", () => {
      const schema = DocSchema.makeUnsafe({
        nodes: {
          doc: { content: Content.oneOrMore("block") },
          text: { group: "inline" },
          p: { group: "block", content: Content.zeroOrMore("inline") }
        }
      })
      ist(
        DOMParser.fromSchema(schema).parseUnsafe(domFrom("<pre>  hello </pre>   ")),
        schema.nodeUnsafe("doc", undefined, [schema.nodeUnsafe("p", undefined, [schema.textUnsafe("  hello ")])]),
        eq
      )
    })

    it(
      "preserves whitespace in nodes styled with white-space",
      recover("  <div style='white-space: pre'>  okay  then </div>  <p> x</p>", doc(p("  okay  then "), p("x")))
    )

    it("inserts line break replacements", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: { ...nodeSpecs, hard_break: { ...nodeSpecs.hard_break, linebreakReplacement: true } }
      })
      ist(
        DOMParser.fromSchema(docSchema)
          .parseUnsafe(domFrom("<p><span style='white-space: pre'>one\ntwo\n\nthree</span></p>"))
          .toString(),
        'doc(paragraph("one", hard_break, "two", hard_break, hard_break, "three"))'
      )
      ist(
        DOMParser.fromSchema(docSchema).parseUnsafe(domFrom("<p><span>one\ntwo\n\nthree</span></p>")).toString(),
        'doc(paragraph("one two three"))'
      )
    })
  })

  describe("schemaRules", () => {
    it("defaults to schema order", () => {
      const schema = DocSchema.makeUnsafe({
        marks: { em: { parseDOM: [{ tag: "i" }, { tag: "em" }] } },
        nodes: {
          doc: { content: Content.zeroOrMore("inline") },
          text: { group: "inline" },
          foo: { group: "inline", inline: true, parseDOM: [{ tag: "foo" }] },
          bar: { group: "inline", inline: true, parseDOM: [{ tag: "bar" }] }
        }
      })
      ist(
        DOMParser.schemaRules(schema)
          .map((schemaRule) => schemaRule.tag)
          .join(" "),
        "i em foo bar"
      )
    })

    it("understands priority", () => {
      const schema = DocSchema.makeUnsafe({
        marks: {
          em: {
            parseDOM: [
              { tag: "i", priority: 40 },
              { tag: "em", priority: 70 }
            ]
          }
        },
        nodes: {
          doc: { content: Content.zeroOrMore("inline") },
          text: { group: "inline" },
          foo: { group: "inline", inline: true, parseDOM: [{ tag: "foo" }] },
          bar: { group: "inline", inline: true, parseDOM: [{ tag: "bar", priority: 60 }] }
        }
      })
      ist(
        DOMParser.schemaRules(schema)
          .map((schemaRule) => schemaRule.tag)
          .join(" "),
        "em bar foo i"
      )
    })

    it("includes nodes when namespace is correct", () => {
      const doc = xmlDocument.createElement("doc")
      const elementNS = xmlDocument.createElementNS("urn:ns", "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc, "urn:ns").childCount, 1)
    })

    it("excludes nodes when namespace is wrong", () => {
      const doc = xmlDocument.createElement("doc")
      const elementNS = xmlDocument.createElementNS("urn:nt", "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc, "urn:ns").childCount, 0)
    })

    it("excludes nodes when namespace is absent", () => {
      const doc = xmlDocument.createElement("doc")
      // in HTML documents, createElement gives namespace
      // 'http://www.w3.org/1999/xhtml' so use createElementNS
      const elementNS = xmlDocument.createElementNS(null, "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc, "urn:ns").childCount, 0)
    })

    it("excludes nodes when namespace is wrong and xhtml", () => {
      const doc = xmlDocument.createElement("doc")
      const elementNS = xmlDocument.createElementNS("urn:nt", "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc, "http://www.w3.org/1999/xhtml").childCount, 0)
    })

    it("excludes nodes when namespace is wrong and empty", () => {
      const doc = xmlDocument.createElement("doc")
      const elementNS = xmlDocument.createElementNS("urn:nt", "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc, "").childCount, 0)
    })

    it("includes nodes when namespace is correct and empty", () => {
      const doc = xmlDocument.createElement("doc")
      const elementNS = xmlDocument.createElementNS(null, "h")
      doc.appendChild(elementNS)
      ist(nsParse(doc).childCount, 1)
    })
  })

  describe("Effect API", () => {
    it.effect("parse succeeds with a document", () =>
      Effect.gen(function* () {
        const dom = document.createElement("div")
        dom.innerHTML = "<p>hello <em>world</em></p>"
        const result = yield* parser.parse(dom)
        assert.isTrue(result.eq(doc(p("hello ", em("world")))))
      })
    )

    it.effect("parseSlice succeeds with a slice", () =>
      Effect.gen(function* () {
        const dom = document.createElement("div")
        dom.innerHTML = "<li>foo</li><li></li>"
        const result = yield* parser.parseSlice(dom)
        assert.isTrue(result.eq(new Slice(Fragment.from([li(p("foo")), li()]), 2, 1)))
      })
    )

    it.effect("parse fails with a tagged error for rules creating nodes without required attrs", () =>
      Effect.gen(function* () {
        const docSchema = DocSchema.makeUnsafe({
          nodes: {
            doc: { content: Content.zeroOrMore("block") },
            text: {},
            widget: { group: "block", attrs: { id: {} }, parseDOM: [{ tag: "widget" }] }
          }
        })
        const dom = document.createElement("div")
        dom.innerHTML = "<widget></widget>"
        const err = yield* Effect.flip(DOMParser.fromSchema(docSchema).parse(dom))
        assert.strictEqual(err._tag, "AttributeError")
      })
    )

    it("matchTag and matchStyle return options", () => {
      const em = document.createElement("em")
      const rule = parser.matchTag(em)
      assert.isTrue(Option.isSome(rule))
      assert.strictEqual(getSome(rule).mark, "em")
      assert.isTrue(Option.isNone(parser.matchTag(document.createElement("u"))))
      assert.strictEqual(getSome(parser.matchStyle("font-weight", "bold")).mark, "strong")
      assert.isTrue(Option.isNone(parser.matchStyle("font-weight", "100")))
    })

    it("does not mutate rules when computing attributes", () => {
      const img = document.createElement("img")
      img.setAttribute("src", "x.png")
      const rule = getSome(parser.matchTag(img))
      assert.strictEqual(rule.attrs?.src, "x.png")
      assert.isTrue(parser.tags.every((tag) => tag.attrs === undefined || tag.tag !== "img[src]"))
    })

    it("caches the parser on the schema", () => {
      assert.strictEqual(DOMParser.fromSchema(schema), parser)
    })
  })
})

describe("DOMSerializer", () => {
  const { em: _em, ...marksWithoutEm } = serializer.marks
  const noEm = new DOMSerializer(serializer.nodes, marksWithoutEm)

  it("can omit a mark", () => {
    ist(
      instanceOf(HTMLElement, noEm.serializeNode(p("foo", em("bar"), strong("baz")), { document })).innerHTML,
      "foobar<strong>baz</strong>"
    )
  })

  it("doesn't split other marks for omitted marks", () => {
    ist(
      instanceOf(HTMLElement, noEm.serializeNode(p("foo", code("bar"), em(code("baz"), "quux"), "xyz"), { document }))
        .innerHTML,
      "foo<code>barbaz</code>quuxxyz"
    )
  })

  it("can render marks with complex structure", () => {
    const deepEm = new DOMSerializer(
      serializer.nodes,
      Object.assign({}, serializer.marks, {
        em() {
          return ["em", ["i", { "data-emphasis": true }, 0]] as const
        }
      })
    )
    const node = deepEm.serializeNode(p(strong("foo", code("bar"), em(code("baz"))), em("quux"), "xyz"), { document })
    ist(
      instanceOf(HTMLElement, node).innerHTML,
      '<strong>foo<code>bar</code></strong><em><i data-emphasis="true"><strong><code>baz</code></strong>quux</i></em>xyz'
    )
  })

  it("refuses to use values from attributes as DOM specs", () => {
    // The test schema validates `alt`, so creating such an image already
    // fails (prosemirror-model 1.25.12); use a schema that doesn't.
    const loose = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.parse("image*") },
        image: { attrs: { src: {}, alt: { default: null } } },
        text: {}
      }
    })
    const weird = new DOMSerializer(
      { image: (node: PMNode<any>) => ["span", ["img", { src: node.attrs.src }], node.attrs.alt] as const },
      {}
    )
    const evil = loose.nodes.image.createUnsafe({ src: "x.png", alt: ["script", { src: "http://evil.com/inject.js" }] })
    ist.throws(() => weird.serializeNode(evil, { document }), /Using an array from an attribute object as a DOM spec/)
  })

  it("refuses to create nodes with attributes their schema rejects", () => {
    ist.throws(
      () => img({ src: "x.png", alt: ["script", { src: "http://evil.com/inject.js" }] }),
      /Invalid value for attribute alt on node of type image/
    )
  })

  describe("Effect API", () => {
    it.effect("renderSpec renders specs with holes", () =>
      Effect.gen(function* () {
        const { contentDOM, dom } = yield* DOMSerializer.renderSpec(document, ["div", { class: "x" }, ["p", 0]])
        assert.strictEqual(instanceOf(HTMLElement, dom).outerHTML, '<div class="x"><p></p></div>')
        assert.strictEqual(contentDOM?.nodeName, "P")
      })
    )

    it.effect("renderSpec fails with a DOMSpecError for invalid specs", () =>
      Effect.gen(function* () {
        const err = yield* Effect.flip(DOMSerializer.renderSpec(document, ["div", 0, "x"]))
        assert.strictEqual(err._tag, "DOMSpecError")
        assert.match(err.message, /Content hole must be the only child/)
        const multi = yield* Effect.flip(DOMSerializer.renderSpec(document, ["div", ["a", 0], ["b", 0]]))
        assert.match(multi.message, /Multiple content holes/)
      })
    )

    it("renderSpecUnsafe throws for invalid arrays", () => {
      // SAFETY: deliberately ill-typed, to check the runtime error.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      ist.throws(() => DOMSerializer.renderSpecUnsafe(document, [1] as any), /Invalid array/)
    })

    it("renderSpecUnsafe accepts DOM nodes", () => {
      const el = document.createElement("span")
      ist(DOMSerializer.renderSpecUnsafe(document, el).dom, el)
    })

    it("serializeMark returns an option", () => {
      assert.isTrue(Option.isNone(noEm.serializeMark(schema.marks.em.createUnsafe(), true, { document })))
      const strongDOM = getSome(serializer.serializeMark(schema.marks.strong.createUnsafe(), true))
      assert.strictEqual(strongDOM.dom.nodeName, "STRONG")
      assert.strictEqual(strongDOM.contentDOM, strongDOM.dom)
    })

    it("caches the serializer on the schema", () => {
      assert.strictEqual(DOMSerializer.fromSchema(schema), serializer)
      assert.deepStrictEqual(Record.keys(DOMSerializer.marksFromSchema(schema)), ["link", "em", "strong", "code"])
      assert.isFunction(DOMSerializer.nodesFromSchema(schema).text)
    })
  })
})
