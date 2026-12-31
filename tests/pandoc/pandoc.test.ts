import { contentToText, text } from "@thomasfosterau/effect-document/io"
import { makePandocReader, makePandocWriter, Pandoc as PandocProfile } from "@thomasfosterau/effect-document/pandoc"
import { narrow } from "@thomasfosterau/effect-document/profile"
import * as Doc from "@thomasfosterau/effect-document/schema"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { gfmSchema, schema as commonmarkSchema } from "@thomasfosterau/effect-richtext/Markdown"
import { mathNodes, parseTexUnsafe } from "@thomasfosterau/effect-richtext/Maths"
import { type AnySchema, type Attrs, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import * as Pandoc from "@thomasfosterau/effect-richtext/Pandoc"
import { marks, nodes, schema as basicSchema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { tableNodes } from "@thomasfosterau/effect-richtext/Tables"
import fixture from "./pandoc.json" with { type: "json" }

const schema = DocSchema.makeUnsafe({ nodes: { ...gfmSchema.spec.nodes, ...mathNodes }, marks: gfmSchema.spec.marks })

const decode = <Sc extends AnySchema>(sc: Sc, document: Doc.Document, options?: Pandoc.PandocOptions<Sc>) =>
  Effect.mapError(Schema.decodeEffect(Pandoc.codec(sc, options))(document), ({ message }) => message)
const encode = <Sc extends AnySchema>(doc: Node<Sc>, options?: Pandoc.PandocOptions<Sc>) =>
  Effect.mapError(Schema.encodeEffect(Pandoc.codec(doc.type.schema, options))(doc), ({ message }) => message)

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))

const same = (actual: Node<any, any>, expected: Node<any, any>) => {
  assert.strictEqual(actual.toString(), expected.toString())
  assert.isTrue(actual.eq(expected))
}

// Through Pandoc's JSON and back, as `pandoc -f json -t json` would take it.
const throughJson = (document: Doc.Document) =>
  Effect.gen(function* () {
    const { document: narrowed, loss } = narrow(document, PandocProfile)
    assert.deepStrictEqual(loss.entries, [])
    const json = contentToText(yield* makePandocWriter().write(narrowed))
    return yield* makePandocReader().read(text(json))
  })

const { doc, footnote_definition, footnote_reference, heading, math_block, paragraph } = schema.nodes
const predicate = (value: string) => paragraph.createUnsafe({}, value === "" ? [] : [schema.textUnsafe(value)])

const tableIn = (document: Doc.Document) =>
  Option.getOrElse(Option.filter(Option.fromUndefinedOr(document.blocks[0]), Schema.is(Doc.Table)), () =>
    assert.fail("no table")
  )
const alignOf = ({ align }: { readonly align: Option.Option<string> }) => Option.getOrNull(align)
const reference = (label: string) => footnote_reference.createUnsafe({ label })

