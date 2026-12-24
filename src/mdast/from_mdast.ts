import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import type { Walk } from "../internal/tree.ts"
import { type AnySchema, type Attrs, Fragment, Mark, type Node, type NodeType, Role } from "../Model.ts"
import { markPlaying, nodePlaying } from "../model/playing.ts"
import {
  type Content,
  type Custom,
  type Definition,
  fields,
  type ImageReference,
  type LinkReference,
  type List,
  type Root,
  type TableCell
} from "./nodes.ts"

/**
 * A node, and which of its children is being read.
 *
 * @since 0.12.0
 * @category models
 */
export interface MdastParent {
  readonly node: { readonly children?: unknown }
  readonly index: number
}

/**
 * What a handler that reads an mdast node works with.
 *
 * @since 0.12.0
 * @category models
 */
export interface FromMdastState<Sc extends AnySchema = AnySchema> {
  readonly schema: Sc
  /** The marks of the content being read. Inline nodes a handler makes should carry them. */
  readonly marks: ReadonlyArray<Mark<any, any>>
  /** The nodes around the one being read, outermost first. */
  readonly parents: ReadonlyArray<MdastParent>
  /** Read a node's `children`, adding a mark to them if one is given. */
  readonly children: (parent: { readonly children?: unknown }, mark?: Mark<any, any>) => ReadonlyArray<Node<any, any>>
  /** Make a node, adding what its content expression requires. Fails when the content doesn't fit. */
  readonly node: (
    type: NodeType<any, any>,
    attrs?: Attrs,
    content?: ReadonlyArray<Node<any, any>>
  ) => ReadonlyArray<Node<any, any>>
  /** Text with the current marks; nothing when it is empty. */
  readonly text: (value: string) => ReadonlyArray<Node<any, any>>
  /** The definition a link or image reference names. */
  readonly definition: (identifier: string) => Option.Option<Definition>
  /** Fail the decode, at the path of the node being read. */
  readonly fail: (message: string) => never
}

/**
 * Reads an mdast node as nodes of the document schema.
 *
 * @since 0.12.0
 * @category models
 */
export type FromMdastHandler<N, Sc extends AnySchema = AnySchema> = (
  node: N,
  state: FromMdastState<Sc>
) => ReadonlyArray<Node<any, any>>

/**
 * Handlers that read mdast nodes, by their type.
 *
 * @since 0.12.0
 * @category models
 */
export interface FromMdastHandlers<Sc extends AnySchema = AnySchema> {
  /** For the nodes of CommonMark and GitHub Flavored Markdown. */
  readonly nodes?: {
    readonly [T in Content["type"]]?: FromMdastHandler<Extract<Content, { type: T }>, Sc>
  }
  /** For nodes of any other type, whose fields aren't checked. */
  readonly custom?: { readonly [type: string]: FromMdastHandler<any, Sc> }
}

const withRole = <R extends Role.Any>(
  state: FromMdastState,
  role: R,
  view: Role.ViewOf<R>,
  content?: (type: NodeType<any, any>) => ReadonlyArray<Node<any, any>>,
  extra: Attrs = {}
): ReadonlyArray<Node<any, any>> =>
  Option.match(nodePlaying(state.schema, role, view), {
    onNone: () => state.fail(`No node type of the schema plays the role ${role.id}`),
    onSome: ({ attrs, type }) =>
      state.node(
        type,
        // Attributes a role's view leaves out, for the types that have them.
        { ...attrs, ...Rec.filter(extra, (_, name) => Rec.has(type.attrs, name)) },
        content?.(type)
      )
  })

const marked = <R extends Role.Any>(
  state: FromMdastState,
  role: R,
  view: Role.ViewOf<R>,
  node: { readonly children?: unknown }
): ReadonlyArray<Node<any, any>> => state.children(node, markWithRole(state, role, view))

const markWithRole = <R extends Role.Any>(state: FromMdastState, role: R, view: Role.ViewOf<R>): Mark<any, any> =>
  Option.match(markPlaying(state.schema, role, view), {
    onNone: () => state.fail(`No mark type of the schema plays the role ${role.id}`),
    onSome: ({ attrs, type }) => type.createUnsafe(attrs)
  })

// A line ending within a paragraph is a space, as `/Markdown` reads it.
const unwrapLines = (text: string): string => text.replace(/[ \t]*(?:\r\n|\r|\n)[ \t]*/g, " ")

const present = (text: string | null | undefined): Option.Option<string> =>
  Option.filter(Option.fromNullishOr(text), (value) => value !== "")

