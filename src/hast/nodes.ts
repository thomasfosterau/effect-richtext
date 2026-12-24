/**
 * The value of an element's property: a list for the attributes that
 * hold one, such as `className`.
 *
 * @since 0.11.0
 * @category models
 */
export type PropertyValue = boolean | number | string | null | undefined | Array<string | number>

/**
 * The properties of an element, named as in the DOM: `className`,
 * `colSpan`, `dataBlockId`.
 *
 * @since 0.11.0
 * @category models
 */
export interface Properties {
  [name: string]: PropertyValue
}

/**
 * The top of a hast tree.
 *
 * @since 0.11.0
 * @category models
 */
export interface Root {
  type: "root"
  children: Array<RootContent>
}

/**
 * An HTML, SVG or MathML element.
 *
 * @since 0.11.0
 * @category models
 */
export interface Element {
  type: "element"
  tagName: string
  properties: Properties
  children: Array<ElementContent>
}

/**
 * Text.
 *
 * @since 0.11.0
 * @category models
 */
export interface Text {
  type: "text"
  value: string
}

/**
 * An HTML comment.
 *
 * @since 0.11.0
 * @category models
 */
export interface Comment {
  type: "comment"
  value: string
}

/**
 * The doctype of a whole HTML document. Read as nothing.
 *
 * @since 0.11.0
 * @category models
 */
export interface Doctype {
  type: "doctype"
}

/**
 * What an element can hold.
 *
 * @since 0.11.0
 * @category models
 */
export type ElementContent = Comment | Element | Text

/**
 * What a root can hold.
 *
 * @since 0.11.0
 * @category models
 */
export type RootContent = Doctype | ElementContent
