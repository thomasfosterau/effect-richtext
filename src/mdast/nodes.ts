import * as S from "effect/Schema"

/**
 * The fields any mdast node may have. Conversions ignore them.
 *
 * @since 0.12.0
 * @category models
 */
export interface Common {
  data?: object | undefined
  position?: { start: Point; end: Point } | undefined
}

/**
 * A place in a source file.
 *
 * @since 0.12.0
 * @category models
 */
export interface Point {
  line: number
  column: number
  offset?: number | undefined
}

/**
 * An mdast document.
 *
 * @since 0.12.0
 * @category models
 */
export interface Root extends Common {
  type: "root"
  children: Array<Content>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Paragraph extends Common {
  type: "paragraph"
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Heading extends Common {
  type: "heading"
  depth: 1 | 2 | 3 | 4 | 5 | 6
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface ThematicBreak extends Common {
  type: "thematicBreak"
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Blockquote extends Common {
  type: "blockquote"
  children: Array<BlockOrDefinition>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface List extends Common {
  type: "list"
  ordered?: boolean | null | undefined
  start?: number | null | undefined
  /** Whether blank lines separate the items. */
  spread?: boolean | null | undefined
  children: Array<ListItem>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface ListItem extends Common {
  type: "listItem"
  /** Whether a task is done; neither, for an item that isn't a task. */
  checked?: boolean | null | undefined
  /** Whether blank lines separate the item's children. */
  spread?: boolean | null | undefined
  children: Array<BlockOrDefinition>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Code extends Common {
  type: "code"
  lang?: string | null | undefined
  /** What follows the language in the info string. */
  meta?: string | null | undefined
  value: string
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Html extends Common {
  type: "html"
  value: string
}

/**
 * The URL of link and image references.
 *
 * @since 0.12.0
 * @category models
 */
export interface Definition extends Common {
  type: "definition"
  identifier: string
  label?: string | null | undefined
  url: string
  title?: string | null | undefined
}

/**
 * @since 0.12.0
 * @category models
 */
export interface FootnoteDefinition extends Common {
  type: "footnoteDefinition"
  identifier: string
  label?: string | null | undefined
  children: Array<BlockOrDefinition>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Table extends Common {
  type: "table"
  align?: Array<"left" | "right" | "center" | null> | null | undefined
  children: Array<TableRow>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface TableRow extends Common {
  type: "tableRow"
  children: Array<TableCell>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface TableCell extends Common {
  type: "tableCell"
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Text extends Common {
  type: "text"
  value: string
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Emphasis extends Common {
  type: "emphasis"
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Strong extends Common {
  type: "strong"
  children: Array<Phrasing>
}

/**
 * Struck-through content.
 *
 * @since 0.12.0
 * @category models
 */
export interface Delete extends Common {
  type: "delete"
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface InlineCode extends Common {
  type: "inlineCode"
  value: string
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Break extends Common {
  type: "break"
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Link extends Common {
  type: "link"
  url: string
  title?: string | null | undefined
  children: Array<Phrasing>
}

/**
 * @since 0.12.0
 * @category models
 */
export interface Image extends Common {
  type: "image"
  url: string
  alt?: string | null | undefined
  title?: string | null | undefined
}

/**
 * A link whose URL is in a `Definition`.
 *
 * @since 0.12.0
 * @category models
 */
export interface LinkReference extends Common {
  type: "linkReference"
  identifier: string
  label?: string | null | undefined
  referenceType: "shortcut" | "collapsed" | "full"
  children: Array<Phrasing>
}

/**
 * An image whose URL is in a `Definition`.
 *
 * @since 0.12.0
 * @category models
 */
export interface ImageReference extends Common {
  type: "imageReference"
  identifier: string
  label?: string | null | undefined
  referenceType: "shortcut" | "collapsed" | "full"
  alt?: string | null | undefined
}

/**
 * @since 0.12.0
 * @category models
 */
export interface FootnoteReference extends Common {
  type: "footnoteReference"
  identifier: string
  label?: string | null | undefined
}

/**
 * Block content.
 *
 * @since 0.12.0
 * @category models
 */
export type Block = Blockquote | Code | Heading | Html | List | Paragraph | Table | ThematicBreak

/**
 * Block content, or a definition that inline content refers to.
 *
 * @since 0.12.0
 * @category models
 */
export type BlockOrDefinition = Block | Definition | FootnoteDefinition

/**
 * Inline content.
 *
 * @since 0.12.0
 * @category models
 */
export type Phrasing =
  | Break
  | Delete
  | Emphasis
  | FootnoteReference
  | Html
  | Image
  | ImageReference
  | InlineCode
  | Link
  | LinkReference
  | Strong
  | Text

/**
 * YAML front matter. Has no handler by default.
 *
 * @since 0.12.0
 * @category models
 */
export interface Yaml extends Common {
  type: "yaml"
  value: string
}

/**
 * Any node of CommonMark, GitHub Flavored Markdown or front matter, other
 * than a root.
 *
 * @since 0.12.0
 * @category models
 */
export type Content = BlockOrDefinition | Phrasing | ListItem | TableRow | TableCell | Yaml

/**
 * A node of another type, such as a directive or maths, for handlers.
 *
 * @since 0.12.0
 * @category models
 */
export interface Custom {
  type: string
  [field: string]: unknown
}

// -----------------------------------------------------------------------------
// Checking what a tree from outside holds
// -----------------------------------------------------------------------------

const optional = <A extends S.Top>(schema: A) => S.optional(S.NullOr(schema))
const children = S.Array(S.Struct({ type: S.String }))
const parent = S.Struct({ children })
const literal = S.Struct({ value: S.String })
const reference = { identifier: S.String, label: optional(S.String) }
const resource = { url: S.String, title: optional(S.String) }

/**
 * The fields each type of node needs, checked before they are read.
 *
 * @internal
 */
export const fields = {
  root: parent,
  paragraph: parent,
  thematicBreak: S.Struct({}),
  break: S.Struct({}),
  heading: S.Struct({ children, depth: S.Literals([1, 2, 3, 4, 5, 6]) }),
  blockquote: parent,
  list: S.Struct({ children, start: optional(S.Int), ordered: optional(S.Boolean), spread: optional(S.Boolean) }),
  listItem: S.Struct({ children, checked: optional(S.Boolean), spread: optional(S.Boolean) }),
  code: S.Struct({ value: S.String, lang: optional(S.String), meta: optional(S.String) }),
  html: literal,
  yaml: literal,
  definition: S.Struct({ ...reference, ...resource }),
  footnoteDefinition: S.Struct({ ...reference, children }),
  table: S.Struct({ children, align: optional(S.Array(S.NullOr(S.String))) }),
  tableRow: parent,
  tableCell: parent,
  text: literal,
  emphasis: parent,
  strong: parent,
  delete: parent,
  inlineCode: literal,
  link: S.Struct({ children, ...resource }),
  image: S.Struct({ ...resource, alt: optional(S.String) }),
  linkReference: S.Struct({ ...reference, children }),
  imageReference: S.Struct({ ...reference, alt: optional(S.String) }),
  footnoteReference: S.Struct(reference)
} satisfies Readonly<Record<Content["type"] | "root", S.Top>>
