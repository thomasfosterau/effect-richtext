import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import type { Walk } from "../internal/tree.ts"
import { type AnySchema, type Mark, type MarkNames, type Node, type NodeNames, Role } from "../Model.ts"
import type { Content, Custom, Phrasing, Root } from "./nodes.ts"

/**
 * What a handler that writes a document node works with.
 *
 * @since 0.12.0
 * @category models
 */
export interface ToMdastState {
  /** Write a node's children. */
  readonly children: (node: Node<any, any>) => Array<any>
  /** Fail the encode, at the path of the node being written. */
  readonly fail: (message: string) => never
}

/**
 * Handlers that write document nodes and marks as mdast, by the name of
 * their type.
 *
 * @since 0.12.0
 * @category models
 */
export interface ToMdastHandlers<Sc extends AnySchema = AnySchema> {
  readonly nodes?: {
    readonly [N in NodeNames<Sc>]?: (
      node: Node<Sc, N>,
      state: ToMdastState
    ) => Content | Custom | ReadonlyArray<Content | Custom>
  }
  readonly marks?: {
    /** Writes a mark around the content that has it. */
    readonly [M in MarkNames<Sc>]?: (
      mark: Mark<Sc, M>,
      children: Array<Phrasing>,
      state: ToMdastState
    ) => Content | Custom
  }
}

type Written = Content | Custom

const titled = (title: Option.Option<string>): { title?: string } =>
  Option.match(title, { onNone: () => ({}), onSome: (value) => ({ title: value }) })

interface RoleWriter {
  readonly role: Role.Any
  readonly write: (node: Node<any, any>, view: any, state: ToMdastState) => Written | ReadonlyArray<Written>
}

const writer = <R extends Role.Any>(
  role: R,
  write: (node: Node<any, any>, view: Role.ViewOf<R>, state: ToMdastState) => Written | ReadonlyArray<Written>
): RoleWriter => ({ role, write })

// Lists without the attribute are tight, as a list in an editor looks.
const isTight = (list: Node<any, any>): boolean => list.attrs.tight !== false

const writeItems = (list: Node<any, any>, state: ToMdastState) => {
  const spread = !isTight(list)
  const children = state.children(list)
  children.forEach((item) => {
    if (item.type === "listItem") item.spread = spread && item.children.length > 1
  })
  return { spread, children }
}

const cellContent = (cell: Node<any, any>, state: ToMdastState): Array<Phrasing> => {
  if (cell.attrs.colspan > 1 || cell.attrs.rowspan > 1) return state.fail("mdast tables can't have merged cells")
  if (cell.inlineContent) return state.children(cell)
  if (cell.childCount > 1) return state.fail("An mdast table cell can't hold more than one block")
  return Option.match(cell.firstChild, {
    onNone: () => [],
    onSome: (block) =>
      block.isTextblock && !Role.plays(block, Role.codeBlock)
        ? state.children(block)
        : state.fail(`An mdast table cell can't hold a ${block.type.name}`)
  })
}

const isAlign = S.is(S.Literals(["left", "center", "right"]))

const cellWriter: RoleWriter["write"] = (cell, _view, state) => ({
  type: "tableCell",
  children: cellContent(cell, state)
})

const footnote = (label: string) => ({ identifier: label.toLowerCase(), label })

const codeOf = (node: Node<any, any>, language: Option.Option<string>) => {
  // `/Markdown`'s code blocks keep the whole info string.
  const info = Predicate.isString(node.attrs.params) ? node.attrs.params.trim() : Option.getOrElse(language, () => "")
  const [lang, meta] = [/^\S*/.exec(info)?.[0] ?? "", info.replace(/^\S*\s*/, "")]
  return { ...(lang && { lang }), ...(meta && { meta }) }
}

const nodeWriters: ReadonlyArray<RoleWriter> = [
  writer(Role.paragraph, (node, _, state) => ({ type: "paragraph", children: state.children(node) })),
  writer(Role.heading, (node, { level }, state) => ({
    type: "heading",
    depth: Math.min(Math.max(level, 1), 6),
    children: state.children(node)
  })),
  writer(Role.blockquote, (node, _, state) => ({ type: "blockquote", children: state.children(node) })),
  writer(Role.codeBlock, (node, { language }) => ({
    type: "code",
    ...codeOf(node, language),
    value: node.textContent
  })),
  writer(Role.horizontalRule, () => ({ type: "thematicBreak" })),
  writer(Role.image, (_, { alt, src, title }) => ({
    type: "image",
    url: src,
    alt: Option.getOrElse(alt, () => ""),
    ...titled(title)
  })),
  writer(Role.hardBreak, () => ({ type: "break" })),
  writer(Role.bulletList, (node, _, state) => ({ type: "list", ordered: false, ...writeItems(node, state) })),
  writer(Role.orderedList, (node, { start }, state) => ({
    type: "list",
    ordered: true,
    start,
    ...writeItems(node, state)
  })),
  writer(Role.taskItem, (node, { isChecked }, state) => ({
    type: "listItem",
    checked: isChecked,
    children: state.children(node)
  })),
  writer(Role.listItem, (node, _, state) => ({ type: "listItem", children: state.children(node) })),
  writer(Role.mention, (_, { label }) => ({ type: "text", value: label })),
  writer(Role.link, (_, { href, title }) => ({
    type: "link",
    url: href,
    children: [{ type: "text", value: Option.getOrElse(title, () => href) }]
  })),
  writer(Role.footnoteReference, (_, { label }) => ({ type: "footnoteReference", ...footnote(label) })),
  writer(Role.footnoteDefinition, (node, { label }, state) => ({
    type: "footnoteDefinition",
    ...footnote(label),
    children: state.children(node)
  })),
  writer(Role.table, (node, _, state) => ({
    type: "table",
    align: Option.match(node.firstChild, {
      onNone: () => [],
      onSome: (row) => row.children.map(({ attrs }) => (isAlign(attrs.align) ? attrs.align : null))
    }),
    children: state.children(node)
  })),
  writer(Role.tableRow, (node, _, state) => ({ type: "tableRow", children: state.children(node) })),
  writer(Role.tableHeader, cellWriter),
  writer(Role.tableCell, cellWriter)
]

