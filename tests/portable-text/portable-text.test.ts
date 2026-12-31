import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
import { type AnySchema, Content, DocSchema, type Node, Role } from "@thomasfosterau/effect-richtext/Model"
import * as PortableText from "@thomasfosterau/effect-richtext/PortableText"

const id = { default: null }

// A schema of the kind an editor over Sanity has.
const studio = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    paragraph: {
      content: Content.zeroOrMore("inline"),
      group: "block",
      attrs: { id, kind: { default: null } },
      roles: [Role.play(Role.paragraph)]
    },
    quote: { content: Content.oneOrMore("block"), group: "block", roles: [Role.play(Role.blockquote)] },
    bullets: { content: Content.oneOrMore("item"), group: "block", roles: [Role.play(Role.bulletList)] },
    steps: { content: Content.oneOrMore("item"), group: "block" },
    item: { content: Content.seq("paragraph", Content.zeroOrMore("block")), roles: [Role.play(Role.listItem)] },
    picture: { group: "block", attrs: { id, asset: {}, alt: { default: null } } },
    aside: { content: Content.oneOrMore("block"), group: "block", attrs: { id, title: { default: "" } } },
    unknown: { group: "block", attrs: { value: {} } },
    text: { group: "inline" },
    stock: { group: "inline", inline: true, attrs: { symbol: {} } },
    unknown_inline: { group: "inline", inline: true, attrs: { value: {} } }
  },
  marks: {
    strong: { roles: [Role.play(Role.strong)] },
    underline: {},
    comment: { attrs: { thread: {} }, excludes: "" }
  }
})

const options: PortableText.PortableTextOptions<typeof studio> = {
  styles: { lead: { node: "paragraph", attrs: { kind: "lead" } } },
  lists: { step: { list: { node: "steps" }, item: { node: "item" } } },
  decorators: { underline: "underline" },
  annotations: { comment: { mark: "comment" } },
  customBlocks: {
    image: {
      node: "picture",
      toAttrs: ({ alt, asset }) => ({ asset, alt: alt ?? null }),
      fromAttrs: ({ alt, asset }) => (alt === null ? { asset } : { asset, alt })
    },
    stockTicker: { node: "stock" },
    aside: {
      node: "aside",
      decode: ({ title }, state) => state.node({ title }, state.blocks("body")),
      encode: (node, state) => ({ title: node.attrs.title, body: state.blocks(node) })
    }
  }
}

const span = (text: string, ...marks: ReadonlyArray<string>) => ({ _type: "span", text, marks }) as const
const block = (
  fields: Partial<PortableText.PortableTextTextBlock>,
  ...children: PortableText.PortableTextTextBlock["children"]
): PortableText.PortableTextTextBlock => ({ _type: "block", style: "normal", markDefs: [], ...fields, children })
const item = (listItem: string, level: number, text: string) => block({ listItem, level }, span(text))

type Input = ReadonlyArray<object> | { readonly blocks: string }

const decodeWith =
  <Sc extends AnySchema>(schema: Sc, given?: PortableText.PortableTextOptions<Sc>) =>
  (blocks: Input) =>
    Effect.mapError(Schema.decodeUnknownEffect(PortableText.codec(schema, given))(blocks), ({ message }) => message)
const decode = decodeWith(gfmSchema)

const encode = <Sc extends AnySchema>(doc: Node<Sc>, given?: PortableText.PortableTextOptions<Sc>) =>
  Effect.mapError(Schema.encodeEffect(PortableText.codec(doc.type.schema, given))(doc), ({ message }) => message)

// Keys other than blocks' own depend on the encoder.
const keyless = (value: any): any => {
  if (Array.isArray(value)) return value.map(keyless)
  const fields: any = value
  return Predicate.isObject(value) ? Record.map(Record.remove(fields, "_key"), keyless) : value
}

const keysOf = (objects: PortableText.PortableTextBlock["children"]): ReadonlyArray<unknown> =>
  Array.isArray(objects) ? objects.map(({ _key }: PortableText.PortableTextObject) => _key) : []

