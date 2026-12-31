import type { Block, Inline } from "@thomasfosterau/effect-document/schema"
import {
  Attributes,
  BlockQuote,
  BulletList,
  Code,
  CodeBlock,
  ColSpec,
  Document,
  Emph,
  featureOfTag,
  Header,
  HorizontalRule,
  Image,
  LineBreak,
  Link,
  Math as Maths,
  Note,
  OrderedList,
  Para,
  Plain,
  Space,
  Str,
  Strikeout,
  Strong,
  Table,
  TableCell,
  TableRow
} from "@thomasfosterau/effect-document/schema"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type { Walk } from "../internal/tree.ts"
import { MathNode } from "../maths/ast.ts"
import { toTex } from "../maths/tex.ts"
import { type AnySchema, type Mark, type MarkNames, Node, type NodeNames, Role } from "../Model.ts"
import { byRole, codeInfo, isTightList, writeInlines } from "../model/role_tree.ts"
import { headerClass, metaKey } from "./from_pandoc.ts"
import { alignment, placeCells, runs, shared } from "./table.ts"

/**
 * What a handler that writes a document node works with.
 *
 * @since 0.13.0
 * @category models
 */
export interface ToPandocState {
  /** Write a node's children as blocks; inline content is put in a paragraph. */
  readonly blocks: (node: Node<any, any>) => ReadonlyArray<Block>
  /** Write a node's inline content. */
  readonly inlines: (node: Node<any, any>) => ReadonlyArray<Inline>
  /** Run a function whose failures are at a path below the node being written, such as `["content", 0]`. */
  readonly at: <A>(path: ReadonlyArray<string | number>, f: () => A) => A
  /** Fail the encode, at the path of the node being written. */
  readonly fail: (message: string) => never
}

type Written = Block | Inline

/**
 * Handlers that write document nodes and marks as nodes of an
 * effect-document, by the name of their type. Inline content written for
 * a block goes in a paragraph.
 *
 * @since 0.13.0
 * @category models
 */
export interface ToPandocHandlers<Sc extends AnySchema = AnySchema> {
  readonly nodes?: {
    readonly [N in NodeNames<Sc>]?: (
      node: Node<Sc, N>,
      state: ToPandocState
    ) => Block | Inline | ReadonlyArray<Block | Inline>
  }
  readonly marks?: {
    /** Writes a mark around the content that has it. */
    readonly [M in MarkNames<Sc>]?: (mark: Mark<Sc, M>, children: ReadonlyArray<Inline>, state: ToPandocState) => Inline
  }
}

const isInline = (node: Written): node is Inline =>
  Option.exists(featureOfTag(node._tag), (feature) => feature.startsWith("inline."))

const isMath = Schema.is(MathNode)

// Each space is a `Space`, so that lines can break there.
const words = (text: string): ReadonlyArray<Inline> =>
  text
    .split(/( )/)
    .filter((part) => part !== "")
    .map((part) => (part === " " ? new Space() : new Str({ text: part })))

const idOf = (node: Node<any, any>): Option.Option<string> =>
  Option.liftPredicate(node.attrs.id, Predicate.isString).pipe(Option.filter((id) => id !== ""))

const idAttr = (node: Node<any, any>): Option.Option<Attributes> =>
  Option.map(idOf(node), (id) => Attributes.make({ id: Option.some(id) }))

// Items of a tight list hold `Plain` text, where paragraphs have space around them.
const tighten = (blocks: ReadonlyArray<Block>): ReadonlyArray<Block> =>
  blocks.map((block) => (Predicate.isTagged(block, "Para") ? new Plain({ content: block.content }) : block))

const checkItem = (blocks: ReadonlyArray<Block>, isChecked: boolean): ReadonlyArray<Block> => {
  const box = new Str({ text: isChecked ? "☒" : "☐" })
  const [first, ...rest] = blocks
  if (!Predicate.isTagged(first, "Para")) return [new Para({ content: [box] }), ...blocks]
  const space = Array.isReadonlyArrayNonEmpty(first.content) ? [new Space()] : []
  return [new Para({ content: [box, ...space, ...first.content] }), ...rest]
}

const writeItems = (list: Node<any, any>, state: ToPandocState): ReadonlyArray<ReadonlyArray<Block>> =>
  list.children.map((item, index) =>
    state.at(["content", index], () => {
      const blocks = state.blocks(item)
      const checked = Option.match(Role.get(item, Role.taskItem), {
        onNone: () => blocks,
        onSome: ({ isChecked }) => checkItem(blocks, isChecked)
      })
      return isTightList(list) ? tighten(checked) : checked
    })
  )

const cellContent = (cell: Node<any, any>, state: ToPandocState): ReadonlyArray<Block> => {
  const blocks = state.blocks(cell)
  const [first] = blocks
  if (blocks.length !== 1 || !Predicate.isTagged(first, "Para")) return blocks
  return Array.isReadonlyArrayNonEmpty(first.content) ? [new Plain({ content: first.content })] : []
}

