/**
 * GitHub Flavored Markdown: a parser and a serializer for strikethrough,
 * tables, task list items, autolink literals and footnotes, on any
 * schema whose types play the matching roles.
 *
 * @since 0.11.0
 */
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import type { Token } from "markdown-it"
import { type AnySchema, type Attrs, type Node, type NodeType, Role } from "../Model.ts"
import { MarkdownError } from "./errors.ts"
import { defaultMarkdownParser, MarkdownParser, type MarkdownParserOptions, type ParseSpec } from "./from_markdown.ts"
import { type GfmSchema, gfmSchema, isColumnAlignment } from "./gfm_schema.ts"
import { gfmTokenizer } from "./gfm_tokenizer.ts"
import {
  defaultMarkdownSerializer,
  defaultRoleSerializers,
  MarkdownSerializer,
  MarkdownSerializerState,
  markRole,
  nodeRole,
  type RoleSerializers
} from "./to_markdown.ts"

// -----------------------------------------------------------------------------
// Parsing
// -----------------------------------------------------------------------------

/**
 * Options for `gfmParser`.
 *
 * @since 0.11.0
 * @category parsing
 */
export interface GfmParserOptions extends MarkdownParserOptions {
  /**
   * Read footnotes. Defaults to whether the schema has types playing
   * `Role.footnoteReference` and `Role.footnoteDefinition`.
   */
  readonly footnotes?: boolean

  /**
   * Token rules that replace the parser's own, for a schema that names or
   * shapes its CommonMark nodes differently: `/FlatList`'s
   * `listMarkdownTokens` reads lists, task items included, as flat lists.
   */
  readonly tokens?: Readonly<Record<string, ParseSpec>>
}

// The first node type of a schema that plays a role.
const nodeTypeFor = (schema: AnySchema, role: Role.Any): Option.Option<NodeType<any, any>> =>
  Arr.head(Role.typesOf(schema, role).nodes)

// A type's attributes for a role's view, through its binding's `set`.
const attrsFor = <R extends Role.Any>(type: NodeType<any, any>, role: R, view: Role.ViewOf<R>): Attrs =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(Rec.get(type.roles, role.id), (played) => played.set),
      (set) => set(view)
    ),
    (): Attrs => view
  )

const alignOf = (token: Token): Option.Option<"left" | "center" | "right"> =>
  Option.filter(
    Option.map(Option.fromNullishOr(/text-align:\s*(\w+)/.exec(String(token.attrGet("style") ?? ""))), (m) => m[1]),
    isColumnAlignment
  )

const cellSpec =
  (type: NodeType<any, any>, role: typeof Role.tableCell | typeof Role.tableHeader) =>
  (token: Token): Attrs => {
    const attrs = attrsFor(type, role, { colspan: 1, rowspan: 1, colwidth: Option.none() })
    const align = alignOf(token)
    return Rec.has(type.attrs, "align") && Option.isSome(align) ? { ...attrs, align: align.value } : attrs
  }

const metaString = (token: Token, key: string): string => {
  const value = token.meta?.[key]
  return P.isString(value) ? value : ""
}

const tableSpecs = (schema: AnySchema): Option.Option<Record<string, ParseSpec>> =>
  Option.map(
    Option.all({
      table: nodeTypeFor(schema, Role.table),
      row: nodeTypeFor(schema, Role.tableRow),
      header: nodeTypeFor(schema, Role.tableHeader),
      cell: nodeTypeFor(schema, Role.tableCell)
    }),
    ({ cell, header, row, table }) => ({
      table: { block: table.name },
      thead: { ignore: true },
      tbody: { ignore: true },
      tr: { block: row.name },
      th: { block: header.name, getAttrs: cellSpec(header, Role.tableHeader) },
      td: { block: cell.name, getAttrs: cellSpec(cell, Role.tableCell) }
    })
  )

const strikethroughSpecs = (schema: AnySchema): Option.Option<Record<string, ParseSpec>> =>
  Option.map(Arr.head(Role.typesOf(schema, Role.strikethrough).marks), (type) => ({ s: { mark: type.name } }))

