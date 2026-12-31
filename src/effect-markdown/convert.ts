import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { relocate, type Walk } from "../internal/tree.ts"
import type { Custom, Root } from "../Mdast.ts"
import type { Alignment, BlockEncoded, DocumentEncoded } from "./nodes.ts"

// Effect's trees and mdast's hold the same Markdown under other names, so
// that each is written as the other, and the mdast codec does the rest.

/**
 * The type islands have as mdast nodes.
 *
 * @internal
 */
export const islandType = "effectIsland"

type Tree = Readonly<Record<string, unknown>>

const isTree = (input: unknown): input is Tree => Predicate.isObject(input)

const alignments: Readonly<Record<string, "center" | "left" | "right" | null>> = {
  None: null,
  Left: "left",
  Center: "center",
  Right: "right"
}

interface Reader {
  /** The mdast type, and fields other than the children. */
  readonly fields: (node: Tree) => Custom
  /** The fields that hold the children: one with them all, or for a table each row's own place. */
  readonly children?: (node: Tree) => ReadonlyArray<Place>
}

interface Place {
  readonly path: ReadonlyArray<string | number>
  readonly node: unknown
}

const places =
  (field: string) =>
  (node: Tree): ReadonlyArray<Place> => {
    const list = node[field]
    // Anything else is left for the mdast reader to refuse.
    return Array.isArray(list) ? list.map((child, index) => ({ path: [field, index], node: child })) : []
  }

const content = places("content")
const blocks = places("blocks")

const readers: Readonly<Record<string, Reader>> = {
  Text: { fields: ({ value }) => ({ type: "text", value }) },
  InlineCode: { fields: ({ value }) => ({ type: "inlineCode", value }) },
  HardBreak: { fields: () => ({ type: "break" }) },
  Emphasis: { fields: () => ({ type: "emphasis" }), children: content },
  Strong: { fields: () => ({ type: "strong" }), children: content },
  Strikethrough: { fields: () => ({ type: "delete" }), children: content },
  Link: { fields: ({ title, url }) => ({ type: "link", url, title }), children: content },
  Image: { fields: ({ alt, title, url }) => ({ type: "image", url, title, alt }) },
  InlineIsland: { fields: ({ attributes, name }) => ({ type: islandType, name, attributes }), children: content },
  Heading: { fields: ({ level }) => ({ type: "heading", depth: level }), children: content },
  Paragraph: { fields: () => ({ type: "paragraph" }), children: content },
  CodeBlock: { fields: ({ language, meta, value }) => ({ type: "code", lang: language, meta, value }) },
  List: {
    fields: ({ isOrdered, startNumber }) => ({ type: "list", ordered: isOrdered, start: startNumber }),
    children: places("items")
  },
  ListItem: { fields: ({ checked }) => ({ type: "listItem", checked }), children: blocks },
  Blockquote: { fields: () => ({ type: "blockquote" }), children: blocks },
  ThematicBreak: { fields: () => ({ type: "thematicBreak" }) },
  Table: {
    fields: (node) => ({
      type: "table",
      align: Array.isArray(node.alignments) ? node.alignments.map((name) => alignments[String(name)] ?? null) : []
    }),
    children: (node) => [{ path: ["headerRow"], node: node.headerRow }, ...places("bodyRows")(node)]
  },
  TableRow: { fields: () => ({ type: "tableRow" }), children: places("cells") },
  TableCell: { fields: () => ({ type: "tableCell" }), children: content },
  Island: { fields: ({ attributes, name }) => ({ type: islandType, name, attributes }), children: blocks }
}

const readerOf = (node: unknown): Option.Option<readonly [Reader, Tree]> =>
  isTree(node) && Predicate.isString(node._tag)
    ? Option.map(Record.get(readers, node._tag), (reader) => [reader, node] as const)
    : Option.none()

/**
 * An Effect Markdown document as mdast.
 *
 * @internal
 */
export const documentToRoot = (document: DocumentEncoded, walk: Walk): Root => {
  const read = (node: unknown): Custom =>
    Option.match(readerOf(node), {
      onNone: () => walk.fail("Expected a node of Effect's Markdown"),
      onSome: ([{ children, fields }, tree]) =>
        children
          ? {
              ...fields(tree),
              children: children(tree).map(({ node: child, path }) => walk.at(path, () => read(child)))
            }
          : fields(tree)
    })
  const children: Array<any> = document.blocks.map((block, index) => walk.at(["blocks", index], () => read(block)))
  return { type: "root", children }
}

