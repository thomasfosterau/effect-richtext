// `/Mdast` and `/Hast` against the unified ecosystem's own parsers and
// printers, and against this package's Markdown and HTML; and the laws of
// the codecs for other formats.
import { assert, describe, it } from "@effect/vitest"
import { contentToText, text as textContent } from "@thomasfosterau/effect-document/io"
import { makePandocReader, makePandocWriter, Pandoc as PandocProfile } from "@thomasfosterau/effect-document/pandoc"
import { narrow } from "@thomasfosterau/effect-document/profile"
import type * as Doc from "@thomasfosterau/effect-document/schema"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Markdown from "effect/ui/html/Markdown"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm"
import { toMarkdown } from "mdast-util-to-markdown"
import { gfm } from "micromark-extension-gfm"
import * as EffectMarkdown from "@thomasfosterau/effect-richtext/EffectMarkdown"
import * as Hast from "@thomasfosterau/effect-richtext/Hast"
import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
import { gfmParser, gfmSchema, gfmSerializer } from "@thomasfosterau/effect-richtext/Markdown"
import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
import { Fragment, type Node } from "@thomasfosterau/effect-richtext/Model"
import * as Pandoc from "@thomasfosterau/effect-richtext/Pandoc"
import * as PortableText from "@thomasfosterau/effect-richtext/PortableText"
import { Choices, generateDoc, type GenerateOptions } from "./generate.ts"
import { markdownOptions, untight } from "./markdown.ts"

const runs = { arbitrary: { runs: 150, size: 200 }, timeout: 120_000 }

// A reference is only one where its definition is, and tables made at
// random are mostly ones that Markdown can't hold: `makeDoc` adds one.
const excluded = ["footnote_reference", "footnote_definition", "table"]

const options: GenerateOptions = {
  ...markdownOptions,
  // Parsers differ on runs of tildes, as where one mark ends and the next starts.
  excludeMarks: ["strikethrough"]
}

const { doc: docType, paragraph, table, table_cell, table_header, table_row, task_item } = gfmSchema.nodes

// A table of two columns, with the content of a document's paragraphs in its cells.
const tableOf = (doc: Node<any, any>, align: "center" | "left" | "right") => {
  const cells: ReadonlyArray<any> = doc.children
    .filter((node) => node.type === paragraph)
    .map((node) =>
      node.children.filter(
        // Parsers differ on a backslash before a pipe in a cell's code.
        (child) => child.type.name !== "hard_break" && !child.textContent.includes("\\|")
      )
    )
  const row = (type: typeof table_cell | typeof table_header, from: number) =>
    table_row.createUnsafe(
      {},
      [0, 1].map((column) =>
        type.createUnsafe(column === 0 ? { align } : {}, [paragraph.createUnsafe({}, cells[from + column] ?? [])])
      )
    )
  return table.createUnsafe({}, [row(table_header, 0), row(table_cell, 2)])
}

const someText = paragraph.createUnsafe({}, gfmSchema.textUnsafe("a"))

// Markdown has no empty paragraphs, and GFM reads a checkbox only at the
// start of one.
const writable = (node: Node<any, any>): Node<any, any> => {
  if (node.type === paragraph && node.childCount === 0) return someText
  if (node.isText) return node
  const children = node.children.map(writable)
  const isStarted = node.type !== task_item || children[0]?.type === paragraph
  return node.copy(Fragment.fromArray(isStarted ? children : [someText, ...children]))
}

const makeDoc = (choices: Choices, exclude: ReadonlyArray<string> = []) => {
  const doc = Option.getOrElse(generateDoc(docType, choices, { ...options, exclude: [...excluded, ...exclude] }), () =>
    assert.fail("no document")
  )
  const align = (["left", "center", "right"] as const)[choices.length % 3] ?? "left"
  const made: Node<any> = doc.copy(writable(doc).content.addToEnd(tableOf(doc, align)))
  return made
}

const codec: Schema.Codec<Node<any>, Mdast.Root> = Mdast.codec<any>(gfmSchema)
const encode = Schema.encodeSync(codec)
const decode = Schema.decodeSync(codec)
const parser = gfmParser()

const parseTree = (text: string) =>
  fromMarkdown(text, { extensions: [gfm({ singleTilde: false })], mdastExtensions: [gfmFromMarkdown()] })
const printTree = (tree: Mdast.Root) => toMarkdown(tree, { extensions: [gfmToMarkdown()] })

const same = (actual: Node<any>, expected: Node<any>, message?: string) => {
  assert.strictEqual(actual.toString(), expected.toString(), message)
  assert.isTrue(actual.eq(expected), message)
}

