// The schema and documents of native/fixtures/docs: every core role, an
// app-defined inline atom that plays `link` through a custom projection,
// and a block and a mark that play no role.
import * as Schema from "effect/Schema"
import { Content, DocSchema, type NodeJSON, Role } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { addListNodes } from "@thomasfosterau/effect-richtext/SchemaList"
import { tableNodes } from "@thomasfosterau/effect-richtext/Tables"
import { noteLink } from "../model/role-fixture.ts"

export const schema = DocSchema.makeUnsafe({
  nodes: {
    ...addListNodes(nodes, Content.seq("paragraph", Content.zeroOrMore("block")), "block"),
    ...tableNodes({ tableGroup: "block", cellContent: Content.oneOrMore("block") }),
    note_link: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { noteId: Schema.String, label: Schema.String },
      roles: [Role.play(noteLink)]
    },
    sidenote: { group: "block", content: Content.oneOrMore("paragraph") }
  },
  marks: { ...marks, highlight: {} }
})

const text = (value: string, marks?: NodeJSON["marks"]): NodeJSON =>
  marks ? { type: "text", text: value, marks } : { type: "text", text: value }
const predicate = (...content: Array<NodeJSON>): NodeJSON => ({ type: "paragraph", content })
const item = (...content: Array<NodeJSON>): NodeJSON => ({ type: "list_item", content })
const cell = (type: "table_cell" | "table_header", value: string, attrs: NodeJSON["attrs"] = {}): NodeJSON => ({
  type,
  attrs,
  content: [predicate(text(value))]
})
const doc = (...content: Array<NodeJSON>): NodeJSON => ({ type: "doc", content })

/** Valid documents, by fixture name. */
export const documents = {
  empty: doc(predicate()),
  "kitchen-sink": doc(
    { type: "heading", attrs: { level: 1 }, content: [text("Effect Rich Text")] },
    predicate(
      text("Plain, "),
      text("strong", [{ type: "strong" }]),
      text(", "),
      text("emphasised", [{ type: "em" }]),
      text(", "),
      text("code", [{ type: "code" }]),
      text(", a "),
      text("link", [{ type: "link", attrs: { href: "https://effect.website", title: "Effect" } }]),
      text(", a "),
      text("highlight", [{ type: "highlight" }]),
      text(" and a note link: "),
      { type: "note_link", attrs: { noteId: "abc", label: "Roles" } },
      { type: "hard_break" },
      text("After a hard break.")
    ),
    { type: "blockquote", content: [predicate(text("A quote."))] },
    { type: "code_block", content: [text("const x = 1\nconsole.log(x)")] },
    { type: "sidenote", content: [predicate(text("A node with no role."))] },
    { type: "horizontal_rule" },
    predicate({ type: "image", attrs: { src: "https://effect.website/og.png", alt: "Effect" } })
  ),
  marks: doc(
    predicate(
      text("bold "),
      text("bold italic", [{ type: "strong" }, { type: "em" }]),
      text(" italic link", [{ type: "em" }, { type: "link", attrs: { href: "https://example.com" } }]),
      text(" highlighted code", [{ type: "code" }, { type: "highlight" }])
    ),
    { type: "heading", attrs: { level: 6 }, content: [text("Marked ", [{ type: "em" }]), text("heading")] }
  ),
  lists: doc(
    {
      type: "bullet_list",
      content: [
        item(predicate(text("One"))),
        item(
          predicate(text("Two")),
          {
            type: "ordered_list",
            attrs: { order: 3 },
            content: [
              item(predicate(text("Three"))),
              item(predicate(text("Four")), { type: "bullet_list", content: [item(predicate())] })
            ]
          },
          predicate(text("Two, continued"))
        )
      ]
    },
    { type: "ordered_list", content: [item(predicate(text("From one")))] }
  ),
  // Every native renderer draws these links as plain text, save the last.
  "unsafe-links": doc(
    predicate(
      text("script", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
      text(" mixed case", [{ type: "link", attrs: { href: " JaVa\tscript:alert(1)" } }]),
      text(" file", [{ type: "link", attrs: { href: "file:///etc/passwd" } }]),
      text(" deep link", [{ type: "link", attrs: { href: "myapp://settings" } }]),
      text(" safe", [{ type: "link", attrs: { href: "https://example.com" } }])
    ),
    predicate({ type: "image", attrs: { src: "file:///etc/passwd", alt: "Local file" } })
  ),
  tables: doc({
    type: "table",
    content: [
      {
        type: "table_row",
        content: [cell("table_header", "Role"), cell("table_header", "Native", { colwidth: [120] })]
      },
      {
        type: "table_row",
        content: [cell("table_cell", "spans two columns", { colspan: 2, colwidth: [100, 80] })]
      },
      { type: "table_row", content: [cell("table_cell", "strong", { rowspan: 1 }), cell("table_cell", "bold")] }
    ]
  })
} satisfies Readonly<Record<string, NodeJSON>>

/** Documents that break the schema, by fixture name, with the rule they break. */
export const invalid = {
  "text-in-doc": { reason: "doc holds blocks, not text", doc: doc(text("loose")) },
  "empty-doc": { reason: "doc needs at least one block", doc: { type: "doc" } },
  "list-item-starts-with-heading": {
    reason: "a list item starts with a paragraph",
    doc: doc({
      type: "bullet_list",
      content: [item({ type: "heading", attrs: { level: 2 }, content: [text("Title")] })]
    })
  },
  "mark-in-code-block": {
    reason: "code blocks allow no marks",
    doc: doc({ type: "code_block", content: [text("x", [{ type: "strong" }])] })
  },
  "table-row-outside-table": {
    reason: "table rows belong in tables",
    doc: doc({ type: "table_row", content: [cell("table_cell", "x")] })
  },
  "sidenote-holds-list": {
    reason: "a sidenote holds paragraphs only",
    doc: doc({ type: "sidenote", content: [{ type: "bullet_list", content: [item(predicate(text("x")))] }] })
  }
} satisfies Readonly<Record<string, { readonly reason: string; readonly doc: NodeJSON }>>