describe("decoding", () => {
  // `pandoc -f markdown -t json source.pandoc`
  it.effect("reads what Pandoc writes, and writes it back", () =>
    Effect.gen(function* () {
      const options: Pandoc.PandocOptions<typeof schema> = {
        fromPandoc: {
          Subscript: ({ content }, state) => state.inlines(content),
          DefinitionList: ({ items }, state) =>
            items.flatMap(({ definitions, term }) => [
              ...state.node(paragraph, {}, state.inlines(term, schema.marks.strong.createUnsafe({}))),
              ...definitions.flatMap(state.blocks)
            ]),
          RawInline: () => []
        }
      }
      const read = yield* makePandocReader().read(text(yield* toJson(fixture)))
      const decoded = yield* decode(schema, read, options)
      assert.deepStrictEqual(
        decoded.children.map((node) => node.toString()),
        [
          'heading("Heading ", em("one"))',
          'paragraph("A paragraph with ", em("emphasis"), ", ", strong("strong "), em(strong("both")), ", ", strikethrough("struck"), ", ", code("code  here"), ", a ", link("link"), ", “quoted” text", hard_break, "after a break, and ", math_inline, " maths", footnote_reference, ". H2O and [@smith2020].")',
          'blockquote(paragraph("A quote"), bullet_list(list_item(paragraph("tight")), list_item(paragraph("list"), ordered_list(list_item(paragraph("nested")), list_item(paragraph("items"))))))',
          'bullet_list(list_item(paragraph("loose")), list_item(paragraph("items")), task_item(paragraph("to do")), task_item(paragraph("done")))',
          'code_block("const a = 1")',
          "math_block",
          "paragraph(image)",
          'paragraph("The caption")',
          'table(table_row(table_header(paragraph("Left")), table_header(paragraph("Right")), table_header(paragraph("Centre"))), table_row(table_cell(paragraph("a")), table_cell(paragraph(em("b"))), table_cell(paragraph("c"))))',
          'paragraph(strong("Term"))',
          'paragraph("Definition")',
          'paragraph("In a div.")',
          'paragraph("Line", hard_break, "\u00a0\u00a0block")',
          'paragraph("raw")',
          "horizontal_rule",
          'footnote_definition(paragraph("A note with ", code("code"), "."), paragraph("Its second paragraph."))'
        ]
      )
      const [, text_, quote, tasks, code, , figure, , table] = decoded.children.map((node) => node.toJSON())
      assert.deepInclude(quote?.content?.[1]?.content?.[1]?.content?.[1]?.attrs, { order: 3, tight: true })
      assert.deepStrictEqual(tasks?.attrs, { tight: false })
      assert.deepStrictEqual(
        tasks?.content?.map(({ attrs }) => attrs?.checked),
        [undefined, undefined, false, true]
      )
      assert.deepStrictEqual(code?.attrs, { params: "js" })
      assert.deepStrictEqual(figure?.content?.[0]?.attrs, { src: "picture.png", alt: "A picture", title: null })
      assert.deepStrictEqual(
        table?.content?.[1]?.content?.map(({ attrs }) => attrs?.align),
        ["left", "right", "center"]
      )
      assert.deepStrictEqual(
        text_?.content?.flatMap(({ marks: ms = [] }) => ms).filter(({ type }) => type === "link"),
        [{ type: "link", attrs: { href: "https://example.com", title: "Title" } }]
      )
      same(yield* decode(schema, yield* throughJson(yield* encode(decoded)), options), decoded)
    })
  )

  it.effect("ends a paragraph at display maths in it", () =>
    Effect.gen(function* () {
      const maths = Doc.math("x", "display")
      const read = yield* decode(
        schema,
        Doc.document([Doc.para([Doc.str("a"), Doc.space(), maths, Doc.softBreak(), maths, Doc.str("b")])])
      )
      assert.strictEqual(read.toString(), 'doc(paragraph("a "), math_block, math_block, paragraph("b"))')
    })
  )

  it.effect("keeps a caption that says more than the image's description", () =>
    Effect.gen(function* () {
      const figure = Doc.figure([Doc.plain([Doc.image("x.png", [Doc.str("a")])])], [Doc.plainText("b")])
      assert.strictEqual(
        (yield* decode(schema, Doc.document([figure]))).toString(),
        'doc(paragraph(image), paragraph("b"))'
      )
    })
  )

  it.effect("reads tasks as text without a type for them", () =>
    Effect.gen(function* () {
      const list = Doc.bulletList([[Doc.plain([Doc.str("☒"), Doc.space(), Doc.str("a")])]])
      assert.strictEqual(
        (yield* decode(commonmarkSchema, Doc.document([list]))).toString(),
        'doc(bullet_list(list_item(paragraph("☒ a"))))'
      )
    })
  )

  it.effect.each<readonly [string, Doc.Block, RegExp]>([
    [
      "a node without a handler",
      Doc.para([Doc.underline([])]),
      /no handler for Underline.*\n.*\["blocks"\]\[0\]\["content"\]\[0\]/
    ],
    [
      "a block without a handler",
      Doc.blockQuote([Doc.rawBlock("tex", "x")]),
      /no handler for RawBlock.*\n.*\[0\]\["content"\]\[0\]/
    ],
    ["a mark the schema has no type for", Doc.para([Doc.strikeout([])]), /plays the role strikethrough/],
    ["maths the schema has no type for", Doc.para([Doc.math("x")]), /no node type named math_inline/]
  ])("fails with the path of %s", ([, block, message]) =>
    Effect.gen(function* () {
      assert.match(yield* Effect.flip(decode(basicSchema, Doc.document([block]))), message)
    })
  )

  it.effect("applies the URL policy", () =>
    Effect.gen(function* () {
      const document = Doc.document([Doc.para([Doc.link([Doc.str("a")], "javascript:x")])])
      assert.strictEqual((yield* decode(schema, document)).toString(), 'doc(paragraph("a"))')
      assert.match(yield* Effect.flip(decode(schema, document, { onDisallowed: "fail" })), /Disallowed link URL/)
    })
  )
})

