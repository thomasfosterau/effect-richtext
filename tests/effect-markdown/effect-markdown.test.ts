import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Markdown from "effect/ui/html/Markdown"
import * as EffectMarkdown from "@thomasfosterau/effect-richtext/EffectMarkdown"
import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
import { type AnySchema, Content, DocSchema, type Node, Role } from "@thomasfosterau/effect-richtext/Model"

const callout = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    paragraph: { content: Content.zeroOrMore("inline"), group: "block", roles: [Role.play(Role.paragraph)] },
    callout: {
      content: Content.oneOrMore("block"),
      group: "block",
      attrs: { tone: { default: "info", schema: Schema.String }, open: { default: false, schema: Schema.Boolean } }
    },
    caption: { content: Content.zeroOrMore("inline"), group: "block" },
    text: { group: "inline" },
    badge: { group: "inline", inline: true, attrs: { count: { default: null } } }
  },
  marks: { kbd: { attrs: { keys: { default: null } } } }
})

const islands: EffectMarkdown.EffectMarkdownOptions<typeof callout> = {
  islands: {
    Callout: {
      node: "callout",
      toAttrs: ({ open, tone }) => ({ tone: tone ?? "info", open: open === "true" }),
      fromAttrs: ({ open, tone }) => ({ tone, open: String(open) })
    },
    Caption: { node: "caption" },
    Badge: { node: "badge" },
    Kbd: { mark: "kbd" }
  }
}

const text = (value: string) => ({ _tag: "Text", value }) as const
const paragraph = (...content: ReadonlyArray<EffectMarkdown.InlineEncoded>) => ({ _tag: "Paragraph", content }) as const
const cells = (...values: ReadonlyArray<string>) =>
  ({
    _tag: "TableRow",
    cells: values.map((value) => ({ _tag: "TableCell", content: [text(value)] }) as const)
  }) as const

const everything: EffectMarkdown.DocumentEncoded = {
  blocks: [
    { _tag: "Heading", level: 2, content: [text("Title")] },
    paragraph(
      text("a "),
      { _tag: "Emphasis", content: [text("b "), { _tag: "Strong", content: [text("c")] }] },
      { _tag: "Strikethrough", content: [text("d")] },
      { _tag: "InlineCode", value: "e" },
      { _tag: "HardBreak" },
      { _tag: "Link", url: "https://x.org", title: "t", content: [text("f")] },
      { _tag: "Link", url: "/y", title: null, content: [text("g")] },
      { _tag: "Image", url: "i.png", alt: "h", title: null }
    ),
    { _tag: "CodeBlock", language: "ts", meta: "{1,2}", value: "x\ny" },
    { _tag: "CodeBlock", language: null, meta: null, value: "z" },
    {
      _tag: "List",
      isOrdered: true,
      startNumber: 3,
      items: [
        {
          _tag: "ListItem",
          checked: null,
          blocks: [
            paragraph(text("one")),
            {
              _tag: "List",
              isOrdered: false,
              startNumber: null,
              items: [
                { _tag: "ListItem", checked: true, blocks: [paragraph(text("done"))] },
                { _tag: "ListItem", checked: false, blocks: [paragraph(text("to do"))] }
              ]
            }
          ]
        }
      ]
    },
    { _tag: "Blockquote", blocks: [paragraph(text("quoted"))] },
    { _tag: "ThematicBreak" },
    {
      _tag: "Table",
      alignments: ["Left", "Center", "Right", "None"],
      headerRow: cells("a", "b", "c", "d"),
      bodyRows: [cells("1", "2", "3", "4")]
    }
  ]
}

const withIslands: EffectMarkdown.DocumentEncoded = {
  blocks: [
    {
      _tag: "Island",
      name: "Callout",
      attributes: { tone: "warning", open: "true" },
      blocks: [
        paragraph(
          text("see "),
          { _tag: "InlineIsland", name: "Badge", attributes: { count: "3" }, content: [] },
          { _tag: "InlineIsland", name: "Kbd", attributes: { keys: "mod" }, content: [text("K")] }
        ),
        { _tag: "Island", name: "Caption", attributes: {}, blocks: [paragraph(text("below"))] }
      ]
    }
  ]
}

const decodeWith =
  <Sc extends AnySchema>(schema: Sc, options?: EffectMarkdown.EffectMarkdownOptions<Sc>) =>
  (document: EffectMarkdown.DocumentEncoded | { readonly blocks: ReadonlyArray<unknown> }) =>
    Effect.mapError(
      Schema.decodeUnknownEffect(EffectMarkdown.codec(schema, options))(document),
      ({ message }) => message
    )

