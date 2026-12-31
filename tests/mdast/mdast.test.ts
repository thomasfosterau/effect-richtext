import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown } from "mdast-util-gfm"
import { gfm } from "micromark-extension-gfm"
import { gfmParser, gfmSchema, schema as markdownSchema } from "@thomasfosterau/effect-richtext/Markdown"
import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
import type { AnySchema, Node } from "@thomasfosterau/effect-richtext/Model"
import { schema as basicSchema } from "@thomasfosterau/effect-richtext/SchemaBasic"

const root = (...children: Array<Mdast.Content>): Mdast.Root => ({ type: "root", children })
const paragraph = (...children: Array<Mdast.Phrasing>): Mdast.Paragraph => ({ type: "paragraph", children })
const text = (value: string): Mdast.Text => ({ type: "text", value })

type Tree = Mdast.Root | Mdast.Custom | ReturnType<typeof parseTree>

const decodeWith =
  <Sc extends AnySchema>(schema: Sc, options?: Mdast.MdastOptions<Sc>) =>
  (tree: Tree) =>
    Effect.mapError(Schema.decodeUnknownEffect(Mdast.codec(schema, options))(tree), ({ message }) => message)
const decode = decodeWith(gfmSchema)

const encode = <Sc extends AnySchema>(doc: Node<Sc>, options?: Mdast.MdastOptions<Sc>) =>
  Effect.mapError(Schema.encodeEffect(Mdast.codec(doc.type.schema, options))(doc), ({ message }) => message)

const parseTree = (markdown: string) =>
  fromMarkdown(markdown, { extensions: [gfm({ singleTilde: false })], mdastExtensions: [gfmFromMarkdown()] })

const tableCell = (
  attrs: { readonly colspan?: number },
  content: ReadonlyArray<Node<typeof gfmSchema, "horizontal_rule" | "paragraph">>
) => doc.createUnsafe({}, table.createUnsafe({}, table_row.createUnsafe({}, table_cell.createUnsafe(attrs, content))))

const { doc, paragraph: nodeType, table, table_cell, table_row } = gfmSchema.nodes

describe("decoding", () => {
  it.effect("reads what the GFM parser reads", () =>
    Effect.gen(function* () {
      const markdown = [
        '# T\n\na\nb  \nc `d` ![i](j "k") ~~l~~ **m _n_**',
        "[full][Ref] [collapsed][] [ref] ![alt][ref]\n\n[ref]: http://x 'y'\n[ref]: http://z\n[collapsed]: http://c",
        "note[^A] and[^b]\n\n[^A]: one\n\n    two\n[^b]: three",
        "3. a\n4. b\n\n- [x] c\n- [ ] d\n- e\n\n---\n\n> f",
        "```js {1,2}\nx\n```\n\n    y",
        "| a | b | c | d |\n| :-- | --: | :-: | --- |\n| *e* | `f\\|` | | g |"
      ]
      const read = yield* Effect.forEach(markdown, (source) => decode(parseTree(source)), { concurrency: 1 })
      assert.deepStrictEqual(
        read.map((node) => node.toJSON()),
        markdown.map((source) => gfmParser().parseUnsafe(source).toJSON())
      )
    })
  )

  it.effect("leaves a reference to nothing as the text it was", () =>
    Effect.gen(function* () {
      const children = [text("a")]
      const read = yield* decode(
        root(
          paragraph(
            { type: "linkReference", identifier: "a", referenceType: "shortcut", children },
            { type: "linkReference", identifier: "a", referenceType: "collapsed", children },
            { type: "linkReference", identifier: "b", label: "B", referenceType: "full", children },
            { type: "imageReference", identifier: "b", referenceType: "full", alt: "i" }
          )
        )
      )
      assert.strictEqual(read.toString(), 'doc(paragraph("[a][a][][a][B]![i][b]"))')
    })
  )

  it.effect.each<readonly [string, Tree, RegExp]>([
    ["another type of tree", { type: "paragraph", children: [] }, /mdast root/],
    [
      "a node without a handler",
      root(paragraph({ type: "html", value: "<b>" })),
      /no handler for html.*\n.*\["children"\]\[0\]\["children"\]\[0\]/
    ],
    ["content that doesn't fit", root(paragraph(), { type: "listItem", children: [] }), /fit in a doc/],
    [
      "a field out of range",
      { type: "root", children: [{ type: "heading", depth: 7, children: [] }] },
      /Invalid heading.*\n.*\[0\]/
    ],
    ["a missing field", { type: "root", children: [{ type: "text" }] }, /Invalid text/],
    ["a child that is no node", { type: "root", children: [null] }, /Invalid root/]
  ])("fails with the path of %s", ([, tree, message]) =>
    Effect.gen(function* () {
      assert.match(yield* Effect.flip(decode(tree)), message)
    })
  )

  it.effect("fails on a node the schema has no type for", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(decodeWith(markdownSchema)(parseTree("a\n\n~~b~~")))
      assert.match(error, /No mark type of the schema plays the role strikethrough\n.*\[1\]/)
    })
  )

  it.effect("applies the URL policy", () =>
    Effect.gen(function* () {
      const tree = root(paragraph({ type: "link", url: "javascript:x", children: [text("a")] }))
      assert.strictEqual((yield* decode(tree)).toString(), 'doc(paragraph("a"))')
      assert.match(yield* Effect.flip(decodeWith(gfmSchema, { onDisallowed: "fail" })(tree)), /Disallowed link URL/)
    })
  )

  it.effect("reads into a schema with other attributes", () =>
    Effect.gen(function* () {
      const read = yield* decodeWith(basicSchema)(parseTree("```js\nx\n```\n\n![](y)"))
      assert.strictEqual(read.toString(), 'doc(code_block("x"), paragraph(image))')
    })
  )
})

