/**
 * GitHub Flavored Markdown: a parser and a serializer for strikethrough,
 * tables, task list items, autolink literals and footnotes, on any
 * schema whose types play the matching roles.
 *
 * @since 0.11.0
 */
import type * as Ast from "@thomasfosterau/effect-document/Markdown"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import { type AnySchema, type Attrs, type Node, type NodeType, Role } from "../Model.ts"
import { MarkdownError } from "./errors.ts"
import {
  defaultMarkdownParser,
  linkAttrs,
  MarkdownParser,
  type MarkdownParserOptions,
  type MarkdownParseState,
  type ParseRules
} from "./from_markdown.ts"
import { type GfmSchema, gfmSchema, isColumnAlignment } from "./gfm_schema.ts"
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
export interface GfmParserOptions extends Omit<MarkdownParserOptions, "extensions"> {
  /**
   * Read footnotes. Defaults to whether the schema has types playing
   * `Role.footnoteReference` and `Role.footnoteDefinition`.
   */
  readonly footnotes?: boolean

  /**
   * Rules that replace the parser's own, for a schema that names or
   * shapes its nodes differently: `/FlatList`'s `listMarkdownRules` reads
   * lists, task items included, as flat lists. Rules for maths, such as
   * `/Maths`' `mathMarkdownRules`, turn on `$…$` and `$$…$$`.
   *
   * @since 0.14.0
   */
  readonly rules?: ParseRules
}

// The first node type of a schema that plays a role.
const nodeTypeFor = (schema: AnySchema, role: Role.Any): Option.Option<NodeType<any, any>> =>
  Array.head(Role.typesOf(schema, role).nodes)

// A type's attributes for a role's view, through its binding's `set`.
const attrsFor = <R extends Role.Any>(type: NodeType<any, any>, role: R, view: Role.ViewOf<R>): Attrs =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(Record.get(type.roles, role.id), (played) => played.set),
      (set) => set(view)
    ),
    (): Attrs => view
  )

const cellAttrs = (
  type: NodeType<any, any>,
  role: typeof Role.tableCell | typeof Role.tableHeader,
  align: Option.Option<string>
): Attrs => {
  const attrs = attrsFor(type, role, { colspan: 1, rowspan: 1, colwidth: Option.none() })
  return Record.has(type.attrs, "align") && Option.isSome(align) ? { ...attrs, align: align.value } : attrs
}

// GFM cells hold inline content; a schema's cells hold blocks, so each
// cell's content is put in a paragraph. A short row is filled up.
const tableRules = (schema: AnySchema): Option.Option<ParseRules> =>
  Option.map(
    Option.all({
      table: nodeTypeFor(schema, Role.table),
      row: nodeTypeFor(schema, Role.tableRow),
      header: nodeTypeFor(schema, Role.tableHeader),
      cell: nodeTypeFor(schema, Role.tableCell)
    }),
    (types) => ({
      table: (state, table) => {
        const paragraph = schema.nodeType("paragraph")
        state.openNode(types.table)
        table.children.forEach((row, rowIndex) => {
          const type = rowIndex === 0 ? types.header : types.cell
          const role = rowIndex === 0 ? Role.tableHeader : Role.tableCell
          state.openNode(types.row)
          table.align.forEach((align, column) => {
            state.openNode(type, cellAttrs(type, role, align))
            state.openNode(paragraph)
            Option.map(Array.get(row.children, column), (cell) => state.parseContent(cell))
            state.closeNode()
            state.closeNode()
          })
          state.closeNode()
        })
        state.closeNode()
      }
    })
  )

const strikethroughRules = (schema: AnySchema): Option.Option<ParseRules> =>
  Option.map(Array.head(Role.typesOf(schema, Role.strikethrough).marks), (type) => ({ delete: { mark: type.name } }))

const taskRules = (schema: AnySchema): Option.Option<ParseRules> =>
  Option.map(nodeTypeFor(schema, Role.taskItem), (type) => ({
    listItem: (state, item) => {
      if (Option.isSome(item.checked)) {
        state.openNode(type, attrsFor(type, Role.taskItem, { isChecked: item.checked.value }))
      } else state.openNode(schema.nodeType("list_item"))
      state.parseContent(item)
      state.closeNode()
    }
  }))

const footnoteRules = (schema: AnySchema): Option.Option<ParseRules> =>
  Option.map(
    Option.all({
      reference: nodeTypeFor(schema, Role.footnoteReference),
      definition: nodeTypeFor(schema, Role.footnoteDefinition)
    }),
    ({ definition, reference }) => ({
      footnoteReference: {
        node: reference.name,
        getAttrs: ({ label }) => attrsFor(reference, Role.footnoteReference, { label })
      },
      footnoteDefinition: {
        block: definition.name,
        getAttrs: ({ label }) => attrsFor(definition, Role.footnoteDefinition, { label })
      }
    })
  )

// An autolink literal is found in finished text, so an escape in one
// (`www\\.example.com`) doesn't stop it. Here it does: that is how the
// serializer keeps an address that isn't a link from becoming one.
const isEscapedLiteral = (state: MarkdownParseState<any>, { children, span }: Ast.Link): boolean => {
  // A table's cells escape every `|`.
  const source = state.source.slice(span.start, span.end).replace(/\\\|/g, "|")
  return !/^[[<]/.test(source) && Array.every(children, (child) => child.type === "text" && child.value !== source)
}

const linkRules = (schema: AnySchema): Option.Option<ParseRules> =>
  Option.map(Record.get(schema.marks, "link"), (type) => ({
    link: (state, link) => {
      if (isEscapedLiteral(state, link)) {
        state.parseContent(link)
        return
      }
      state.openMark(type.createUnsafe(linkAttrs(link)))
      state.parseContent(link)
      state.closeMark(type)
    }
  }))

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
 * A reference to an undefined footnote is plain text, as GitHub renders
 * it.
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
  const { footnotes: readFootnotes = true, rules, ...rest } = options
  const tables = tableRules(schema)
  const strikethrough = strikethroughRules(schema)
  const tasks = taskRules(schema)
  const footnotes = Option.filter(footnoteRules(schema), () => readFootnotes)
  const extensions: Ast.Extensions = {
    autolinkLiterals: true,
    footnotes: Option.isSome(footnotes),
    math: rules?.math !== undefined || rules?.inlineMath !== undefined,
    strikethrough: Option.isSome(strikethrough),
    tables: Option.isSome(tables),
    taskListItems: Option.isSome(tasks) || rules?.listItem !== undefined
  }
  const base: ParseRules = defaultMarkdownParser.rules
  const found = Array.getSomes([linkRules(schema), tables, strikethrough, tasks, footnotes])
  return new MarkdownParser(
    schema,
    { ...Array.reduce(found, base, (all, more) => ({ ...all, ...more })), ...rules },
    { ...rest, extensions }
  )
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
    onSome: (left) => (left === "left" ? ":--" : left === "right" ? "--:" : ":-:")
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
      Array.map(Array.fromIterable(row.children), (cell, column) => {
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
  const line = (cells: ReadonlyArray<string>) =>
    "| " + Array.makeBy(width, (index) => cells[index] ?? "").join(" | ") + " |"
  const lines = [
    line(rows[0] ?? []),
    line(Array.makeBy(width, (index) => delimiter(aligns[index] ?? Option.none()))),
    ...rows.slice(1).map(line)
  ]
  lines.forEach((text, index) => {
    if (index > 0) state.ensureNewLine()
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
