import type { Attributes, Block, Document, Inline, Table, TableCell } from "@thomasfosterau/effect-document/schema"
import { inlinesToText, Str } from "@thomasfosterau/effect-document/schema"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type { Walk } from "../internal/tree.ts"
import { parseTexLenient } from "../maths/tex.ts"
import { type AnySchema, type Attrs, Mark, type Node, type NodeType, Role } from "../Model.ts"
import { markWithRole, withRole } from "../model/role_tree.ts"
import { alignment, placeCells, runs, shared } from "./table.ts"

type Nodes = ReadonlyArray<Node<any, any>>
type Tag = (Block | Inline)["_tag"]

/**
 * What a handler that reads a node of an effect-document works with.
 *
 * @since 0.13.0
 * @category models
 */
export interface FromPandocState<Sc extends AnySchema = AnySchema> {
  readonly schema: Sc
  /** The marks of the content being read. Inline nodes a handler makes should carry them. */
  readonly marks: ReadonlyArray<Mark<any, any>>
  /** Read blocks. */
  readonly blocks: (content: ReadonlyArray<Block>) => ReadonlyArray<Node<any, any>>
  /** Read inline content, adding a mark to it if one is given. */
  readonly inlines: (content: ReadonlyArray<Inline>, mark?: Mark<any, any>) => ReadonlyArray<Node<any, any>>
  /** Make a node, adding what its content expression requires. Fails when the content doesn't fit. */
  readonly node: (
    type: NodeType<any, any>,
    attrs?: Attrs,
    content?: ReadonlyArray<Node<any, any>>
  ) => ReadonlyArray<Node<any, any>>
  /** Text with the current marks; nothing when it is empty. */
  readonly text: (value: string) => ReadonlyArray<Node<any, any>>
  /** Run a function whose failures are at a path below the node being read, such as `["content"]`. */
  readonly at: <A>(path: ReadonlyArray<string | number>, f: () => A) => A
  /** Fail the decode, at the path of the node being read. */
  readonly fail: (message: string) => never
}

/**
 * Handlers that read the nodes of an effect-document as nodes of the document schema, by their `_tag`.
 *
 * @since 0.13.0
 * @category models
 */
export type FromPandocHandlers<Sc extends AnySchema = AnySchema> = {
  readonly [T in Tag]?: (
    node: Extract<Block | Inline, { readonly _tag: T }>,
    state: FromPandocState<Sc>
  ) => ReadonlyArray<Node<any, any>>
}

/** A state that the default handlers share more of. */
interface State extends FromPandocState {
  /** Keep a note for the end of the document, and give its label. */
  readonly addNote: (content: ReadonlyArray<Block>) => string
}

type Handlers = { readonly [T in Tag]?: (node: Extract<Block | Inline, { readonly _tag: T }>, state: State) => Nodes }

interface WithContent<A> {
  readonly content: ReadonlyArray<A>
}

const inside = ({ content }: WithContent<Inline>, state: State, mark?: Mark<any, any>): Nodes =>
  state.at(["content"], () => state.inlines(content, mark))
const blocksInside = ({ content }: WithContent<Block>, state: State): Nodes =>
  state.at(["content"], () => state.blocks(content))

// Of an element's attributes only the id has a place, on types with one, and only in the form that `/BlockId` takes.
const idAttrs = (attr: Option.Option<Attributes>): Attrs =>
  Record.getSomes({
    id: Option.flatMap(attr, ({ id }) => id).pipe(Option.filter((id) => /^[A-Za-z0-9_-]+$/.test(id)))
  })

// Blocks that come from inline content, such as display maths, end the paragraph they are in.
const paragraphs = (content: Nodes, state: State): Nodes => {
  const paragraph = (nodes: Nodes) => withRole(state, Role.paragraph, {}, () => nodes)
  if (content.every((node) => node.isInline)) return paragraph(content)
  return runs(content, (left, right) => left.isInline && right.isInline).flatMap((nodes) => {
    if (!nodes.every((node) => node.isInline)) return nodes
    return nodes.every((node) => node.isText && node.textContent.trim() === "") ? [] : paragraph(nodes)
  })
}

