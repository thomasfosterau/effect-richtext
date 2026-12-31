import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { render, resolveDocument } from "../html/render.ts"
import { attempt } from "../internal/attempt.ts"
import {
  type AnySchema,
  type DocumentUrlPolicy,
  DOMParser,
  type DOMSerializer,
  type Fragment,
  isModelError,
  type ModelError,
  type Node as DocNode,
  type ParseOptions,
  safeUrlPolicy,
  sanitizeUrls
} from "../Model.ts"
import type { Element as HastElement, ElementContent, PropertyValue, Root } from "./nodes.ts"
import { toAttribute, toProperty } from "./properties.ts"

const HTML_NS = "http://www.w3.org/1999/xhtml"
const SVG_NS = "http://www.w3.org/2000/svg"
const MATHML_NS = "http://www.w3.org/1998/Math/MathML"

/**
 * Options for `fromDoc`.
 *
 * @since 0.12.0
 * @category models
 */
export interface FromDocOptions<Sc extends AnySchema = AnySchema> {
  /** The serializer to use. Defaults to `DOMSerializer.fromSchema(schema)`. */
  readonly serializer?: DOMSerializer<Sc>
  /** The DOM document `toDOM` renders into. Defaults to the one `Html.toHTML` uses. */
  readonly document?: Document
  /** The URLs links and images may hold, as for `Html.toHTML`. Defaults to `safeUrlPolicy`. */
  readonly urlPolicy?: DocumentUrlPolicy
}

/**
 * Options for `toDoc`. The model's `ParseOptions` are passed through to
 * the parser.
 *
 * @since 0.12.0
 * @category models
 */
export interface ToDocOptions<Sc extends AnySchema = AnySchema> extends ParseOptions<Sc> {
  /** The parser to use. Defaults to `DOMParser.fromSchema(schema)`. */
  readonly parser?: DOMParser<Sc>
  /** The DOM document the tree is built in, for the parser to read. Defaults to the one `Html.fromHTML` uses. */
  readonly document?: Document
  /** The URLs links and images may hold, as for `Html.fromHTML`. Defaults to `safeUrlPolicy`. */
  readonly urlPolicy?: DocumentUrlPolicy
}

// By node type rather than class, since the DOM may be another realm's.
const isElement = (node: Node): node is Element => node.nodeType === 1

const fromElement = (element: Element): HastElement => {
  const isSvg = element.namespaceURI === SVG_NS
  return {
    type: "element",
    tagName: element.localName,
    properties: Record.fromEntries(Array.from(element.attributes, ({ name, value }) => toProperty(name, value, isSvg))),
    children: fromChildren(element)
  }
}

const fromChildren = (parent: Node): Array<ElementContent> => {
  const children: Array<ElementContent> = []
  parent.childNodes.forEach((child) => {
    const value = child.nodeValue ?? ""
    const last = children.at(-1)
    if (isElement(child)) children.push(fromElement(child))
    else if (child.nodeType === 8) children.push({ type: "comment", value })
    // An HTML parser reads adjacent text nodes as one.
    else if (last?.type === "text") last.value += value
    else if (child.nodeType === 3 && value !== "") children.push({ type: "text", value })
  })
  return children
}

/**
 * Render a document as a hast tree, through its schema's `toDOM`: the
 * tree of the HTML that `Html.toHTML` gives. As there, the content of the
 * top node is rendered, and another node with its own element.
 *
 * Properties have the names and kinds of values that rehype's plugins
 * expect: `class` is a `className` list, `colspan` a `colSpan` number.
 * Event handler attributes keep their own names.
 *
 * Throws a `DOMSpecError` for invalid `toDOM` output specs (a
 * programming error).
 *
 * @since 0.12.0
 * @category conversions
 */
export const fromDoc = <Sc extends AnySchema>(
  doc: DocNode<Sc, any> | Fragment<Sc, any>,
  options: FromDocOptions<Sc> = {}
): Root => ({ type: "root", children: fromChildren(render(doc, options)) })

const childNamespace = (tagName: string, namespace: string): string => {
  if (tagName === "svg") return SVG_NS
  return tagName === "math" ? MATHML_NS : namespace
}

const isParent = (input: unknown): input is { readonly children: ReadonlyArray<unknown> } =>
  Predicate.hasProperty(input, "children") && Array.isArray(input.children)

const isHastElement = (input: unknown): input is HastElement =>
  Predicate.hasProperty(input, "tagName") && Predicate.isString(input.tagName)

const isPropertyValue = (input: unknown): input is PropertyValue => !Predicate.isObject(input)

// Names from data can be ones the DOM refuses; an HTML parser never would.
const isName = (name: string): boolean => /^[^\s"'<>/=\0]+$/.test(name)

const appendElement = (parent: Element, node: HastElement, namespace: string): void => {
  const own = childNamespace(node.tagName, namespace)
  // The names an HTML parser reads as tags; anything else is no element.
  if (!/^[a-z][^\s/>\0]*$/i.test(node.tagName)) return
  const element = parent.ownerDocument.createElementNS(own, node.tagName)
  Record.toEntries(node.properties ?? {}).forEach(([name, value]) => {
    if (!isPropertyValue(value)) return
    Option.map(toAttribute(name, value, own === SVG_NS), ([attribute, text]) => {
      if (isName(attribute)) element.setAttribute(attribute, text)
    })
  })
  appendChildren(element, node, node.tagName === "foreignObject" ? HTML_NS : own)
  parent.appendChild(element)
}

const appendChildren = (parent: Element, node: unknown, namespace: string): void => {
  if (!isParent(node)) return
  node.children.forEach((child) => {
    if (!Predicate.isObject(child)) return
    if (isHastElement(child)) appendElement(parent, child, namespace)
    else if (Predicate.hasProperty(child, "value") && Predicate.hasProperty(child, "type") && child.type === "text") {
      parent.appendChild(parent.ownerDocument.createTextNode(String(child.value)))
    }
  })
}

/**
 * Like `toDoc`, but throws a `ModelError` when the content can't be
 * parsed into a valid document.
 *
 * @since 0.12.0
 * @category conversions
 */
export const toDocUnsafe = <Sc extends AnySchema>(
  schema: Sc,
  root: Root,
  options: ToDocOptions<Sc> = {}
): DocNode<Sc> => {
  // An inert document, so that no resource in the tree is loaded.
  const { body } = resolveDocument(options.document).implementation.createHTMLDocument("")
  appendChildren(body, root, HTML_NS)
  return sanitizeUrls(
    options.urlPolicy ?? safeUrlPolicy,
    (options.parser ?? DOMParser.fromSchema(schema)).parseUnsafe(body, options)
  )
}

/**
 * Read a hast tree as a document, through the schema's parse rules, as
 * `Html.fromHTML` reads the tree's HTML. Comments, doctypes and `raw`
 * nodes (unparsed HTML, which `rehype-raw` parses) are left out.
 *
 * @since 0.12.0
 * @category conversions
 */
export const toDoc = <Sc extends AnySchema>(
  schema: Sc,
  root: Root,
  options: ToDocOptions<Sc> = {}
): Effect.Effect<DocNode<Sc>, ModelError> => attempt(() => toDocUnsafe(schema, root, options), isModelError)
