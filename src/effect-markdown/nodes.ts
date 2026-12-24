/**
 * An inline node, in the encoded form of Effect's `Markdown.Inline`.
 *
 * @since 0.12.0
 * @category models
 */
export type InlineEncoded =
  | { readonly _tag: "Text"; readonly value: string }
  | { readonly _tag: "InlineCode"; readonly value: string }
  | { readonly _tag: "HardBreak" }
  | { readonly _tag: "Emphasis" | "Strikethrough" | "Strong"; readonly content: ReadonlyArray<InlineEncoded> }
  | {
      readonly _tag: "Link"
      readonly url: string
      readonly title: string | null
      readonly content: ReadonlyArray<InlineEncoded>
    }
  | { readonly _tag: "Image"; readonly url: string; readonly alt: string; readonly title: string | null }
  | {
      readonly _tag: "InlineIsland"
      readonly name: string
      readonly attributes: Readonly<Record<string, string>>
      readonly content: ReadonlyArray<InlineEncoded>
    }

/**
 * A list item.
 *
 * @since 0.12.0
 * @category models
 */
export interface ListItemEncoded {
  readonly _tag: "ListItem"
  readonly checked: boolean | null
  readonly blocks: ReadonlyArray<BlockEncoded>
}

/**
 * A row of a table.
 *
 * @since 0.12.0
 * @category models
 */
export interface TableRowEncoded {
  readonly _tag: "TableRow"
  readonly cells: ReadonlyArray<{ readonly _tag: "TableCell"; readonly content: ReadonlyArray<InlineEncoded> }>
}

/**
 * The alignment of a table's column.
 *
 * @since 0.12.0
 * @category models
 */
export type Alignment = "Center" | "Left" | "None" | "Right"

/**
 * A block, in the encoded form of Effect's `Markdown.Block`.
 *
 * @since 0.12.0
 * @category models
 */
export type BlockEncoded =
  | {
      readonly _tag: "Heading"
      readonly level: 1 | 2 | 3 | 4 | 5 | 6
      readonly content: ReadonlyArray<InlineEncoded>
    }
  | { readonly _tag: "Paragraph"; readonly content: ReadonlyArray<InlineEncoded> }
  | {
      readonly _tag: "CodeBlock"
      readonly language: string | null
      readonly meta: string | null
      readonly value: string
    }
  | {
      readonly _tag: "List"
      readonly isOrdered: boolean
      readonly startNumber: number | null
      readonly items: readonly [ListItemEncoded, ...Array<ListItemEncoded>]
    }
  | { readonly _tag: "Blockquote"; readonly blocks: ReadonlyArray<BlockEncoded> }
  | { readonly _tag: "ThematicBreak" }
  | {
      readonly _tag: "Table"
      readonly alignments: ReadonlyArray<Alignment>
      readonly headerRow: TableRowEncoded
      readonly bodyRows: ReadonlyArray<TableRowEncoded>
    }
  | {
      readonly _tag: "Island"
      readonly name: string
      readonly attributes: Readonly<Record<string, string>>
      readonly blocks: ReadonlyArray<BlockEncoded>
    }

/**
 * A document, in the encoded form of Effect's `Markdown.Document`.
 *
 * @since 0.12.0
 * @category models
 */
export interface DocumentEncoded {
  readonly blocks: ReadonlyArray<BlockEncoded>
}