describe("tables", () => {
  const tables = DocSchema.makeUnsafe({
    nodes: {
      ...nodes,
      ...tableNodes({
        tableGroup: "block",
        cellContent: "block+",
        cellAttributes: { align: { default: null } }
      })
    },
    marks
  })
  const { table, table_cell, table_header, table_row } = tables.nodes
  const text_ = (value: string) => tables.nodes.paragraph.createUnsafe({}, tables.textUnsafe(value))
  const cell = (attrs: Attrs, ...content: ReadonlyArray<Node<typeof tables, "paragraph">>) =>
    table_cell.createUnsafe(attrs, content)
  const header = (attrs: Attrs, value: string) => table_header.createUnsafe(attrs, [text_(value)])
  const tableOf = (...rows: ReadonlyArray<ReadonlyArray<Node<typeof tables, "table_cell" | "table_header">>>) =>
    tables.nodes.doc.createUnsafe(
      {},
      table.createUnsafe(
        {},
        rows.map((cells) => table_row.createUnsafe({}, cells))
      )
    )

  it.effect.each([
    [
      "merged cells and header columns",
      1,
      tableOf(
        [header({ colspan: 2 }, "a"), header({}, "b")],
        [header({ rowspan: 2 }, "c"), cell({ align: "right" }, text_("d")), cell({}, text_("e"), text_("f"))],
        [cell({ colspan: 2 }, text_("g"))]
      )
    ],
    [
      "a header cell that reaches out of the head",
      0,
      tableOf([header({ rowspan: 2 }, "a"), header({}, "b")], [cell({}, text_("c"))])
    ],
    ["only header cells", 2, tableOf([header({}, "a")], [header({}, "b")])]
  ] as const)("round-trips %s", ([, headRows, start]) =>
    Effect.gen(function* () {
      const encoded = yield* encode(start)
      assert.strictEqual(tableIn(encoded).head.length, headRows)
      same(yield* decode(tables, yield* throughJson(encoded)), start)
    })
  )

  it.effect("aligns a column whose cells agree, and the cells of one whose don't", () =>
    Effect.gen(function* () {
      const [left, right] = [{ align: "left" }, { align: "right" }]
      const start = tableOf(
        [cell({ rowspan: 2 }, text_("a")), cell(left, text_("b")), cell(left, text_("c"))],
        [cell(left, text_("d")), cell(right, text_("e"))]
      )
      const encoded = yield* encode(start)
      const written = tableIn(encoded)
      assert.deepStrictEqual(written.colSpecs.map(alignOf), [null, "left", null])
      assert.deepStrictEqual(
        written.body.map(({ cells }) => cells.map(alignOf)),
        [
          [null, null, "left"],
          [null, "right"]
        ]
      )
      same(yield* decode(tables, encoded), start)
    })
  )

  it.effect("ends a cell at the end of the head or body it is in", () =>
    Effect.gen(function* () {
      const written = new Doc.Table({
        colSpecs: [],
        head: [],
        body: [
          Doc.TableRow.make({ cells: [new Doc.TableCell({ rowSpan: Option.some(9), content: [Doc.plainText("a")] })] })
        ],
        foot: []
      })
      same(yield* decode(tables, Doc.document([written])), tableOf([cell({}, text_("a"))]))
    })
  )
})

