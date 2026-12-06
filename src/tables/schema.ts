// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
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
  nodeSpec
} from "../Model.ts"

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
}

/**
 * The role of a node type in a table, in its spec's `tableRole`.
 *
 * @since 0.5.0
 * @category models
 */
export type TableRole = "table" | "row" | "cell" | "header_cell"

const cellAttrs = {
  colspan: { schema: S.Finite, default: 1 },
  rowspan: { schema: S.Finite, default: 1 },
  // Stored documents use `null` for "no widths", as prosemirror-tables does.
  // SAFETY: widens the literal `null` default to the attribute's type.
  // oxlint-disable-next-line effect/prefer-option-over-null, typescript/no-unsafe-type-assertion
  colwidth: { schema: S.NullOr(S.Array(S.Finite)), default: null as ReadonlyArray<number> | null }
}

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

type CellSpec<Refs extends string> = {
  readonly content: ContentExpr<Refs> | ContentInput<Refs>
  readonly attrs: typeof cellAttrs
  readonly tableRole: "cell" | "header_cell"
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
  readonly table_cell: CellSpec<Refs>
  readonly table_header: CellSpec<Refs>
}

const getCellAttrs = (dom: HTMLElement, extra: Readonly<Record<string, CellAttributeSpec>>): Attrs => {
  const widthAttr = dom.getAttribute("data-colwidth")
  const widths = widthAttr && /^\d+(,\d+)*$/.test(widthAttr) ? widthAttr.split(",").map((s) => Number(s)) : undefined
  const colspan = Number(dom.getAttribute("colspan") || 1)
  return {
    colspan,
    rowspan: Number(dom.getAttribute("rowspan") || 1),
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
  const attrs = {
    ...cellAttrs,
    ...Rec.map(extra, ({ getFromDOM: _get, setDOMAttr: _set, ...spec }): AttributeSpec => spec)
  }
  const cell = (tag: "td" | "th", tableRole: "cell" | "header_cell") => ({
    content: options.cellContent,
    attrs,
    tableRole,
    isolating: true as const,
    parseDOM: [{ tag, getAttrs: (dom: HTMLElement) => getCellAttrs(dom, extra) }],
    toDOM: (node: Node<any>) => [tag, setCellAttrs(node, extra), 0] as const
  })
  // SAFETY: the cells' extra attributes are not in the static type, as in `cellAttrs`'s.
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

/**
 * A schema's node types by table role (the `tableRole` in their specs).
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
  // SAFETY: a schema's `nodes` holds its node types.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const nodes = schema.nodes as Record<string, NodeType<Sc, any>>
  for (const type of Rec.values(nodes)) {
    const role = type.spec.tableRole
    if (isTableRole(role)) result[role] = type
  }
  // SAFETY: a schema with tables has a node type for every role.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const types = result as TableNodeTypes<Sc>
  schema.cached.tableNodeTypes = types
  return types
}

const isTableRole = (role: unknown): role is TableRole =>
  role === "table" || role === "row" || role === "cell" || role === "header_cell"

/**
 * The table role of a node, if it has one.
 *
 * @internal
 */
export const roleOf = (node: Node<any>): Option.Option<TableRole> => {
  const role = node.type.spec.tableRole
  return isTableRole(role) ? Option.some(role) : Option.none()
}

/**
 * Whether a node is a table cell or header cell.
 *
 * @internal
 */
export const isCellNode = (node: Node<any>): boolean => {
  const role = node.type.spec.tableRole
  return role === "cell" || role === "header_cell"
}