const imageView = (image: {
  readonly alt?: string | null | undefined
  readonly title?: string | null | undefined
  readonly url: string
}) => ({
  src: image.url,
  alt: present(image.alt),
  title: present(image.title)
})

// Inline content in a cell that holds blocks goes in its first textblock.
const cellContent = (
  state: FromMdastState,
  type: NodeType<any, any>,
  content: ReadonlyArray<Node<any, any>>
): ReadonlyArray<Node<any, any>> =>
  type.inlineContent
    ? content
    : Option.match(
        Option.filter(type.contentMatch.defaultType, (child) => child.isTextblock),
        {
          onNone: () => content,
          onSome: (textblock) => state.node(textblock, {}, content)
        }
      )

const isTight = (list: List): boolean => list.spread !== true && list.children.every((item) => item.spread !== true)

// A cell doesn't say whether it is a header, or how it is aligned: its table does.
const cellHandler: FromMdastHandler<TableCell> = (cell, state) => {
  const column = Option.map(Arr.last(state.parents), ({ index }) => index)
  const table = Arr.get(state.parents, state.parents.length - 2)
  const isHeader = Option.exists(table, ({ index }) => index === 0)
  const align = Option.gen(function* () {
    const { node } = yield* table
    const aligns = Predicate.hasProperty(node, "align") && Array.isArray(node.align) ? node.align : []
    return yield* Arr.get(aligns, yield* column)
  })
  return withRole(
    state,
    isHeader ? Role.tableHeader : Role.tableCell,
    { colspan: 1, rowspan: 1, colwidth: Option.none() },
    (type) => cellContent(state, type, state.children(cell)),
    Option.match(align, { onNone: () => ({}), onSome: (value) => ({ align: value }) })
  )
}

// A reference to a definition that isn't there is the text it was written as.
const undefinedReference = (
  state: FromMdastState,
  reference: LinkReference | ImageReference,
  open: string,
  content: ReadonlyArray<Node<any, any>>
): ReadonlyArray<Node<any, any>> => {
  const label = reference.label ?? reference.identifier
  const suffix = { shortcut: "", collapsed: "[]", full: `[${label}]` }[reference.referenceType] ?? ""
  return [...state.text(open), ...content, ...state.text(`]${suffix}`)]
}

type Handlers<Sc extends AnySchema> = Rec.ReadonlyRecord<string, FromMdastHandler<any, Sc>>

type DefaultHandlers = {
  readonly [T in Exclude<Content["type"], "html" | "yaml">]: FromMdastHandler<Extract<Content, { type: T }>>
}

const handlers: DefaultHandlers = {
  paragraph: (node, state) => withRole(state, Role.paragraph, {}, () => state.children(node)),
  heading: (node, state) => withRole(state, Role.heading, { level: node.depth }, () => state.children(node)),
  thematicBreak: (_, state) => withRole(state, Role.horizontalRule, {}),
  blockquote: (node, state) => withRole(state, Role.blockquote, {}, () => state.children(node)),
  list: (node, state) => {
    const content = () => state.children(node)
    const tight = { tight: isTight(node) }
    return node.ordered === true
      ? withRole(state, Role.orderedList, { start: node.start ?? 1 }, content, tight)
      : withRole(state, Role.bulletList, {}, content, tight)
  },
  listItem: (node, state) =>
    Predicate.isBoolean(node.checked)
      ? withRole(state, Role.taskItem, { isChecked: node.checked }, () => state.children(node))
      : withRole(state, Role.listItem, {}, () => state.children(node)),
  code: (node, state) =>
    withRole(state, Role.codeBlock, { language: present(node.lang) }, () => state.text(node.value), {
      params: Arr.getSomes([present(node.lang), present(node.meta)]).join(" ")
    }),
  definition: () => [],
  footnoteDefinition: (node, state) =>
    withRole(state, Role.footnoteDefinition, { label: node.label ?? node.identifier }, () => state.children(node)),
  table: (node, state) => withRole(state, Role.table, {}, () => state.children(node)),
  tableRow: (node, state) => withRole(state, Role.tableRow, {}, () => state.children(node)),
  tableCell: cellHandler,
  text: (node, state) => state.text(unwrapLines(node.value)),
  emphasis: (node, state) => marked(state, Role.emphasis, {}, node),
  strong: (node, state) => marked(state, Role.strong, {}, node),
  delete: (node, state) => marked(state, Role.strikethrough, {}, node),
  inlineCode: (node, state) => marked(state, Role.code, {}, { children: [{ type: "text", value: node.value }] }),
  break: (_, state) => withRole(state, Role.hardBreak, {}),
  link: (node, state) => marked(state, Role.link, { href: node.url, title: present(node.title) }, node),
  image: (node, state) => withRole(state, Role.image, imageView(node)),
  linkReference: (node, state) =>
    Option.match(state.definition(node.identifier), {
      onNone: () => undefinedReference(state, node, "[", state.children(node)),
      onSome: ({ title, url }) => marked(state, Role.link, { href: url, title: present(title) }, node)
    }),
  imageReference: (node, state) =>
    Option.match(state.definition(node.identifier), {
      onNone: () => undefinedReference(state, node, "![", state.text(node.alt ?? "")),
      onSome: ({ title, url }) => withRole(state, Role.image, imageView({ url, title, alt: node.alt }))
    }),
  footnoteReference: (node, state) => withRole(state, Role.footnoteReference, { label: node.label ?? node.identifier })
}