const cellSpan = ({ attrs }: Node<any, any>) => ({
  colspan: Number(attrs.colspan ?? 1),
  rowspan: Number(attrs.rowspan ?? 1)
})

const isHeaderCell = (cell: Node<any, any>): boolean => Role.plays(cell, Role.tableHeader)

const writeTable = (table: Node<any, any>, state: ToPandocState): Table => {
  const rows = table.children
  const placed = placeCells(rows.map((row) => row.children.map(cellSpan)))
  // The head is the rows of header cells the table starts with, up to one that no cell reaches out of.
  const headerRows = Array.takeWhile(rows, (row) => row.childCount > 0 && row.children.every(isHeaderCell)).length
  const headRows = Option.match(
    Array.findLastIndex(placed.slice(0, headerRows), ({ reach }) => reach === 0),
    { onNone: () => 0, onSome: (index) => index + 1 }
  )
  const columns = placed.map(({ starts }) => starts)
  const aligns = shared(
    Array.zip(rows, columns).flatMap(([row, starts]) =>
      Array.zip(starts, row.children).map(([column, cell]) => [column, alignment(cell.attrs.align)] as const)
    )
  )
  const width = Math.max(
    0,
    ...Array.zip(rows, columns).flatMap(([row, starts]) =>
      Array.zipWith(starts, row.children, (start, cell) => start + cellSpan(cell).colspan)
    )
  )
  const written = Array.zip(rows, columns).map(([row, starts], rowIndex) =>
    TableRow.make({
      cells: Array.zip(row.children, starts).map(([cell, column], index) => {
        const { colspan, rowspan } = cellSpan(cell)
        return new TableCell({
          attr:
            rowIndex >= headRows && isHeaderCell(cell)
              ? Option.some(Attributes.make({ classes: Option.some([headerClass]) }))
              : Option.none(),
          align: Option.isNone(HashMap.get(aligns, column)) ? alignment(cell.attrs.align) : Option.none(),
          rowSpan: Option.liftPredicate(rowspan, (span) => span > 1),
          colSpan: Option.liftPredicate(colspan, (span) => span > 1),
          content: state.at(["content", rowIndex, "content", index], () => cellContent(cell, state))
        })
      })
    })
  )
  return new Table({
    attr: idAttr(table),
    colSpecs: Array.makeBy(
      width,
      (column) => new ColSpec({ align: Option.flatten(HashMap.get(aligns, column)) })
    ).slice(0, width),
    head: written.slice(0, headRows),
    body: written.slice(headRows),
    foot: []
  })
}

interface NodeWriter {
  readonly role: Role.Any
  readonly write: (node: Node<any, any>, view: any, state: ToPandocState) => Written | ReadonlyArray<Written>
}

const writer = <R extends Role.Any>(
  role: R,
  write: (node: Node<any, any>, view: Role.ViewOf<R>, state: ToPandocState) => Written | ReadonlyArray<Written>
): NodeWriter => ({ role, write })

const nodeWriters: ReadonlyArray<NodeWriter> = [
  writer(Role.paragraph, (node, _, state) => new Para({ content: state.inlines(node) })),
  writer(
    Role.heading,
    (node, { level }, state) =>
      new Header({ level: Math.min(Math.max(level, 1), 6), attr: idAttr(node), content: state.inlines(node) })
  ),
  writer(Role.blockquote, (node, _, state) => new BlockQuote({ content: state.blocks(node) })),
  writer(Role.codeBlock, (node, { language }) => {
    const { lang, meta } = codeInfo(node, language)
    const attr = Attributes.make({
      id: idOf(node),
      data: meta === "" ? Option.none() : Option.some({ [metaKey]: meta })
    })
    return new CodeBlock({
      text: node.textContent,
      language: lang === "" ? Option.none() : Option.some(lang),
      attr: Option.liftPredicate(attr, ({ data, id }) => Option.isSome(id) || Option.isSome(data))
    })
  }),
  writer(Role.horizontalRule, () => new HorizontalRule()),
  writer(
    Role.image,
    (_, { alt, src, title }) => new Image({ alt: words(Option.getOrElse(alt, () => "")), target: { url: src, title } })
  ),
  writer(Role.hardBreak, () => new LineBreak()),
  writer(Role.bulletList, (node, _, state) => new BulletList({ items: writeItems(node, state) })),
  writer(
    Role.orderedList,
    (node, { start }, state) => new OrderedList({ start: Option.some(start), items: writeItems(node, state) })
  ),
  writer(Role.mention, (_, { label }) => words(label)),
  writer(
    Role.link,
    (_, { href, title }) =>
      new Link({ content: words(Option.getOrElse(title, () => href)), target: { url: href, title: Option.none() } })
  ),
  writer(Role.table, (node, _, state) => writeTable(node, state))
]

const maths = (display: "display" | "inline") => (node: Node<any, any>, state: ToPandocState) =>
  isMath(node.attrs.math)
    ? new Maths({ mathType: display, text: toTex(node.attrs.math) })
    : state.fail(`A ${node.type.name} node needs maths`)

