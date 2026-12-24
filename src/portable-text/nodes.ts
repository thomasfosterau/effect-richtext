/**
 * An object of any type: a custom block, an inline object, or the data
 * of an annotation.
 *
 * @since 0.12.0
 * @category models
 */
export interface PortableTextObject {
  readonly _type: string
  readonly _key?: string | undefined
  readonly [field: string]: unknown
}

/**
 * A run of text. Its marks are decorators, or the keys of its block's `markDefs`.
 *
 * @since 0.12.0
 * @category models
 */
export interface PortableTextSpan {
  readonly _type: "span"
  readonly _key?: string | undefined
  readonly text: string
  readonly marks?: ReadonlyArray<string> | undefined
}

/**
 * A block of text, which is also a list item when it has a `listItem`.
 *
 * @since 0.12.0
 * @category models
 */
export interface PortableTextTextBlock {
  readonly _type: "block"
  readonly _key?: string | undefined
  readonly style?: string | undefined
  readonly listItem?: string | undefined
  readonly level?: number | undefined
  /** Whether an item of a `task` list is done. */
  readonly checked?: boolean | undefined
  readonly markDefs?: ReadonlyArray<PortableTextObject> | null | undefined
  readonly children: ReadonlyArray<PortableTextSpan | PortableTextObject>
}

/**
 * A block of a Portable Text document.
 *
 * @since 0.12.0
 * @category models
 */
export type PortableTextBlock = PortableTextObject | PortableTextTextBlock
