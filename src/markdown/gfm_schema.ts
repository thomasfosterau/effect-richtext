/**
 * The document schema for GitHub Flavored Markdown: the Markdown schema
 * plus strikethrough, tables, task list items and footnotes.
 *
 * @since 0.11.0
 */
import * as Schema from "effect/Schema"
import { readIntegerAttribute } from "../internal/integer.ts"
import { Content, DocSchema, markSpec, type Node, nodeSpec, Role } from "../Model.ts"
import { marks as markdownMarks, nodes as markdownNodes } from "./schema.ts"

/**
 * A table column's alignment, from the delimiter row of a GFM table.
 *
 * @since 0.11.0
 * @category models
 */
export type ColumnAlignment = "left" | "center" | "right"

const ColumnAlignment = Schema.Literals(["left", "center", "right"])

/**
 * Whether a value is a column alignment.
 *
 * @since 0.11.0
 * @category guards
 */
export const isColumnAlignment = Schema.is(ColumnAlignment)

const cellAttrs = {
  colspan: { schema: Schema.Int, default: 1 },
  rowspan: { schema: Schema.Int, default: 1 },
  // Stored documents use `null`, as prosemirror-tables does.
  // SAFETY: widens the literal `null` default to the attribute's type.
  // oxlint-disable-next-line effect/prefer-option-over-null
  colwidth: { schema: Schema.NullOr(Schema.Array(Schema.Finite)), default: null as ReadonlyArray<number> | null },
  // SAFETY: as above.
  // oxlint-disable-next-line effect/prefer-option-over-null
  align: { schema: Schema.NullOr(ColumnAlignment), default: null as ColumnAlignment | null }
}

const cellDOMAttrs = (node: Node<any>) => ({
  colspan: node.attrs.colspan === 1 ? null : node.attrs.colspan,
  rowspan: node.attrs.rowspan === 1 ? null : node.attrs.rowspan,
  style: node.attrs.align ? `text-align: ${node.attrs.align}` : null
})

const readAlign = (dom: HTMLElement) => {
  const align = dom.style.textAlign || dom.getAttribute("align")
  return isColumnAlignment(align) ? align : null
}

// A span as `/Tables` reads one: 1 when missing or out of range.
const readSpan = (dom: HTMLElement, name: "colspan" | "rowspan") => {
  const span = readIntegerAttribute(dom.getAttribute(name) ?? "", 1)
  return span >= 1 && span <= 1000 ? span : 1
}

const cellSpec = (tag: "td" | "th", tableRole: "cell" | "header_cell") =>
  nodeSpec({
    content: Content.oneOrMore("block"),
    attrs: cellAttrs,
    tableRole,
    isolating: true,
    parseDOM: [
      {
        tag,
        getAttrs: (dom: HTMLElement) => ({
          colspan: readSpan(dom, "colspan"),
          rowspan: readSpan(dom, "rowspan"),
          align: readAlign(dom)
        })
      }
    ],
    toDOM: (node) => [tag, cellDOMAttrs(node), 0]
  })

const listContent = Content.oneOrMore(Content.choice("list_item", "task_item"))

/**
 * The node specs of the GFM schema: the Markdown schema's, with lists
 * that may hold `task_item`s, and `table`, `table_row`,
 * `table_header`, `table_cell`, `task_item`, `footnote_reference` and
 * `footnote_definition`. The table nodes read and write the same JSON
 * as `/Tables`' (and prosemirror-tables'), with an `align` attribute on
 * cells.
 *
 * @since 0.11.0
 * @category specs
 */
export const gfmNodes = {
  ...markdownNodes,
  ordered_list: { ...markdownNodes.ordered_list, content: listContent },
  bullet_list: { ...markdownNodes.bullet_list, content: listContent },
  task_item: nodeSpec({
    content: Content.oneOrMore("block"),
    defining: true,
    attrs: { checked: { schema: Schema.Boolean, default: false } },
    roles: [
      Role.play(Role.taskItem, {
        set: ({ isChecked }) => ({ checked: isChecked }),
        get: ({ checked }) => ({ isChecked: checked })
      })
    ],
    parseDOM: [
      {
        tag: "li[data-task]",
        priority: 60,
        getAttrs: (dom: HTMLElement) => ({ checked: dom.getAttribute("data-checked") === "true" })
      }
    ],
    toDOM: (node) => ["li", { "data-task": "", "data-checked": node.attrs.checked ? "true" : "false" }, 0]
  }),
  table: nodeSpec({
    content: Content.oneOrMore("table_row"),
    group: "block",
    tableRole: "table",
    isolating: true,
    parseDOM: [{ tag: "table" }],
    toDOM: () => ["table", ["tbody", 0]]
  }),
  table_row: nodeSpec({
    content: Content.zeroOrMore(Content.choice("table_cell", "table_header")),
    tableRole: "row",
    parseDOM: [{ tag: "tr" }],
    toDOM: () => ["tr", 0]
  }),
  table_header: cellSpec("th", "header_cell"),
  table_cell: cellSpec("td", "cell"),
  footnote_reference: nodeSpec({
    inline: true,
    group: "inline",
    atom: true,
    attrs: { label: { schema: Schema.String } },
    roles: [Role.play(Role.footnoteReference)],
    parseDOM: [
      {
        tag: "sup[data-footnote]",
        getAttrs: (dom: HTMLElement) => ({ label: dom.getAttribute("data-footnote") ?? "" })
      }
    ],
    toDOM: (node) => [
      "sup",
      { "data-footnote": node.attrs.label },
      ["a", { href: "#fn-" + node.attrs.label }, node.attrs.label]
    ]
  }),
  footnote_definition: nodeSpec({
    content: Content.oneOrMore("block"),
    group: "block",
    defining: true,
    attrs: { label: { schema: Schema.String } },
    roles: [Role.play(Role.footnoteDefinition)],
    parseDOM: [
      {
        tag: "div[data-footnote-definition]",
        getAttrs: (dom: HTMLElement) => ({ label: dom.getAttribute("data-footnote-definition") ?? "" })
      }
    ],
    toDOM: (node) => ["div", { "data-footnote-definition": node.attrs.label, id: "fn-" + node.attrs.label }, 0]
  })
}

/**
 * The mark specs of the GFM schema: the Markdown schema's, and
 * `strikethrough`.
 *
 * @since 0.11.0
 * @category specs
 */
export const gfmMarks = {
  ...markdownMarks,
  strikethrough: markSpec({
    roles: [Role.play(Role.strikethrough)],
    parseDOM: [{ tag: "s" }, { tag: "del" }, { tag: "strike" }, { style: "text-decoration=line-through" }],
    toDOM: () => ["del", 0]
  })
}

/**
 * The GitHub Flavored Markdown schema: `markdownSchema` plus
 * strikethrough, tables, task list items and footnotes.
 *
 * @since 0.11.0
 * @category schemas
 */
export const gfmSchema = DocSchema.makeUnsafe({ nodes: gfmNodes, marks: gfmMarks })

/**
 * @since 0.11.0
 * @category schemas
 */
export type GfmSchema = typeof gfmSchema