const encode = <Sc extends AnySchema>(doc: Node<Sc>, options?: EffectMarkdown.EffectMarkdownOptions<Sc>) =>
  Effect.mapError(Schema.encodeEffect(EffectMarkdown.codec(doc.type.schema, options))(doc), ({ message }) => message)

describe("EffectMarkdown.codec", () => {
  it.effect("keeps every block and inline node", () =>
    Effect.gen(function* () {
      const doc = yield* decodeWith(gfmSchema)(everything)
      assert.deepStrictEqual(yield* encode(doc), everything)
    })
  )

  it.effect("keeps islands, as nodes and as marks", () =>
    Effect.gen(function* () {
      const doc = yield* decodeWith(callout, islands)(withIslands)
      assert.strictEqual(doc.toString(), 'doc(callout(paragraph("see ", badge, kbd("K")), caption("below")))')
      assert.deepStrictEqual(yield* encode(doc, islands), withIslands)
    })
  )

  it.effect("writes what Effect's own schema reads", () =>
    Effect.sync(() => {
      assert.deepStrictEqual(Markdown.encodeDocument(Markdown.decodeDocument(everything)), everything)
      assert.deepStrictEqual(Markdown.encodeDocument(Markdown.decodeDocument(withIslands)), withIslands)
    })
  )

  it.effect.each<readonly [string, ReadonlyArray<unknown>, RegExp]>([
    ["no document", [null], /Effect's Markdown\n.*\["blocks"\]\[0\]/],
    [
      "an unknown tag, in a table",
      [
        {
          _tag: "Table",
          alignments: [],
          headerRow: cells("a"),
          bodyRows: [{ _tag: "TableRow", cells: [{ _tag: "X" }] }]
        }
      ],
      /\["blocks"\]\[0\]\["bodyRows"\]\[0\]\["cells"\]\[0\]/
    ],
    [
      "an island without a codec",
      [{ _tag: "Blockquote", blocks: [{ _tag: "Island", name: "Nope", attributes: {}, blocks: [] }] }],
      /no codec for the island Nope\n.*\["blocks"\]\[0\]\["blocks"\]\[0\]/
    ],
    [
      "a wrong field, in a list",
      [
        {
          _tag: "List",
          isOrdered: false,
          startNumber: null,
          items: [
            { _tag: "ListItem", checked: null, blocks: [{ _tag: "Paragraph", content: [{ _tag: "Text", value: 1 }] }] }
          ]
        }
      ],
      /Invalid text node\n.*\["blocks"\]\[0\]\["items"\]\[0\]\["blocks"\]\[0\]\["content"\]\[0\]/
    ],
    [
      "an attribute its type doesn't have",
      [{ _tag: "Island", name: "Caption", attributes: { a: "b" }, blocks: [] }],
      /caption has no attribute named a/
    ]
  ])("fails with the path of %s", ([, blocks, message]) =>
    Effect.gen(function* () {
      const options = { islands: { Caption: { node: "blockquote" } } } as const
      const failure = yield* Effect.flip(decodeWith(gfmSchema, options)({ blocks }))
      assert.match(failure.replace("blockquote has", "caption has"), message)
    })
  )

  it.effect("fails to encode what Effect's Markdown lacks", () =>
    Effect.gen(function* () {
      const { doc, footnote_reference, paragraph: firstParagraph } = gfmSchema.nodes
      const footnote = doc.createUnsafe(
        {},
        firstParagraph.createUnsafe({}, footnote_reference.createUnsafe({ label: "a" }))
      )
      assert.match(
        yield* Effect.flip(encode(footnote)),
        /no node for footnote_reference.*\n.*\["content"\]\[0\]\["content"\]\[0\]/
      )
      const { badge, doc: top, paragraph: secondParagraph } = callout.nodes
      const counted = top.createUnsafe({}, secondParagraph.createUnsafe({}, badge.createUnsafe({ count: 3 })))
      assert.match(yield* Effect.flip(encode(counted, islands)), /must be strings/)
    })
  )

  it.effect("applies the URL policy", () =>
    Effect.gen(function* () {
      const document = { blocks: [paragraph({ _tag: "Link", url: "javascript:x", title: null, content: [text("a")] })] }
      assert.strictEqual((yield* decodeWith(gfmSchema)(document)).toString(), 'doc(paragraph("a"))')
    })
  )
})