const readParagraph = (node: WithContent<Inline>, state: State): Nodes => paragraphs(inside(node, state), state)

const isParagraph = (block: Block): block is Extract<Block, { readonly _tag: "Para" | "Plain" }> =>
  Predicate.isTagged(block, "Para") || Predicate.isTagged(block, "Plain")

// Content for a node that may hold inline content, such as a cell, whose text is in a paragraph in Pandoc.
const contentFor = (type: NodeType<any, any>, content: ReadonlyArray<Block>, state: State): Nodes => {
  if (!type.inlineContent) return state.blocks(content)
  const [first] = content
  if (first === undefined) return []
  return content.length === 1 && isParagraph(first)
    ? state.at([0], () => inside(first, state))
    : state.fail(`A ${type.name} node can hold only one paragraph`)
}

const checkboxes = HashMap.make(["☐", false], ["☒", true])

// Pandoc writes a task as an item that starts with a checkbox.
const taskOf = (
  item: ReadonlyArray<Block>
): Option.Option<{ readonly isChecked: boolean; readonly content: ReadonlyArray<Inline> }> =>
  Option.gen(function* () {
    const { content } = yield* Option.filter(Array.head(item), isParagraph)
    const box = yield* Option.filter(Array.head(content), (inline) => Predicate.isTagged(inline, "Str"))
    const isChecked = yield* HashMap.get(checkboxes, box.text)
    const rest = content.slice(1)
    const isSpaced = Option.match(Array.head(rest), {
      onNone: () => true,
      onSome: (next) => Predicate.isTagged(next, "Space") || Predicate.isTagged(next, "SoftBreak")
    })
    return yield* isSpaced ? Option.some({ isChecked, content: rest.slice(1) }) : Option.none()
  })

const readItem = (item: ReadonlyArray<Block>, state: State): Nodes =>
  Option.match(
    Option.filter(taskOf(item), () => Array.isReadonlyArrayNonEmpty(Role.typesOf(state.schema, Role.taskItem).nodes)),
    {
      onNone: () => withRole(state, Role.listItem, {}, () => state.blocks(item)),
      onSome: ({ content, isChecked }) =>
        withRole(state, Role.taskItem, { isChecked }, () => [
          ...state.at([0, "content"], () => paragraphs(state.inlines(content), state)),
          ...state.blocks(item.slice(1))
        ])
    }
  )

const readItems = (items: ReadonlyArray<ReadonlyArray<Block>>, state: State): Nodes =>
  items.flatMap((item, index) => state.at(["items", index], () => readItem(item, state)))

const isTight = (items: ReadonlyArray<ReadonlyArray<Block>>): boolean =>
  items.every((item) => item.every((block) => !Predicate.isTagged(block, "Para")))

const spanOf = (span: Option.Option<number>): number => Option.getOrElse(span, () => 1)

const isHeader = (cell: TableCell): boolean =>
  Option.exists(cell.attr, ({ classes }) => Option.exists(classes, Array.contains(headerClass)))

/**
 * The class of a header cell outside a table's head, which Pandoc has no other place for.
 *
 * @internal
 */
export const headerClass = "header"

