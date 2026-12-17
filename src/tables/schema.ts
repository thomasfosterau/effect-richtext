// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import {
  type AnySchema,
  type AttributeSpec,
  type Attrs,
  Content,
  type ContentExpr,
  type ContentInput,
  type Node,
  type NodeType,
  nodeSpec,
  Role
} from "../Model.ts"
import { readIntegerAttribute } from "../internal/integer.ts"

/**
 * An extra cell attribute for `tableNodes`.
 *
 * @since 0.5.0
 * @category models
 */
export interface CellAttributeSpec extends AttributeSpec {
  /** Read the attribute's value from a `td` / `th` element. */
  // An extra attribute's value is whatever its spec accepts.
  // oxlint-disable-next-line effect/no-unknown-returns
  readonly getFromDOM?: (dom: HTMLElement) => unknown
  /** Add the attribute's value to the attributes the cell is rendered with. */
  readonly setDOMAttr?: (value: unknown, attrs: Record<string, unknown>) => void
}

/**
 * Options for `tableNodes`.
 *
 * @since 0.5.0
 * @category models
 */
export interface TableNodesOptions<Refs extends string = string, Group extends string = never> {
  /** A group (such as `"block"`) for the table node type. */
  readonly tableGroup?: Group
  /** The content expression for table cells. */
  readonly cellContent: ContentInput<Refs>
  /** Extra attributes for cells. */
  readonly cellAttributes?: { readonly [name: string]: CellAttributeSpec }
  /**
   * The largest `colspan` or `rowspan` a cell may have. A larger span in
   * parsed HTML is read as 1, and a document holding one is invalid. Defaults to `defaultMaxCellSpan` (1000).
   */
  readonly maxCellSpan?: number
}

/**
 * The default largest `colspan` or `rowspan` of a table cell. A table's
 * map holds an entry per covered cell, so an unbounded span lets a tiny
 * document allocate without limit.
 *
 * @since 0.7.0
 * @category models
 */
export const defaultMaxCellSpan = 1000

/**
 * The role of a node type in a table, in its spec's `tableRole`.
 *
 * @since 0.5.0
 * @category models
 */
export type TableRole = "table" | "row" | "cell" | "header_cell"

const spanSchema = (max: number) => S.Int.check(S.isBetween({ minimum: 1, maximum: max }))

const makeCellAttrs = (maxSpan: number) => ({
  colspan: { schema: spanSchema(maxSpan), default: 1 },
  rowspan: { schema: spanSchema(maxSpan), default: 1 },
  // Stored documents use `null` for "no widths", as prosemirror-tables does.
  // SAFETY: widens the literal `null` default to the attribute's type.
  // oxlint-disable-next-line effect/prefer-option-over-null, typescript/no-unsafe-type-assertion
  colwidth: { schema: S.NullOr(S.Array(S.Finite)), default: null as ReadonlyArray<number> | null }
})

const tableSpec = nodeSpec({
  content: Content.oneOrMore("table_row"),
  tableRole: "table",
  isolating: true,
  parseDOM: [{ tag: "table" }],
  toDOM: () => ["table", ["tbody", 0]]
})

const rowSpec = nodeSpec({
  content: Content.zeroOrMore(Content.choice("table_cell", "table_header")),
  tableRole: "row",
  parseDOM: [{ tag: "tr" }],
  toDOM: () => ["tr", 0]
})

type CellSpec<Refs extends string, Role extends "cell" | "header_cell"> = {
  readonly content: ContentExpr<Refs> | ContentInput<Refs>
  readonly attrs: ReturnType<typeof makeCellAttrs>
  readonly tableRole: Role
  readonly isolating: true
}

/**
 * The node specs `tableNodes` makes.
 *
 * @since 0.5.0
 * @category type-level
 */
export type TableNodes<Refs extends string, Group extends string = never> = {
  readonly table: typeof tableSpec & ([Group] extends [never] ? unknown : { readonly group: Group })
  readonly table_row: typeof rowSpec
  readonly table_cell: CellSpec<Refs, "cell">
  readonly table_header: CellSpec<Refs, "header_cell">
}

// A span attribute's value, or 1 when it is missing, not a whole number or
// out of range.
const readSpan = (dom: HTMLElement, name: string, max: number): number => {
  const value = readIntegerAttribute(dom.getAttribute(name) ?? "", 1)
  return value >= 1 && value <= max ? value : 1
}

const getCellAttrs = (dom: HTMLElement, extra: Readonly<Record<string, CellAttributeSpec>>, maxSpan: number): Attrs => {
  const widthAttr = dom.getAttribute("data-colwidth")
  const widths = widthAttr && /^\d+(,\d+)*$/.test(widthAttr) ? widthAttr.split(",").map((s) => Number(s)) : undefined
  const colspan = readSpan(dom, "colspan", maxSpan)
  return {
    colspan,
    rowspan: readSpan(dom, "rowspan", maxSpan),
    colwidth: widths && widths.length === colspan ? widths : null,
    ...Rec.filter(
      Rec.map(extra, (spec) => spec.getFromDOM?.(dom)),
      (value) => value != null
    )
  }
}