// The path in the document of what an mdast path names.
const documentPath = (document: DocumentEncoded, path: ReadonlyArray<string | number>) => {
  const locate = (children: ReadonlyArray<Place>, rest: ReadonlyArray<string | number>): typeof path => {
    const place = rest[0] === "children" ? children[Number(rest[1])] : undefined
    if (!place) return rest
    const inner = Option.match(readerOf(place.node), {
      onNone: () => [],
      onSome: ([reader, node]) => reader.children?.(node) ?? []
    })
    return [...place.path, ...locate(inner, rest.slice(2))]
  }
  return locate(
    document.blocks.map((node, index) => ({ path: ["blocks", index], node })),
    path
  )
}

/**
 * Run a conversion of the mdast that a document became, with the paths of its failures in the document.
 *
 * @internal
 */
export const inDocument = <A>(document: DocumentEncoded, convert: () => A): A =>
  relocate(convert, (path) => documentPath(document, path))

const alignmentOf = (value: unknown): Alignment =>
  value === "left" ? "Left" : value === "center" ? "Center" : value === "right" ? "Right" : "None"

type Writer = (node: Tree, children: ReadonlyArray<any>) => object

const writers: Readonly<Record<string, Writer>> = {
  text: ({ value }) => ({ _tag: "Text", value }),
  inlineCode: ({ value }) => ({ _tag: "InlineCode", value }),
  break: () => ({ _tag: "HardBreak" }),
  emphasis: (_, children) => ({ _tag: "Emphasis", content: children }),
  strong: (_, children) => ({ _tag: "Strong", content: children }),
  delete: (_, children) => ({ _tag: "Strikethrough", content: children }),
  link: ({ title, url }, children) => ({ _tag: "Link", url, title: title ?? null, content: children }),
  image: ({ alt, title, url }) => ({ _tag: "Image", url, alt: alt ?? "", title: title ?? null }),
  heading: ({ depth }, children) => ({ _tag: "Heading", level: depth, content: children }),
  paragraph: (_, children) => ({ _tag: "Paragraph", content: children }),
  code: ({ lang, meta, value }) => ({ _tag: "CodeBlock", language: lang ?? null, meta: meta ?? null, value }),
  list: ({ ordered, start }, items) => ({
    _tag: "List",
    isOrdered: ordered === true,
    startNumber: start ?? null,
    items
  }),
  listItem: ({ checked }, children) => ({ _tag: "ListItem", checked: checked ?? null, blocks: children }),
  blockquote: (_, children) => ({ _tag: "Blockquote", blocks: children }),
  thematicBreak: () => ({ _tag: "ThematicBreak" }),
  table: ({ align }, [headerRow, ...bodyRows]) => ({
    _tag: "Table",
    alignments: Array.isArray(align) ? align.map(alignmentOf) : [],
    headerRow,
    bodyRows
  }),
  tableRow: (_, cells) => ({ _tag: "TableRow", cells }),
  tableCell: (_, children) => ({ _tag: "TableCell", content: children }),
  [islandType]: ({ attributes, isInline, name }, children) =>
    isInline === true
      ? { _tag: "InlineIsland", name, attributes, content: children }
      : { _tag: "Island", name, attributes, blocks: children }
}

/**
 * The Effect Markdown document that mdast written by the codec stands for.
 *
 * @internal
 */
export const rootToDocument = (root: Root, walk: Walk): DocumentEncoded => {
  const write = (node: unknown): any =>
    Option.match(
      isTree(node)
        ? Option.map(Record.get(writers, String(node.type)), (writer) => [writer, node] as const)
        : Option.none(),
      {
        onNone: () => walk.fail("Effect's Markdown has no such node"),
        onSome: ([writer, tree]) => writer(tree, Array.isArray(tree.children) ? tree.children.map(write) : [])
      }
    )
  const written: ReadonlyArray<BlockEncoded> = root.children.map(write)
  return { blocks: written }
}
