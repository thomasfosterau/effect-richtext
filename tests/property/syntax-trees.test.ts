// `/Mdast` and `/Hast` against the unified ecosystem's own parsers and
// printers, and against this package's Markdown and HTML.
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm"
import { toMarkdown } from "mdast-util-to-markdown"
import { gfm } from "micromark-extension-gfm"
import * as Hast from "@thomasfosterau/effect-richtext/Hast"
import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
import { gfmParser, gfmSchema, gfmSerializer } from "@thomasfosterau/effect-richtext/Markdown"
import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
import { Fragment, type Node } from "@thomasfosterau/effect-richtext/Model"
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