describe("PortableText.codec", () => {
  it.effect("keeps styles, decorators, links and objects, by role", () =>
    Effect.gen(function* () {
      const blocks: ReadonlyArray<PortableText.PortableTextBlock> = [
        block({ style: "h1" }, span("Title")),
        block(
          {},
          span("a "),
          span("b", "strong"),
          span("c", "em", "strong"),
          span("d", "code"),
          span("e", "strike-through")
        ),
        block(
          { markDefs: [{ _type: "link", _key: "m0", href: "https://x.org", title: "t" }] },
          span("see "),
          span("this", "m0"),
          span(" one\nand "),
          { _type: "image", src: "i.png", alt: "i" }
        ),
        block({ style: "blockquote" }, span("q")),
        block({ style: "blockquote" }, span("r")),
        { _type: "code", language: "ts", code: "x\ny" },
        { _type: "horizontal-rule" },
        { _type: "image", src: "j.png", title: "j" },
        block({ style: "h6" }, span(""))
      ]
      const doc = yield* decode(blocks)
      assert.strictEqual(
        doc.toString(),
        'doc(heading("Title"), paragraph("a ", strong("b"), em(strong("c")), code("d"), strikethrough("e")), ' +
          'paragraph("see ", link("this"), " one", hard_break, "and ", image), ' +
          'blockquote(paragraph("q"), paragraph("r")), code_block("x\\ny"), horizontal_rule, paragraph(image), heading)'
      )
      assert.deepStrictEqual(keyless(yield* encode(doc)), keyless(blocks))
    })
  )

  it.effect("nests lists by level, and flattens them again", () =>
    Effect.gen(function* () {
      const blocks = [
        item("bullet", 1, "a"),
        item("number", 2, "b"),
        item("number", 2, "c"),
        item("bullet", 3, "d"),
        item("bullet", 1, "e"),
        item("number", 1, "f"),
        block({ listItem: "task", level: 1, checked: true }, span("g")),
        block({ listItem: "task", level: 1, checked: false }, span("h")),
        block({ listItem: "bullet", level: 1, style: "blockquote" }, span("i"))
      ]
      const doc = yield* decode(blocks)
      assert.strictEqual(
        doc.toString(),
        'doc(bullet_list(list_item(paragraph("a"), ordered_list(list_item(paragraph("b")), list_item(paragraph("c"), ' +
          'bullet_list(list_item(paragraph("d")))))), list_item(paragraph("e"))), ordered_list(list_item(paragraph("f"))), ' +
          'bullet_list(task_item(paragraph("g")), task_item(paragraph("h"))), ' +
          'blockquote(bullet_list(list_item(paragraph("i")))))'
      )
      assert.deepStrictEqual(keyless(yield* encode(doc)), keyless(blocks))
    })
  )

  it.effect("closes up levels that are skipped", () =>
    Effect.gen(function* () {
      const levels = [2, 1, 3, 2, 3]
      const doc = yield* decode(levels.map((level) => item("bullet", level, String(level))))
      const written = yield* encode(doc)
      assert.deepStrictEqual(
        written.map(({ level }) => level),
        [1, 1, 2, 2, 3]
      )
    })
  )

  it.effect("converts a schema's own styles, lists, marks and blocks", () =>
    Effect.gen(function* () {
      const blocks: ReadonlyArray<PortableText.PortableTextBlock> = [
        block({ _key: "p1", style: "lead" }, span("lead")),
        block({ _key: "p2", listItem: "step", level: 1 }, span("step", "underline")),
        block(
          { _key: "p3", markDefs: [{ _type: "comment", _key: "p3-m0", thread: "t" }] },
          span("a", "p3-m0"),
          { _type: "stockTicker", symbol: "X" },
          { _type: "map", lat: 1 }
        ),
        { _type: "image", _key: "i1", asset: { _type: "reference", _ref: "image-1" } },
        { _type: "aside", _key: "s1", title: "T", body: [block({ _key: "p4" }, span("in"))] },
        { _type: "video", _key: "v1", url: "v" }
      ]
      const given = { ...options, fallback: { block: "unknown", inline: "unknown_inline" } } as const
      const doc = yield* decodeWith(studio, given)(blocks)
      assert.strictEqual(
        doc.toString(),
        'doc(paragraph("lead"), steps(item(paragraph(underline("step")))), paragraph(comment("a"), stock, unknown_inline), ' +
          'picture, aside(paragraph("in")), unknown)'
      )
      const written = yield* encode(doc, given)
      assert.deepStrictEqual(keyless(written), keyless(blocks))
      assert.deepStrictEqual(
        written.map(({ _key }) => _key),
        ["p1", "p2", "p3", "i1", "s1", "v1"]
      )
    })
  )

  it.effect("gives keys that are unique, and the same each time", () =>
    Effect.gen(function* () {
      const { doc, paragraph } = studio.nodes
      const bold = studio.marks.comment.createUnsafe({ thread: "t" })
      const predicate = (key?: string) => paragraph.createUnsafe({ id: key ?? null }, studio.textUnsafe("a", [bold]))
      const written = yield* encode(
        doc.createUnsafe({}, [predicate("b1"), predicate(), predicate("x"), predicate("x")]),
        options
      )
      assert.deepStrictEqual(
        written.map(({ _key, children, markDefs }) => [_key, keysOf(children), keysOf(markDefs)]),
        [
          ["b1", ["b1-s0"], ["b1-m0"]],
          ["b1_", ["s0"], ["m0"]],
          ["x", ["x-s0"], ["x-m0"]],
          ["b3", ["x-s0"], ["x-m0"]]
        ]
      )
    })
  )

  it.effect.each<readonly [string, Input, RegExp]>([
    ["no blocks", { blocks: "" }, /an array of Portable Text blocks/],
    ["a block without a type", [{}], /with a _type\n.*\[0\]/],
    ["a malformed block", [{ _type: "block" }], /Invalid block/],
    ["an unknown style", [block({ style: "x" }, span(""))], /style x\n.*\[0\]/],
    ["an unknown list", [item("bullet", 1, ""), item("x", 1, "")], /list x\n.*\[1\]/],
    [
      "an unknown mark",
      [block({}, span(""), span("a", "x"))],
      /x is neither.*\n.*\[0\]\["children"\]\[1\]\["marks"\]\[0\]/
    ],
    ["an unknown annotation", [block({ markDefs: [{ _type: "x", _key: "a" }] })], /type x\n.*\["markDefs"\]\[0\]/],
    ["an annotation without a key", [block({ markDefs: [{ _type: "comment" }] })], /and a _key/],
    ["an unknown object", [block({}), { _type: "x" }], /objects of type x\n.*\[1\]/],
    ["an unknown inline object", [block({}, { _type: "x" })], /type x\n.*\[0\]\["children"\]\[0\]/],
    ["a malformed span", [block({}, { _type: "span" })], /Expected a span/],
    ["an unknown field", [{ _type: "stockTicker", symbol: "X", y: 1 }], /stock has no attribute named y/],
    ["a block within a custom block", [{ _type: "aside", title: "", body: [{ _type: "x" }] }], /\[0\]\["body"\]\[0\]/],
    ["a field without blocks", [{ _type: "aside", title: "", body: 1 }], /array of blocks\n.*\["body"\]/],
    ["content that doesn't fit", [block({}, { _type: "image", asset: 1 })], /fit in a paragraph/]
  ])("fails with the path of %s", ([, blocks, message]) =>
    Effect.gen(function* () {
      assert.match(yield* Effect.flip(decodeWith(studio, options)(blocks)), message)
    })
  )

  it.effect("fails on objects that lack what their role needs", () =>
    Effect.gen(function* () {
      assert.match(yield* Effect.flip(decode([{ _type: "image", asset: {} }])), /src/)
      assert.match(yield* Effect.flip(decode([{ _type: "code" }])), /its code as a string/)
      assert.match(
        yield* Effect.flip(decode([block({ markDefs: [{ _type: "link", _key: "a" }] }, span("a", "a"))])),
        /href.*\n.*\["markDefs"\]\[0\]/
      )
    })
  )

  it.effect("fails to encode what has no equivalent", () =>
    Effect.gen(function* () {
      const { blockquote, bullet_list, doc, footnote_reference, heading, horizontal_rule, list_item, paragraph } =
        gfmSchema.nodes
      const createUnsafeResult = paragraph.createUnsafe({}, gfmSchema.textUnsafe("a"))
      const fails = (node: any, message: RegExp) =>
        Effect.map(Effect.flip(encode(doc.createUnsafe({}, node))), (failure) => assert.match(failure, message))
      yield* fails(
        blockquote.createUnsafe({}, heading.createUnsafe()),
        /can't hold a h1.*\n.*\["content"\]\[0\]\["content"\]\[0\]/
      )
      yield* fails(blockquote.createUnsafe({}, horizontal_rule.createUnsafe()), /can't hold a horizontal_rule/)
      yield* fails(
        bullet_list.createUnsafe({}, list_item.createUnsafe({}, [createUnsafeResult, createUnsafeResult])),
        /only one block of text/
      )
      yield* fails(paragraph.createUnsafe({}, footnote_reference.createUnsafe({ label: "a" })), /no inline object/)
    })
  )

  it.effect("applies the URL policy", () =>
    Effect.gen(function* () {
      const link = { _type: "link", _key: "a", href: "javascript:x" }
      const doc = yield* decode([block({ markDefs: [link] }, span("a", "a"))])
      assert.strictEqual(doc.toString(), 'doc(paragraph("a"))')
    })
  )
})