describe("encoding", () => {
  it.effect("puts footnotes where they are referred to", () =>
    Effect.gen(function* () {
      const definition = (label: string, value: string) => footnote_definition.createUnsafe({ label }, predicate(value))
      const start = doc.createUnsafe({}, [
        paragraph.createUnsafe({}, [reference("x"), reference("missing")]),
        definition("x", "a"),
        definition("x", "b"),
        definition("unused", "c")
      ])
      assert.deepStrictEqual(
        yield* encode(start),
        Doc.document([Doc.para([Doc.note([Doc.para([Doc.str("a")])]), Doc.str("[^missing]")])])
      )
      const circular = doc.createUnsafe({}, [
        paragraph.createUnsafe({}, reference("x")),
        footnote_definition.createUnsafe({ label: "x" }, paragraph.createUnsafe({}, reference("x")))
      ])
      assert.match(yield* Effect.flip(encode(circular)), /can't refer to another/)
    })
  )

  it.effect("writes ids, and the rest of a code block's info string, as attributes", () =>
    Effect.gen(function* () {
      const withIds = DocSchema.makeUnsafe({
        nodes: {
          ...gfmSchema.spec.nodes,
          heading: { ...gfmSchema.spec.nodes.heading, attrs: { level: { default: 1 }, id: { default: null } } }
        },
        marks: gfmSchema.spec.marks
      })
      const start = withIds.nodes.doc.createUnsafe({}, [
        withIds.nodes.heading.createUnsafe({ level: 2, id: "a-b" }, withIds.textUnsafe("x")),
        withIds.nodes.code_block.createUnsafe({ params: "js {1,2}" }, withIds.textUnsafe("y"))
      ])
      const json = yield* Schema.encodeEffect(Schema.fromJsonString(Doc.Document))(yield* encode(start))
      assert.include(json, '"attr":{"id":"a-b"}')
      assert.include(json, '"language":"js"')
      assert.include(json, '"data":{"meta":"{1,2}"}')
      same(yield* decode(withIds, yield* throughJson(yield* encode(start))), start)
    })
  )

  it.effect("puts inline content that a handler writes for a block in a paragraph", () =>
    Effect.gen(function* () {
      const start = doc.createUnsafe({}, [
        heading.createUnsafe({}, schema.textUnsafe("a")),
        math_block.createUnsafe({ math: parseTexUnsafe("x") })
      ])
      const written = yield* encode(start, { toPandoc: { nodes: { heading: () => [Doc.str("b"), Doc.str("c")] } } })
      assert.deepStrictEqual(
        written,
        Doc.document([Doc.para([Doc.str("b"), Doc.str("c")]), Doc.para([Doc.math("x", "display")])])
      )
      const error = yield* Effect.flip(
        encode(doc.createUnsafe({}, paragraph.createUnsafe({}, schema.nodes.hard_break.createUnsafe())), {
          toPandoc: { nodes: { hard_break: () => Doc.horizontalRule() } }
        })
      )
      assert.match(error, /block can't go among inline content/)
    })
  )

  it.effect("fails on a mark without a handler", () =>
    Effect.gen(function* () {
      const marked = DocSchema.makeUnsafe({ nodes, marks: { ...marks, highlight: {} } })
      const start = marked.nodes.doc.createUnsafe(
        {},
        marked.nodes.paragraph.createUnsafe({}, marked.textUnsafe("a", [marked.marks.highlight.createUnsafe({})]))
      )
      assert.match(
        yield* Effect.flip(encode(start)),
        /no handler for highlight marks\n.*\["content"\]\[0\]\["content"\]\[0\]/
      )
      const written = yield* encode(start, { toPandoc: { marks: { highlight: (_, content) => Doc.span(content) } } })
      assert.deepStrictEqual(written, Doc.document([Doc.para([Doc.span([Doc.str("a")])])]))
    })
  )
})
