import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import { Content, DocJSONSchema, DocSchema, NodeJSONSchemaOf } from "@thomasfosterau/effect-richtext/Model"
import {
  a,
  blockquote,
  br,
  code,
  code_block,
  doc,
  em,
  h1,
  schema,
  hr,
  img,
  li,
  ol,
  p,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"

const DocJSON = DocJSONSchema(schema)
const is = Schema.is(DocJSON)
const decodeDoc = Schema.decodeUnknownSync(DocJSON)
const text = (value: string, ...marks: ReadonlyArray<object>) =>
  marks.length ? { type: "text", text: value, marks } : { type: "text", text: value }
const para = (...content: ReadonlyArray<object>) => ({ type: "paragraph", content })
const docOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content })

describe("DocJSONSchema", () => {
  it("accepts the JSON of valid documents", () => {
    const docs = [
      doc(p("hello ", em("world"))),
      doc(h1("T"), p(strong("a ", em("b")), code("c")), hr(), blockquote(p("q"), p("r"))),
      doc(p(a({ href: "x" }, "link"), br(), img({ src: "i.png", alt: "x" }))),
      doc(code_block("let x"), ul(li(p("a")), li(p("b"), ol({ order: 3 }, li(p("c"))))))
    ]
    docs.forEach((taggedNode) => assert.ok(is(taggedNode.toJSON()), taggedNode.toString()))
  })

  it("checks content against content expressions", () => {
    assert.ok(!is(docOf()), "a doc needs a block")
    assert.ok(!is({ type: "doc" }), "a doc needs content")
    assert.ok(!is(docOf(para(para()))), "a paragraph holds inline content")
    assert.ok(!is(docOf(text("x"))), "a doc holds blocks")
    assert.ok(!is(docOf({ type: "nope" })), "unknown node types")
    assert.ok(!is({ type: "paragraph" }), "only the top node")
    assert.ok(!is(docOf({ type: "horizontal_rule", content: [text("x")] })), "leaves have no content")
    assert.ok(is(docOf({ type: "blockquote", content: [para()] })))
    assert.ok(!is(docOf({ type: "blockquote", content: [] })), "a blockquote needs a block")
  })

  it("says where content fails its expression", () => {
    const item = { type: "list_item", content: [{ type: "blockquote", content: [para()] }] }
    const cases: ReadonlyArray<readonly [object, RegExp]> = [
      [{ type: "doc" }, /doc: content ends too early after 0 children; expected .*paragraph/],
      [docOf(para(), { type: "blockquote", content: [] }), /blockquote: content ends too early/],
      [
        docOf({ type: "bullet_list", content: [item] }),
        /list_item can't hold blockquote here; expected paragraph\n\s+at \["content"\]\[0\]\["content"\]\[0\]\["content"\]\[0\]/
      ],
      [docOf(para(text("a", { type: "strong" }, { type: "em" }))), /marks must be .*\[strong, em\]/]
    ]
    cases.forEach(([input, message]) => assert.throws(() => decodeDoc(input), message))
  })

  it("checks a node with a very long content", () => {
    const blocks = Array.makeBy(100_000, () => para(text("a")))
    assert.ok(is({ type: "doc", content: blocks }))
    assert.ok(!is({ type: "doc", content: [...blocks, text("x")] }))
  })

  it("checks text nodes", () => {
    assert.ok(!is(docOf(para({ type: "text", text: "" }))), "empty text")
    assert.ok(!is(docOf(para({ type: "text" }))), "missing text")
  })

  it("checks marks against the parent and the mark set", () => {
    assert.ok(is(docOf(para(text("x", { type: "em" }, { type: "strong" })))))
    assert.ok(!is(docOf(para(text("x", { type: "strong" }, { type: "em" })))), "out of schema order")
    assert.ok(!is(docOf(para(text("x", { type: "em" }, { type: "em" })))), "repeated")
    assert.ok(!is(docOf(para(text("x", { type: "bogus" })))), "unknown mark")
    assert.ok(!is(docOf({ type: "code_block", content: [text("x", { type: "em" })] })), "code_block allows no marks")
    assert.ok(!is(docOf({ ...para(text("x")), marks: [{ type: "em" }] })), "doc allows no marks on its children")
  })

  it("checks marks that exclude each other", () => {
    const exclusive = DocSchema.makeUnsafe({
      nodes: { doc: { content: Content.zeroOrMore("text") }, text: {} },
      marks: { a: { excludes: "b" }, b: {} }
    })
    const isExclusive = Schema.is(DocJSONSchema(exclusive))
    assert.ok(isExclusive(docOf(text("x", { type: "a" }))))
    assert.ok(!isExclusive(docOf(text("x", { type: "a" }, { type: "b" }))))
  })

  it("checks and decodes attributes with their schemas", () => {
    assert.ok(is(docOf({ type: "heading", attrs: { level: 2 } })))
    assert.ok(is(docOf({ type: "heading" })), "defaults may be left out")
    assert.ok(!is(docOf({ type: "heading", attrs: { level: 2.5 } })), "level is an integer")
    assert.ok(!is(docOf(para({ type: "image", attrs: {} }))), "src is required")
    assert.ok(!is(docOf(para({ type: "image" }))), "attrs are required when an attribute is")
    assert.ok(is(docOf(para({ type: "image", attrs: { src: "x", alt: null } }))))
    assert.ok(!is(docOf(para({ type: "image", attrs: { src: 1 } }))), "src is a string")

    const dated = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.zeroOrMore("note") },
        note: { attrs: { at: Schema.DateTimeUtcFromString, tag: { validate: "string|null", default: null } } },
        text: {}
      }
    })
    const decoded = Schema.decodeUnknownSync(DocJSONSchema(dated))(
      docOf({ type: "note", attrs: { at: "2026-01-02T00:00:00Z" } })
    )
    const note = decoded.content?.[0]
    assert.strictEqual(note?.type, "note")
    assert.strictEqual(note?.attrs.at.epochMilliseconds, 1_767_312_000_000)
    assert.ok(!Schema.is(DocJSONSchema(dated))(docOf({ type: "note", attrs: { at: "2026-01-02", tag: 3 } })))
  })

  it("drops unknown keys, or rejects them on request", () => {
    const input = docOf({ ...para(text("x")), extra: 1 })
    const decoded = Schema.decodeUnknownSync(DocJSON)(input)
    assert.deepStrictEqual<unknown>(decoded, docOf(para(text("x"))))
    assert.throws(() => Schema.decodeUnknownSync(DocJSON)(input, { onExcessProperty: "error" }))
  })

  it.effect("fails in the error channel", () =>
    Effect.gen(function* () {
      const result = yield* Effect.result(Schema.decodeUnknownEffect(DocJSON)(docOf()))
      assert.strictEqual(result._tag, "Failure")
    })
  )

  it("builds once per document schema", () => {
    assert.strictEqual(DocJSONSchema(schema), DocJSON)
    assert.strictEqual(NodeJSONSchemaOf(schema, "paragraph"), NodeJSONSchemaOf(schema, "paragraph"))
  })

  it("has schemas for single node types", () => {
    const isParagraph = Schema.is(NodeJSONSchemaOf(schema, "paragraph"))
    assert.ok(isParagraph(para(text("x", { type: "em" }))))
    assert.ok(!isParagraph(docOf(para())))
  })

  it("converts to a JSON Schema with a definition per node and mark type", () => {
    const document = Schema.toJsonSchemaDocument(DocJSON, { onExcessProperty: "error" })
    assert.deepStrictEqual(Array.sort(Record.keys(document.definitions), Order.String), [
      "MarkJSON.code",
      "MarkJSON.em",
      "MarkJSON.link",
      "MarkJSON.strong",
      "NodeJSON.blockquote",
      "NodeJSON.bullet_list",
      "NodeJSON.code_block",
      "NodeJSON.doc",
      "NodeJSON.hard_break",
      "NodeJSON.heading",
      "NodeJSON.horizontal_rule",
      "NodeJSON.image",
      "NodeJSON.list_item",
      "NodeJSON.ordered_list",
      "NodeJSON.paragraph",
      "NodeJSON.text",
      "NodeJSON.text.unmarked"
    ])
    assert.deepStrictEqual(document.schema, { $ref: "#/$defs/NodeJSON.doc" })
    assert.strictEqual(document.definitions["NodeJSON.paragraph"]?.additionalProperties, false)
  })
})