const taskSpecs = (schema: AnySchema): Option.Option<Record<string, ParseSpec>> =>
  Option.map(nodeTypeFor(schema, Role.taskItem), (type) => ({
    task_item: {
      block: type.name,
      getAttrs: (token: Token) => attrsFor(type, Role.taskItem, { isChecked: token.meta?.checked === true })
    }
  }))

const footnoteSpecs = (schema: AnySchema): Option.Option<Record<string, ParseSpec>> =>
  Option.map(
    Option.all({
      reference: nodeTypeFor(schema, Role.footnoteReference),
      definition: nodeTypeFor(schema, Role.footnoteDefinition)
    }),
    ({ definition, reference }) => ({
      footnote_ref: {
        node: reference.name,
        getAttrs: (token: Token) => attrsFor(reference, Role.footnoteReference, { label: metaString(token, "label") })
      },
      footnote_definition: {
        block: definition.name,
        getAttrs: (token: Token) => attrsFor(definition, Role.footnoteDefinition, { label: metaString(token, "label") })
      }
    })
  )

/**
 * A parser for [GitHub Flavored Markdown](https://github.github.com/gfm/),
 * without raw HTML. CommonMark is read as `defaultMarkdownParser` reads
 * it, so the schema needs the Markdown schema's node and mark names.
 * The GFM extensions are read into the types that play their roles,
 * and left out (read as CommonMark) when no type does:
 *
 * - `~~strikethrough~~`: the first mark playing `Role.strikethrough`.
 * - Tables: the types playing `Role.table`, `Role.tableRow`,
 *   `Role.tableHeader` and `Role.tableCell` (such as `/Tables`'), each
 *   cell's content in a paragraph, and a column's alignment in its
 *   cells' `align` attribute where they have one.
 * - Task list items (`- [x] done`): the type playing `Role.taskItem`.
 * - Autolink literals (`www.example.com`, `https://…`, `a@b.org`): link
 *   marks, under the parser's URL policy.
 * - Footnotes (`[^1]` and `[^1]: …`): the types playing
 *   `Role.footnoteReference` and `Role.footnoteDefinition`. A
 *   definition stays where it is written.
 *
 * Known differences from the GFM spec: strikethrough needs two tildes
 * (`~one~` is text, and `~~~three~~~` is struck through between two
 * literal tildes), as in markdown-it; autolink literals are found by
 * linkify-it, which keeps the `&hl` of a trailing `&hl;` in the link and
 * allows `+` in an email address's domain; and a reference to an
 * undefined footnote is plain text, as GitHub renders it.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { gfmParser } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const doc = Effect.runSync(gfmParser().parse("- [x] ~~write~~ ship it"))
 * assert.strictEqual(doc.toString(), 'doc(bullet_list(task_item(paragraph(strikethrough("write"), " ship it"))))')
 * ```
 *
 * @since 0.11.0
 * @category parsing
 */
export function gfmParser(): MarkdownParser<GfmSchema>
/**
 * A GFM parser for another schema (see above).
 *
 * @since 0.11.0
 * @category parsing
 */
export function gfmParser<Sc extends AnySchema>(schema: Sc, options?: GfmParserOptions): MarkdownParser<Sc>
export function gfmParser(schema: AnySchema = gfmSchema, options: GfmParserOptions = {}): MarkdownParser {
  const tables = tableSpecs(schema)
  const strikethrough = strikethroughSpecs(schema)
  const tasks = taskSpecs(schema)
  const footnotes = Option.filter(footnoteSpecs(schema), () => options.footnotes ?? true)
  const tokenizer = gfmTokenizer({ footnotes: Option.isSome(footnotes), taskItems: Option.isSome(tasks) })
  if (Option.isNone(tables)) tokenizer.disable("table")
  if (Option.isNone(strikethrough)) tokenizer.disable("strikethrough")
  const tokens = {
    ...defaultMarkdownParser.tokens,
    ...Option.getOrElse(tables, () => ({})),
    ...Option.getOrElse(strikethrough, () => ({})),
    ...Option.getOrElse(tasks, () => ({})),
    ...Option.getOrElse(footnotes, () => ({})),
    ...options.tokens
  }
  return new MarkdownParser(schema, tokenizer, tokens, options.urlPolicy ? { urlPolicy: options.urlPolicy } : {})
}