describe("encoding", () => {
  it.effect("nests a mark inside the one that reaches further", () =>
    Effect.gen(function* () {
      const em = gfmSchema.marks.em.createUnsafe({})
      const strong = gfmSchema.marks.strong.createUnsafe({})
      const start = doc.createUnsafe({}, [
        nodeType.createUnsafe({}, [
          gfmSchema.textUnsafe("a", [em, strong]),
          gfmSchema.textUnsafe("b", [strong]),
          gfmSchema.textUnsafe("c", [em, strong]),
          gfmSchema.textUnsafe("d", [em])
        ])
      ])
      const emphasis = (value: string): Mdast.Phrasing => ({ type: "emphasis", children: [text(value)] })
      assert.deepStrictEqual(
        yield* encode(start),
        root(paragraph({ type: "strong", children: [emphasis("a"), text("b"), emphasis("c")] }, emphasis("d")))
      )
    })
  )

  const empty = nodeType.createUnsafe()
  it.effect.each([
    ["is merged", tableCell({ colspan: 2 }, [empty]), /merged cells/],
    ["holds two blocks", tableCell({}, [empty, empty]), /more than one block/],
    ["holds a rule", tableCell({}, [gfmSchema.nodes.horizontal_rule.createUnsafe()]), /can't hold a horizontal_rule/]
  ] as const)("fails with the path of a table cell that %s", ([, start, message]) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(encode(start))
      assert.match(error, message)
      assert.include(error, '["content"][0]["content"][0]["content"][0]')
    })
  )
})

describe("handlers", () => {
  it.effect("replace the default ones and add others, in both directions", () =>
    Effect.gen(function* () {
      const options: Mdast.MdastOptions<typeof gfmSchema> = {
        fromMdast: {
          nodes: { html: (node, state) => state.text(node.value) },
          custom: {
            textDirective: (node, state) => state.children(node, gfmSchema.marks.strong.createUnsafe({}))
          }
        },
        toMdast: {
          nodes: { horizontal_rule: () => ({ type: "leafDirective", name: "break" }) },
          marks: { strong: (_, children) => ({ type: "textDirective", name: "b", children }) }
        }
      }
      const directive = {
        type: "paragraph",
        children: [{ type: "textDirective", name: "b", children: [text("a")] }]
      }
      const start = yield* decodeWith(
        gfmSchema,
        options
      )({
        type: "root",
        children: [paragraph({ type: "html", value: "<i>" }), directive, { type: "thematicBreak" }]
      })
      assert.strictEqual(start.toString(), 'doc(paragraph("<i>"), paragraph(strong("a")), horizontal_rule)')
      assert.deepStrictEqual<Tree>(yield* encode(start, options), {
        type: "root",
        children: [paragraph(text("<i>")), directive, { type: "leafDirective", name: "break" }]
      })
    })
  )

  it.effect("fail the conversion where they are", () =>
    Effect.gen(function* () {
      const failing = decodeWith(gfmSchema, { fromMdast: { nodes: { text: (_, state) => state.fail("no text") } } })
      const error = yield* Effect.flip(failing(root(paragraph(text("a")))))
      assert.match(error, /no text\n.*\["children"\]\[0\]\["children"\]\[0\]/)
    })
  )
})