interface MarkWriter {
  readonly role: Role.Any
  readonly write: (mark: Mark<any, any>, children: Array<Phrasing>) => Written
}

const markWriters: ReadonlyArray<MarkWriter> = [
  { role: Role.emphasis, write: (_, children) => ({ type: "emphasis", children }) },
  { role: Role.strong, write: (_, children) => ({ type: "strong", children }) },
  { role: Role.strikethrough, write: (_, children) => ({ type: "delete", children }) },
  {
    role: Role.link,
    write: (mark, children) =>
      Option.match(Role.get(mark, Role.link), {
        onNone: () => ({ type: "link", url: "", children }),
        onSome: ({ href, title }) => ({ type: "link", url: href, ...titled(title), children })
      })
  }
]

// The entry for the first role a type plays that has one.
const byRole = <A extends { readonly role: Role.Any }>(
  entries: ReadonlyArray<A>,
  { type }: Node<any, any> | Mark<any, any>
): Option.Option<A> =>
  Arr.findFirst(Rec.keys(type.roles), (id) => Arr.findFirst(entries, (entry) => entry.role.id === id))

/** An inline node, with the marks not yet written around it. */
interface Inline {
  readonly node: Node<any, any>
  readonly index: number
  readonly marks: ReadonlyArray<Mark<any, any>>
}

// How many of the nodes from the first have a mark.
const runLength = (items: ReadonlyArray<Inline>, mark: Mark<any, any>): number => {
  const end = items.findIndex(({ marks }) => !mark.isInSet(marks))
  return end < 0 ? items.length : end
}

/**
 * Write a document as an mdast tree. Throws a `TreeError`.
 *
 * @internal
 */
export const toMdast = (doc: Node<any>, overrides: ToMdastHandlers<any>, walk: Walk): Root => {
  const isCode = (mark: Mark<any, any>): boolean =>
    Role.plays(mark, Role.code) && !Rec.has(overrides.marks ?? {}, mark.type.name)

  const writeNode = (node: Node<any, any>): ReadonlyArray<Written> => {
    if (node.isText) return [{ type: node.marks.some(isCode) ? "inlineCode" : "text", value: node.textContent }]
    const override = Rec.get<string, any>(overrides.nodes ?? {}, node.type.name)
    if (Option.isSome(override)) return Arr.ensure(override.value(node, state))
    return Option.match(
      Option.flatMap(byRole(nodeWriters, node), ({ role, write }) =>
        Option.map(Role.get(node, role), (view) => write(node, view, state))
      ),
      { onNone: () => walk.fail(`There is no handler for ${node.type.name} nodes`), onSome: Arr.ensure }
    )
  }

  const writeMark = (mark: Mark<any, any>, children: Array<any>): Written => {
    const override = Rec.get<string, any>(overrides.marks ?? {}, mark.type.name)
    if (Option.isSome(override)) return override.value(mark, children, state)
    return Option.match(byRole(markWriters, mark), {
      onNone: () => walk.fail(`There is no handler for ${mark.type.name} marks`),
      onSome: ({ write }) => write(mark, children)
    })
  }

  // Marks are sets on each node; in the tree they nest. The mark that
  // reaches furthest goes around the others, so that it is written once.
  const writeInline = (items: ReadonlyArray<Inline>): Array<Written> =>
    Arr.unfold(items, (rest) =>
      Arr.isReadonlyArrayNonEmpty(rest) ? Option.some(writeFirst(rest)) : Option.none()
    ).flat()

  // What the first node, and those that share its outer mark, become; and the nodes left.
  const writeFirst = (
    items: Arr.NonEmptyReadonlyArray<Inline>
  ): readonly [ReadonlyArray<Written>, ReadonlyArray<Inline>] => {
    const [first] = items
    const runs = first.marks.map((mark) => ({ mark, length: runLength(items, mark) }))
    const [longest] = Arr.sortWith(runs, ({ length }) => -length, Order.Number)
    if (!longest) return [walk.at(["content", first.index], () => writeNode(first.node)), items.slice(1)]
    const { length, mark } = longest
    const inner = items
      .slice(0, length)
      .map(({ index, marks, node }) => ({ index, node, marks: mark.removeFromSet(marks) }))
    return [[walk.at(["content", first.index], () => writeMark(mark, writeInline(inner)))], items.slice(length)]
  }

  const state: ToMdastState = {
    children: (node) =>
      writeInline(
        node.children.map((child, index) => ({
          node: child,
          index,
          marks: child.marks.filter((mark) => !isCode(mark))
        }))
      ),
    fail: (message) => walk.fail(message)
  }
  return walk.at([], () => ({ type: "root", children: state.children(doc) }))
}