// -----------------------------------------------------------------------------
// Serializing
// -----------------------------------------------------------------------------

/**
 * Options for `makeGfmSerializer`.
 *
 * @since 0.11.0
 * @category serializing
 */
export interface GfmSerializerOptions {
  /**
   * Writes a table that GFM's pipe syntax can't express: one with merged
   * cells, or a cell holding anything but a single line of inline
   * content. `reason` says what. By default the serializer throws a
   * `MarkdownError`; pass a function writing the table as HTML (for
   * example with `/Html`'s `toHTML`) to keep it.
   */
  readonly tableFallback?: (state: MarkdownSerializerState<any>, table: Node<any, any>, reason: string) => void
}

const failTable = (_state: MarkdownSerializerState<any>, _table: Node<any, any>, reason: string): never => {
  throw new MarkdownError({ message: "Table can't be written as GFM: " + reason })
}

// A cell's content as one line of GFM, or why it can't be one.
const cellText = (state: MarkdownSerializerState<any>, cell: Node<any, any>): Result.Result<string, string> => {
  if (cell.attrs.colspan > 1 || cell.attrs.rowspan > 1) return Result.fail("it has merged cells")
  if (cell.childCount > 1) return Result.fail("a cell holds more than one block")
  const child = cell.firstChild
  if (Option.isNone(child)) return Result.succeed("")
  if (!child.value.isTextblock) return Result.fail("a cell holds " + child.value.type.name)
  const inner = new MarkdownSerializerState(state.nodes, state.marks, state.options)
  inner.renderInline(child.value)
  const text = inner.out
  if (text.includes("\n")) return Result.fail("a cell holds a line break")
  return Result.succeed(text.replace(/\|/g, "\\|"))
}

const delimiter = (align: Option.Option<unknown>): string =>
  Option.match(Option.filter(align, isColumnAlignment), {
    onNone: () => "---",
    onSome: (a) => (a === "left" ? ":--" : a === "right" ? "--:" : ":-:")
  })

const writeTable = (
  state: MarkdownSerializerState<any>,
  table: Node<any, any>,
  fallback: NonNullable<GfmSerializerOptions["tableFallback"]>
): void => {
  const rows: Array<Array<string>> = []
  const aligns: Array<Option.Option<unknown>> = []
  let failure: Option.Option<string> = Option.none()
  table.forEach((row, _offset, rowIndex) =>
    rows.push(
      Arr.map(Arr.fromIterable(row.children), (cell, column) => {
        if (rowIndex === 0) aligns[column] = Option.fromNullishOr(cell.attrs.align)
        const text = cellText(state, cell)
        if (Result.isSuccess(text)) return text.success
        failure = Option.orElse(failure, () => Option.some(text.failure))
        return ""
      })
    )
  )
  if (Option.isSome(failure)) {
    fallback(state, table, failure.value)
    state.closeBlock(table)
    return
  }
  const width = Math.max(1, ...rows.map((row) => row.length))
  const line = (cells: ReadonlyArray<string>) => "| " + Arr.makeBy(width, (i) => cells[i] ?? "").join(" | ") + " |"
  const lines = [
    line(rows[0] ?? []),
    line(Arr.makeBy(width, (i) => delimiter(aligns[i] ?? Option.none()))),
    ...rows.slice(1).map(line)
  ]
  lines.forEach((text, i) => {
    if (i > 0) state.ensureNewLine()
    state.write(text)
  })
  state.closeBlock(table)
}

// As the tokenizer scans a label, which admits spaces other than these.
const validLabel = (label: string): string => {
  if (!/^[^ \t\n[\]]+$/.test(label)) throw new MarkdownError({ message: `Footnote label "${label}" is not valid GFM` })
  return label
}