describe("mdast laws", () => {
  it.prop(
    "decoding what it encoded gives the document back",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices)
      same(decode(encode(doc)), doc)
    },
    runs
  )

  it.prop(
    "remark's tree of the Markdown decodes to what the Markdown parser reads",
    [Choices],
    ([choices]) => {
      const text = gfmSerializer.serializeUnsafe(makeDoc(choices))
      same(untight(decode(parseTree(text))), untight(parser.parseUnsafe(text)), text)
    },
    runs
  )

  it.prop(
    "remark prints the tree as Markdown that parses to the document",
    [Choices],
    ([choices]) => {
      // remark joins adjacent lists of items that start with a rule.
      const doc = makeDoc(choices, ["horizontal_rule"])
      const text = printTree(encode(doc))
      same(untight(parser.parseUnsafe(text)), untight(doc), text)
    },
    runs
  )
})

// What rehype reads, without where each node was in the source.
const placeless = (node: Hast.ElementContent): Hast.ElementContent => {
  if (node.type !== "element") return { type: node.type, value: node.value }
  const { children, properties, tagName, type } = node
  return { type, tagName, properties, children: children.map(placeless) }
}

const parseHtml = (html: string) =>
  fromHtml(html, { fragment: true }).children.flatMap((node) => (node.type === "doctype" ? [] : [placeless(node)]))

describe("hast laws", () => {
  it.prop(
    "the tree is the one rehype reads from the HTML",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices)
      assert.deepStrictEqual(Hast.fromDoc(doc).children, parseHtml(toHTML(doc)))
    },
    runs
  )

  it.prop(
    "rehype prints the tree as the same HTML",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices)
      const html = toHtml(Hast.fromDoc(doc), { characterReferences: { useNamedReferences: true } })
      // Both are right: `>` needs no escape in text.
      assert.strictEqual(html, toHTML(doc).replaceAll("&gt;", ">"))
    },
    runs
  )

  it.prop(
    "reading the tree gives what reading the HTML gives",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices)
      same(Hast.toDocUnsafe(gfmSchema, Hast.fromDoc(doc)), fromHTMLUnsafe(gfmSchema, toHTML(doc)))
    },
    runs
  )
})

describe("other formats' laws", () => {
  const effectMarkdown: Schema.Codec<Node<any>, EffectMarkdown.DocumentEncoded> = EffectMarkdown.codec<any>(gfmSchema)
  const pandoc: Schema.Codec<Node<any>, Doc.Document> = Pandoc.codec<any>(gfmSchema)
  const portableText: Schema.Codec<Node<any>, ReadonlyArray<PortableText.PortableTextBlock>> = PortableText.codec<any>(
    gfmSchema
  )

  it.prop(
    "Effect's Markdown accepts what a document encodes to, which decodes to the document",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices)
      const document = Schema.encodeSync(effectMarkdown)(doc)
      assert.deepStrictEqual(Markdown.encodeDocument(Markdown.decodeDocument(document)), document)
      // Whether a list is loose isn't kept.
      same(untight(Schema.decodeSync(effectMarkdown)(document)), untight(doc))
    },
    runs
  )

  it.effect.prop(
    "Pandoc's JSON of what a document encodes to decodes to the document",
    [Choices],
    ([choices]) =>
      Effect.gen(function* () {
        const doc = makeDoc(choices)
        const { document } = narrow(yield* Schema.encodeEffect(pandoc)(doc), PandocProfile)
        const json = contentToText(yield* makePandocWriter().write(document))
        const read = yield* Schema.decodeEffect(pandoc)(yield* makePandocReader().read(textContent(json)))
        // A list without paragraphs of its own isn't tight or loose.
        same(untight(read), untight(doc))
      }),
    runs
  )

  it.prop(
    "Portable Text that a document encodes to decodes, and encodes to the same",
    [Choices],
    ([choices]) => {
      const doc = makeDoc(choices, ["blockquote"])
      const flat = doc.copy(Fragment.fromArray(doc.children.filter(({ type }) => type !== table)))
      // Lists may hold what Portable Text can't, but nothing else here may.
      Result.match(Schema.encodeResult(portableText)(flat), {
        onFailure: ({ message }) => {
          assert.match(message, /list item can hold only|no list for task_item nodes in ordered_list/)
        },
        onSuccess: (blocks) => {
          assert.deepStrictEqual(Schema.encodeSync(portableText)(Schema.decodeSync(portableText)(blocks)), blocks)
        }
      })
    },
    runs
  )
})