const readTable = (table: Table, state: State): Nodes => {
  // The columns' alignment, for the cells that have none of their own.
  const aligns = shared(
    table.colSpecs.flatMap(({ align }, column) =>
      Array.fromOption(Option.map(Option.flatMap(align, alignment), (value) => [column, value] as const))
    )
  )
  const readRows = (key: "body" | "foot" | "head"): Nodes => {
    const rows = table[key]
    const spans = rows.map(({ cells }, index) =>
      cells.map(({ colSpan, rowSpan }) => ({
        colspan: spanOf(colSpan),
        // A cell doesn't reach out of its part of the table.
        rowspan: Math.min(spanOf(rowSpan), rows.length - index)
      }))
    )
    return Array.zip(Array.zip(rows, spans), placeCells(spans)).flatMap(([[{ cells }, rowSpans], { starts }], row) =>
      withRole(state, Role.tableRow, {}, () =>
        Array.zip(Array.zip(cells, rowSpans), starts).flatMap(([[cell, span], column], index) =>
          state.at([key, row, "cells", index], () => {
            const align = Option.orElse(Option.flatMap(cell.align, alignment), () => HashMap.get(aligns, column))
            return withRole(
              state,
              key === "head" || isHeader(cell) ? Role.tableHeader : Role.tableCell,
              { ...span, colwidth: Option.none() },
              (type) => state.at(["content"], () => contentFor(type, cell.content, state)),
              Record.getSomes({ align })
            )
          })
        )
      )
    )
  }
  const caption = Option.match(table.caption, {
    onNone: () => [],
    onSome: (content) => state.at(["caption"], () => paragraphs(state.inlines(content), state))
  })
  const rows = () => [...readRows("head"), ...readRows("body"), ...readRows("foot")]
  return [...caption, ...withRole(state, Role.table, {}, rows, idAttrs(table.attr))]
}

const readMaths = (name: string, tex: string, state: State): Nodes =>
  Option.match(Record.get<string, NodeType<any, any>>(state.schema.nodes, name), {
    onNone: () => state.fail(`The schema has no node type named ${name}`),
    onSome: (type) => state.node(type, { math: parseTexLenient(tex) })
  })

const quotes = { single: ["‘", "’"], double: ["“", "”"] } as const

const defaults: Handlers = {
  Str: ({ text }, state) => state.text(text),
  Space: (_, state) => state.text(" "),
  // A line ending within a paragraph is a space, as `/Markdown` reads it.
  SoftBreak: (_, state) => state.text(" "),
  LineBreak: (_, state) => withRole(state, Role.hardBreak, {}),
  Emph: (node, state) => inside(node, state, markWithRole(state, Role.emphasis, {})),
  Strong: (node, state) => inside(node, state, markWithRole(state, Role.strong, {})),
  Strikeout: (node, state) => inside(node, state, markWithRole(state, Role.strikethrough, {})),
  Quoted: (node, state) => {
    const [open, close] = quotes[node.quoteType]
    return [...state.text(open), ...inside(node, state), ...state.text(close)]
  },
  Cite: (node, state) => inside(node, state),
  Code: ({ text }, state) => state.inlines([new Str({ text })], markWithRole(state, Role.code, {})),
  Math: ({ mathType, text }, state) => readMaths(mathType === "display" ? "math_block" : "math_inline", text, state),
  Link: (node, state) =>
    inside(node, state, markWithRole(state, Role.link, { href: node.target.url, title: node.target.title })),
  Image: ({ alt, target }, state) =>
    withRole(state, Role.image, {
      src: target.url,
      alt: Option.filter(Option.some(inlinesToText(alt)), (text) => text !== ""),
      title: target.title
    }),
  Note: ({ content }, state) => withRole(state, Role.footnoteReference, { label: state.addNote(content) }),
  Span: (node, state) => inside(node, state),
  Plain: readParagraph,
  Para: readParagraph,
  LineBlock: ({ lines }, state) =>
    paragraphs(
      lines.flatMap((line, index) => [
        ...(index > 0 ? withRole(state, Role.hardBreak, {}) : []),
        ...state.at(["lines", index], () => state.inlines(line))
      ]),
      state
    ),
  CodeBlock: ({ attr, language, text }, state) => {
    const meta = Option.flatMap(attr, ({ data }) => data).pipe(
      Option.flatMap(Record.get(metaKey)),
      Option.filter(Predicate.isString)
    )
    return withRole(state, Role.codeBlock, { language }, () => state.text(text), {
      params: Array.getSomes([language, meta]).join(" "),
      ...idAttrs(attr)
    })
  },
  BlockQuote: (node, state) => withRole(state, Role.blockquote, {}, () => blocksInside(node, state)),
  BulletList: ({ items }, state) =>
    withRole(state, Role.bulletList, {}, () => readItems(items, state), { tight: isTight(items) }),
  OrderedList: ({ items, start }, state) =>
    withRole(state, Role.orderedList, { start: Option.getOrElse(start, () => 1) }, () => readItems(items, state), {
      tight: isTight(items)
    }),
  Header: (node, state) =>
    withRole(state, Role.heading, { level: node.level }, () => inside(node, state), idAttrs(node.attr)),
  HorizontalRule: (_, state) => withRole(state, Role.horizontalRule, {}),
  Figure: ({ caption, content }, state) => {
    const text = (blocks: ReadonlyArray<Block>) =>
      blocks
        .flatMap((block) => (isParagraph(block) ? block.content : []))
        .map((inline) => (Predicate.isTagged(inline, "Image") ? inlinesToText(inline.alt) : inlinesToText([inline])))
        .join("")
    // Pandoc gives an image on its own its description as a caption too.
    const isRepeated = caption.every(isParagraph) && text(caption) === text(content)
    return [
      ...state.at(["content"], () => state.blocks(content)),
      ...(isRepeated ? [] : state.at(["caption"], () => state.blocks(caption)))
    ]
  },
  Div: blocksInside,
  Table: readTable
}