const namedWriters: Record.ReadonlyRecord<string, (node: Node<any, any>, state: ToPandocState) => Written> = {
  math_inline: maths("inline"),
  math_block: maths("display")
}

interface MarkWriter {
  readonly role: Role.Any
  readonly write: (mark: Mark<any, any>, content: ReadonlyArray<Inline>) => Inline
}

const markWriters: ReadonlyArray<MarkWriter> = [
  { role: Role.emphasis, write: (_, content) => new Emph({ content }) },
  { role: Role.strong, write: (_, content) => new Strong({ content }) },
  { role: Role.strikethrough, write: (_, content) => new Strikeout({ content }) },
  {
    role: Role.link,
    write: (mark, content) =>
      new Link({
        content,
        target: Option.match(Role.get(mark, Role.link), {
          onNone: () => ({ url: "", title: Option.none() }),
          onSome: ({ href, title }) => ({ url: href, title })
        })
      })
  }
]

// The first definition of each footnote, by its label.
const footnotesIn = (doc: Node<any, any>): HashMap.HashMap<string, Node<any, any>> =>
  HashMap.fromIterable(
    Array.reverse(Role.find(doc, Role.footnoteDefinition)).flatMap(({ carrier, view }) =>
      carrier instanceof Node ? [[view.label, carrier] as const] : []
    )
  )

/**
 * Write a document as an effect-document. Throws a `TreeError`.
 *
 * @internal
 */
export const toPandoc = (doc: Node<any>, overrides: ToPandocHandlers<any>, walk: Walk): Document => {
  const footnotes = footnotesIn(doc)

  const isCode = (mark: Mark<any, any>): boolean =>
    Role.plays(mark, Role.code) && !Record.has(overrides.marks ?? {}, mark.type.name)

  const onlyInline = (written: ReadonlyArray<Written>): ReadonlyArray<Inline> =>
    written.every(isInline) ? written : walk.fail("A block can't go among inline content")

  const makeState = (isInNote: boolean): ToPandocState => {
    // Pandoc holds a footnote where it is referred to. One in another could go round in circles.
    const writeNote = (label: string): Written | ReadonlyArray<Written> => {
      return Option.match(HashMap.get(footnotes, label), {
        onNone: () => words(`[^${label}]`),
        onSome: (definition) =>
          isInNote
            ? walk.fail("A footnote can't refer to another")
            : new Note({ content: makeState(true).blocks(definition) })
      })
    }

    const writeDefault = (node: Node<any, any>): Option.Option<Written | ReadonlyArray<Written>> => {
      if (Option.isSome(Role.get(node, Role.footnoteDefinition))) return Option.some([])
      return Option.map(Role.get(node, Role.footnoteReference), ({ label }) => writeNote(label)).pipe(
        Option.orElse(() => Option.map(Record.get(namedWriters, node.type.name), (write) => write(node, state))),
        Option.orElse(() =>
          Option.flatMap(byRole(nodeWriters, node), ({ role, write }) =>
            Option.map(Role.get(node, role), (view) => write(node, view, state))
          )
        )
      )
    }

    const writeNode = (node: Node<any, any>): ReadonlyArray<Written> => {
      if (node.isText) {
        return node.marks.some(isCode) ? [new Code({ text: node.textContent })] : words(node.textContent)
      }
      const written = Option.match(Record.get<string, any>(overrides.nodes ?? {}, node.type.name), {
        onNone: () =>
          Array.ensure(
            Option.getOrElse(writeDefault(node), () => walk.fail(`There is no handler for ${node.type.name} nodes`))
          ),
        onSome: (write): ReadonlyArray<Written> => Array.ensure(write(node, state))
      })
      return node.isInline
        ? written
        : runs(written, (left, right) => isInline(left) && isInline(right)).flatMap((group) =>
            group.every(isInline) ? [new Para({ content: group })] : group
          )
    }

    const writeMark = (mark: Mark<any, any>, children: Array<Written>): Written => {
      const content = onlyInline(children)
      const override = Record.get<string, any>(overrides.marks ?? {}, mark.type.name)
      if (Option.isSome(override)) return override.value(mark, content, state)
      return Option.match(byRole(markWriters, mark), {
        onNone: () => walk.fail(`There is no handler for ${mark.type.name} marks`),
        onSome: ({ write }) => write(mark, content)
      })
    }

    const children = (node: Node<any, any>) =>
      writeInlines(node, { node: writeNode, mark: writeMark, isOnNode: isCode }, walk)

    const state: ToPandocState = {
      inlines: (node) => onlyInline(children(node)),
      blocks: (node) => {
        if (!node.inlineContent) return children(node).filter((written) => !isInline(written))
        return node.childCount > 0 ? [new Para({ content: state.inlines(node) })] : []
      },
      at: (path, transform) => walk.at(path, transform),
      fail: (message) => walk.fail(message)
    }
    return state
  }

  return walk.at([], () => new Document({ meta: {}, blocks: makeState(false).blocks(doc) }))
}