const setCellAttrs = (node: Node<any>, extra: Readonly<Record<string, CellAttributeSpec>>) => {
  // `setDOMAttr` writes into the DOM attributes, as in prosemirror-tables.
  // oxlint-disable-next-line effect/no-known-value-widening
  const attrs: Record<string, unknown> = {}
  if (node.attrs.colspan !== 1) attrs.colspan = node.attrs.colspan
  if (node.attrs.rowspan !== 1) attrs.rowspan = node.attrs.rowspan
  if (node.attrs.colwidth) attrs["data-colwidth"] = node.attrs.colwidth.join(",")
  for (const [name, spec] of Rec.toEntries(extra)) spec.setDOMAttr?.(node.attrs[name], attrs)
  return attrs
}

/**
 * The node specs for tables: `table`, `table_row`, `table_cell` and
 * `table_header`, which read and write the same JSON as
 * prosemirror-tables (cells have `colspan`, `rowspan` and `colwidth`).
 * Add them to a schema's nodes.
 *
 * @since 0.5.0
 * @category specs
 */
export const tableNodes = <const Refs extends string, const Group extends string = never>(
  options: TableNodesOptions<Refs, Group>
): TableNodes<Refs, Group> => {
  const extra = options.cellAttributes ?? {}
  const maxSpan = options.maxCellSpan ?? defaultMaxCellSpan
  const attrs = {
    ...makeCellAttrs(maxSpan),
    ...Rec.map(extra, ({ getFromDOM: _get, setDOMAttr: _set, ...spec }): AttributeSpec => spec)
  }
  const cell = (tag: "td" | "th", tableRole: "cell" | "header_cell") => ({
    content: options.cellContent,
    attrs,
    tableRole,
    isolating: true as const,
    parseDOM: [{ tag, getAttrs: (dom: HTMLElement) => getCellAttrs(dom, extra, maxSpan) }],
    toDOM: (node: Node<any>) => [tag, setCellAttrs(node, extra), 0] as const
  })
  // SAFETY: the cells' extra attributes are not in the static type, as in `makeCellAttrs`'s.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
  return {
    table: options.tableGroup ? { ...tableSpec, group: options.tableGroup } : tableSpec,
    table_row: rowSpec,
    table_cell: cell("td", "cell"),
    table_header: cell("th", "header_cell")
  } as unknown as TableNodes<Refs, Group>
}

/**
 * The node types of a schema's table roles (see `tableNodes`).
 *
 * @since 0.5.0
 * @category models
 */
export type TableNodeTypes<Sc extends AnySchema = AnySchema> = Readonly<Record<TableRole, NodeType<Sc, any>>>

// The role each table role name stands for.
const roles = {
  table: Role.table,
  row: Role.tableRow,
  cell: Role.tableCell,
  header_cell: Role.tableHeader
} as const satisfies Record<TableRole, Role.Any>

const tableRoles: ReadonlyArray<TableRole> = ["table", "row", "cell", "header_cell"]

/**
 * Whether a node type plays a table role, through its spec's `roles` or
 * its `tableRole`.
 *
 * @internal
 */
export const typeHasRole = (type: NodeType<any, any>, role: TableRole): boolean => Rec.has(type.roles, roles[role].id)

/**
 * Whether a node plays a table role (see `typeHasRole`).
 *
 * @internal
 */
export const hasRole = (node: Node<any>, role: TableRole): boolean => typeHasRole(node.type, role)

/**
 * A schema's node types by table role: the first type, in schema order,
 * that plays each (through its spec's `roles` or its `tableRole`).
 *
 * @since 0.5.0
 * @category models
 */
export const tableNodeTypes = <Sc extends AnySchema>(schema: Sc): TableNodeTypes<Sc> => {
  const cached = schema.cached.tableNodeTypes
  if (cached) {
    // SAFETY: only this function writes `tableNodeTypes` in a schema's cache.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return cached as TableNodeTypes<Sc>
  }
  const result: Partial<Record<TableRole, NodeType<Sc, any>>> = {}
  tableRoles.forEach((role) =>
    Option.map(Arr.head(Role.typesOf(schema, roles[role]).nodes), (type) => (result[role] = type))
  )
  // SAFETY: a schema with tables has a node type for every role.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const types = result as TableNodeTypes<Sc>
  schema.cached.tableNodeTypes = types
  return types
}

/**
 * The table role of a node, if it has one.
 *
 * @internal
 */
export const roleOf = (node: Node<any>): Option.Option<TableRole> =>
  Arr.findFirst(tableRoles, (role) => hasRole(node, role))

/**
 * Whether a node is a table cell or header cell.
 *
 * @internal
 */
export const isCellNode = (node: Node<any>): boolean => hasRole(node, "cell") || hasRole(node, "header_cell")