/**
 * Serializers for the GFM roles, before `defaultRoleSerializers`: tables
 * in pipe syntax (the first row as the header, the alignment read from
 * the first row's cells' `align` attribute), `[ ]` / `[x]` task items,
 * `~~strikethrough~~`, `[^label]` footnote references and `[^label]: …`
 * definitions.
 *
 * @since 0.11.0
 * @category serializing
 */
export const gfmRoleSerializers = (options: GfmSerializerOptions = {}): RoleSerializers => {
  const fallback = options.tableFallback ?? failTable
  return {
    nodes: [
      nodeRole(Role.table, (state, node) => writeTable(state, node, fallback)),
      nodeRole(Role.taskItem, (state, node, { isChecked }) => {
        // A box before anything but a paragraph wouldn't read back as one.
        if (Option.exists(node.firstChild, (child) => child.isTextblock)) state.write(isChecked ? "[x] " : "[ ] ")
        state.renderContent(node)
      }),
      nodeRole(Role.footnoteReference, (state, _node, { label }) => {
        state.write("[^" + validLabel(label) + "]")
      }),
      nodeRole(Role.footnoteDefinition, (state, node, { label }) => {
        state.wrapBlock("    ", Option.some("[^" + validLabel(label) + "]: "), node, () => state.renderContent(node))
      }),
      ...(defaultRoleSerializers.nodes ?? [])
    ],
    marks: [
      markRole(Role.strikethrough, { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true }),
      ...(defaultRoleSerializers.marks ?? [])
    ]
  }
}

// The character that makes an autolink literal: a `www`'s dot, a scheme's
// colon or an email address's at sign.
const autolinkStart = /(?<=(?<![a-z0-9])www)\.(?=\S)|(?<=(?:https?|ftp)):(?=\/\/)|(?<=\S)@(?=\S)/gi

/**
 * A GFM serializer: `defaultMarkdownSerializer`, with `gfmRoleSerializers`
 * for the types it has no entry for by name.
 *
 * An address that isn't a link is escaped (`www\.example.com`), so that it
 * doesn't become one. An empty task item reads back as a list item holding
 * the text `[ ]`, since GFM has no syntax for one.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { makeGfmSerializer } from "@thomasfosterau/effect-richtext/Markdown"
 * import { toHTML } from "@thomasfosterau/effect-richtext/Html"
 * import { gfmSchema as schema } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const { paragraph, table, table_cell, table_row } = schema.nodes
 * const cell = (text: string, colspan = 1) => table_cell.createUnsafe({ colspan }, paragraph.createUnsafe({}, schema.textUnsafe(text)))
 * const merged = table.createUnsafe({}, [table_row.createUnsafe({}, cell("wide", 2))])
 *
 * // Merged cells can't be piped; write the table as HTML instead.
 * const serializer = makeGfmSerializer({ tableFallback: (state, node) => state.write(toHTML(node)) })
 * const markdown = Effect.runSync(serializer.serialize(schema.nodes.doc.createUnsafe({}, merged)))
 * assert.strictEqual(markdown, '<table><tbody><tr><td colspan="2"><p>wide</p></td></tr></tbody></table>')
 * ```
 *
 * @since 0.11.0
 * @category serializing
 */
export const makeGfmSerializer = (options: GfmSerializerOptions = {}): MarkdownSerializer =>
  new MarkdownSerializer(defaultMarkdownSerializer.nodes, defaultMarkdownSerializer.marks, {
    roles: gfmRoleSerializers(options),
    escapeExtraCharacters: autolinkStart
  })

/**
 * The GFM serializer with the default options: a table GFM can't
 * express fails with a `MarkdownError`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { gfmParser, gfmSerializer } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const source = "| Name | Done |\n| :-- | :-: |\n| ~~a~~ | yes |"
 * const doc = Effect.runSync(gfmParser().parse(source))
 * assert.strictEqual(Effect.runSync(gfmSerializer.serialize(doc)), source)
 * ```
 *
 * @since 0.11.0
 * @category serializing
 */
export const gfmSerializer: MarkdownSerializer = makeGfmSerializer()