/**
 * The attribute that holds what follows the language in a code block's info string.
 *
 * @internal
 */
export const metaKey = "meta"

/**
 * Read an effect-document as a document. Throws a `TreeError`.
 *
 * @internal
 */
export const fromPandoc = <Sc extends AnySchema>(
  schema: Sc,
  document: Document,
  overrides: FromPandocHandlers<Sc>,
  walk: Walk
): Node<Sc> => {
  const handlers: Record.ReadonlyRecord<string, any> = { ...defaults, ...overrides }
  const notes: Array<ReadonlyArray<Block>> = []
  const makeState = (marks: ReadonlyArray<Mark<any, any>>): FromPandocState<Sc> & State => {
    const state: FromPandocState<Sc> & State = {
      schema,
      marks,
      blocks: (content) => content.flatMap((node, index) => walk.at([index], () => read(node, blockState))),
      inlines: (content, mark) => {
        const inner = mark ? makeState(mark.addToSet(marks)) : state
        return content.flatMap((node, index) => walk.at([index], () => read(node, inner)))
      },
      node: (type, attrs, content = []) =>
        Option.match(type.createAndFillOption(attrs, content, type.isInline ? marks : Mark.none), {
          onNone: () => walk.fail(`Content doesn't fit in a ${type.name} node`),
          onSome: (node) => [node]
        }),
      text: (value) => (value === "" ? [] : [schema.textUnsafe(value, marks)]),
      at: (path, transform) => walk.at(path, transform),
      fail: (message) => walk.fail(message),
      addNote: (content) => String(notes.push(content))
    }
    return state
  }
  const blockState = makeState(Mark.none)
  const read = (node: Block | Inline, state: State): Nodes =>
    Option.match(Record.get(handlers, node._tag), {
      onNone: () => walk.fail(`There is no handler for ${node._tag} nodes`),
      onSome: (handler) => handler(node, state)
    })
  // Notes may hold notes, which join the end of the list.
  const readNotes = (from: number): Nodes => {
    const content = notes[from]
    if (content === undefined) return []
    const definition = withRole(blockState, Role.footnoteDefinition, { label: String(from + 1) }, () =>
      blockState.blocks(content)
    )
    return [...definition, ...readNotes(from + 1)]
  }
  const top = schema.topNodeType
  const content = walk.at(["blocks"], () => contentFor(top, document.blocks, blockState))
  const doc: Node<any> = Option.getOrElse(top.createAndFillOption(undefined, [...content, ...readNotes(0)]), () =>
    walk.fail(`Content doesn't fit in a ${top.name} node`)
  )
  return doc
}