const defaults: Handlers<AnySchema> = handlers

// Identifiers are matched as Markdown matches labels: without regard to case or runs of whitespace.
const normalized = (identifier: string): string => identifier.trim().replace(/\s+/g, " ").toLowerCase().toUpperCase()

const isTree = S.is(S.Struct({ type: S.String }))
const isDefinition = (node: Custom): node is Custom & Definition => S.is(fields.definition)(node)
const childrenOf = (node: unknown): ReadonlyArray<unknown> =>
  Predicate.hasProperty(node, "children") && Array.isArray(node.children) ? node.children : []

const definitionsIn = (node: unknown): ReadonlyArray<Definition> => [
  ...(isTree(node) && node.type === "definition" && isDefinition(node) ? [node] : []),
  ...childrenOf(node).flatMap(definitionsIn)
]

/**
 * Read an mdast tree as a document. Throws a `TreeError`.
 *
 * @internal
 */
export const fromMdast = <Sc extends AnySchema>(
  schema: Sc,
  root: Root,
  overrides: FromMdastHandlers<Sc>,
  walk: Walk
): Node<Sc> => {
  // The first definition of each identifier counts, wherever it is.
  const definitions = Rec.fromEntries(
    Arr.reverse(definitionsIn(root)).map((node) => [normalized(node.identifier), node])
  )
  const custom: Handlers<Sc> = { ...overrides.custom, ...overrides.nodes }
  const makeState = (marks: ReadonlyArray<Mark<any, any>>, parents: ReadonlyArray<MdastParent>): FromMdastState<Sc> => {
    const state: FromMdastState<Sc> = {
      schema,
      marks,
      parents,
      children: (parent, mark) => {
        const inner = mark ? mark.addToSet(marks) : marks
        return childrenOf(parent).flatMap((child, index) =>
          walk.at(["children", index], () => visit(child, makeState(inner, [...parents, { node: parent, index }])))
        )
      },
      node: (type, attrs, content = []) =>
        Option.match(type.createAndFillOption(attrs, content, type.isInline ? marks : Mark.none), {
          onNone: () => walk.fail(`Content doesn't fit in a ${type.name} node`),
          onSome: (node) => [node]
        }),
      text: (value) => (value === "" ? [] : [schema.textUnsafe(value, marks)]),
      definition: (identifier) => Rec.get(definitions, normalized(identifier)),
      fail: (message) => walk.fail(message)
    }
    return state
  }
  const visit = (node: unknown, state: FromMdastState<Sc>): ReadonlyArray<Node<any, any>> => {
    if (!isTree(node)) return walk.fail("Expected a node with a type")
    const known = Rec.get<string, S.Top>(fields, node.type)
    if (Option.exists(known, (check) => !S.is(check)(node))) return walk.fail(`Invalid ${node.type} node`)
    const handler = Option.orElse(Rec.get(custom, node.type), () => Rec.get(defaults, node.type))
    return Option.match(handler, {
      onNone: () => walk.fail(`There is no handler for ${node.type} nodes`),
      onSome: (read) => read(node, state)
    })
  }
  return walk.at([], () => {
    if (!S.is(fields.root)(root)) return walk.fail("Invalid root node")
    const content = makeState(Mark.none, []).children(root)
    const doc: Node<any> = Option.getOrElse(
      schema.topNodeType.createAndFillOption(undefined, Fragment.fromArray(content)),
      () => walk.fail(`Content doesn't fit in a ${schema.topNodeType.name} node`)
    )
    doc.checkUnsafe()
    return doc
  })
}
