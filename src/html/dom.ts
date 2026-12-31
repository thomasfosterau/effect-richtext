/**
 * A small DOM, enough for the model's `DOMSerializer` and `DOMParser`
 * to build and read HTML outside a browser (for example in a Worker).
 * Serialization follows the HTML fragment serialization algorithm, except
 * that comment data which could terminate the comment early is rejected.
 */
// Its members are reached through the DOM's `Document` and `Node` types,
// which the model's serializer and parser call.
// fallow-ignore-file unused-class-member
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import { parseInto } from "./parse.ts"
import { HTML_NS, voidElements } from "./elements.ts"
import { compileSelector } from "./selector.ts"
import { showJson } from "../internal/json.ts"
import { isValidName, isValidQualifiedName } from "../internal/names.ts"

const ELEMENT_NODE = 1
const TEXT_NODE = 3
const COMMENT_NODE = 8
const DOCUMENT_NODE = 9
const DOCUMENT_FRAGMENT_NODE = 11

// Elements whose text children are serialized without escaping.
const rawTextParents: ReadonlySet<string> = new Set([
  "style",
  "script",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext"
])

const escapeText = (text: string): string =>
  text.replace(/[& <>]/g, (character) =>
    character === "&" ? "&amp;" : character === "<" ? "&lt;" : character === ">" ? "&gt;" : "&nbsp;"
  )

const escapeAttribute = (text: string): string =>
  text.replace(/[& "<>]/g, (character) =>
    character === "&"
      ? "&amp;"
      : character === '"'
        ? "&quot;"
        : character === "<"
          ? "&lt;"
          : character === ">"
            ? "&gt;"
            : "&nbsp;"
  )

const attributePrefixes = {
  "http://www.w3.org/XML/1998/namespace": "xml",
  "http://www.w3.org/1999/xlink": "xlink"
} satisfies Record<string, string>

// Thrown for a name a browser's DOM would reject, with the name browsers
// give their `DOMException`, so that markup can't be injected through one.
function assertValidName(valid: boolean, kind: string, name: string): void {
  if (!valid)
    throw Object.assign(new Error(`${showJson(name)} is not a valid ${kind} name`), {
      name: "InvalidCharacterError"
    })
}

function assertValidCommentData(data: string): void {
  if (data.includes("--") || data.startsWith(">") || data.startsWith("->") || data.endsWith("-"))
    throw Object.assign(new Error(`${showJson(data)} is not valid HTML comment data`), {
      name: "InvalidCharacterError"
    })
}

// An attribute's name as the HTML fragment serialization algorithm writes it.
function serializedAttributeName(attr: SAttr): string {
  if (attr.namespaceURI === null) return attr.name
  const local = attr.name.slice(attr.name.indexOf(":") + 1)
  if (attr.namespaceURI === "http://www.w3.org/2000/xmlns/") return local === "xmlns" ? "xmlns" : `xmlns:${local}`
  return Option.match(Record.get<string, string>(attributePrefixes, attr.namespaceURI), {
    onNone: () => attr.name,
    onSome: (prefix) => `${prefix}:${local}`
  })
}

/** A node of the standalone DOM. @internal */
export abstract class SNode {
  abstract readonly nodeType: number
  abstract readonly nodeName: string
  parentNode: SParent | null = null

  constructor(readonly ownerDocument: SDocument | null) {}

  get previousSibling(): SNode | null {
    return this.sibling(-1)
  }

  get nextSibling(): SNode | null {
    return this.sibling(1)
  }

  private sibling(dir: number): SNode | null {
    if (!this.parentNode) return null
    const siblings = this.parentNode.childNodes
    return siblings[siblings.indexOf(this) + dir] ?? null
  }

  get childNodes(): Array<SNode> {
    return []
  }

  get firstChild(): SNode | null {
    return this.childNodes[0] ?? null
  }

  get lastChild(): SNode | null {
    const nodes = this.childNodes
    return nodes[nodes.length - 1] ?? null
  }

  contains(other: SNode | null): boolean {
    if (!other) return false
    return other === this || this.contains(other.parentNode)
  }

  abstract get textContent(): string
  abstract cloneNode(deep?: boolean): SNode
  /** @internal */
  abstract serialize(out: Array<string>): void
}

/** A text node. @internal */
export class SText extends SNode {
  readonly nodeType: number = TEXT_NODE
  readonly nodeName: string = "#text"

  constructor(
    ownerDocument: SDocument | null,
    public data: string
  ) {
    super(ownerDocument)
  }

  get nodeValue(): string {
    return this.data
  }

  set nodeValue(value: string) {
    this.data = value
  }

  get textContent(): string {
    return this.data
  }

  set textContent(value: string) {
    this.data = value
  }

  get length(): number {
    return this.data.length
  }

  cloneNode(): SText {
    return new SText(this.ownerDocument, this.data)
  }

  serialize(out: Array<string>): void {
    const parent = this.parentNode
    const raw = parent instanceof SElement && parent.namespaceURI === HTML_NS && rawTextParents.has(parent.localName)
    out.push(raw ? this.data : escapeText(this.data))
  }
}

/** A comment node. @internal */
export class SComment extends SNode {
  readonly nodeType: number = COMMENT_NODE
  readonly nodeName: string = "#comment"

  constructor(
    ownerDocument: SDocument | null,
    public data: string
  ) {
    super(ownerDocument)
  }

  get nodeValue(): string {
    return this.data
  }

  get textContent(): string {
    return this.data
  }

  cloneNode(): SComment {
    return new SComment(this.ownerDocument, this.data)
  }

  serialize(out: Array<string>): void {
    assertValidCommentData(this.data)
    out.push(`<!--${this.data}-->`)
  }
}

/** A node that has children. @internal */
export abstract class SParent extends SNode {
  private readonly children_: Array<SNode> = []

  override get childNodes(): Array<SNode> {
    return this.children_
  }

  get children(): Array<SElement> {
    return this.children_.filter((child): child is SElement => child instanceof SElement)
  }

  get textContent(): string {
    return this.children_
      .filter((child) => !(child instanceof SComment))
      .map((child) => child.textContent)
      .join("")
  }

  set textContent(value: string) {
    this.replaceChildren()
    if (value) this.appendChild(new SText(this.ownerDocument, value))
  }

  appendChild<T extends SNode>(child: T): T {
    return this.insertBefore(child, null)
  }

  insertBefore<T extends SNode>(child: T, ref: SNode | null): T {
    if (child.contains(this)) throw new Error("HierarchyRequestError: the new child contains the parent")
    if (child instanceof SFragment) {
      child.childNodes.slice().forEach((inner) => this.insertBefore(inner, ref))
      return child
    }
    if (child.parentNode) child.parentNode.removeChild(child)
    const index = ref ? this.children_.indexOf(ref) : -1
    if (ref && index < 0) throw new Error("NotFoundError: the reference node is not a child of this node")
    if (index < 0) this.children_.push(child)
    else this.children_.splice(index, 0, child)
    child.parentNode = this
    return child
  }

  removeChild<T extends SNode>(child: T): T {
    const index = this.children_.indexOf(child)
    if (index < 0) throw new Error("NotFoundError: the node is not a child of this node")
    this.children_.splice(index, 1)
    child.parentNode = null
    return child
  }

  replaceChildren(...nodes: ReadonlyArray<SNode>): void {
    this.children_.slice().forEach((child) => this.removeChild(child))
    nodes.forEach((node) => this.appendChild(node))
  }

  querySelector(selector: string): SElement | null {
    const compiled = compileSelector(selector)
    return Option.getOrNull(findDescendant(this, (el) => compiled(el)))
  }

  querySelectorAll(selector: string): Array<SElement> {
    const compiled = compileSelector(selector)
    const result: Array<SElement> = []
    walkElements(this, (el) => {
      if (compiled(el)) result.push(el)
    })
    return result
  }

  get innerHTML(): string {
    const out: Array<string> = []
    this.childNodes.forEach((child) => child.serialize(out))
    return out.join("")
  }

  set innerHTML(html: string) {
    this.replaceChildren()
    parseInto(this, this.ownerDocument ?? (this instanceof SDocument ? this : new SDocument()), html)
  }

  /** @internal */
  cloneChildrenInto(target: SParent): void {
    this.childNodes.forEach((child) => target.appendChild(child.cloneNode(true)))
  }
}

function walkElements(parent: SParent, transform: (el: SElement) => void): void {
  parent.childNodes.forEach((child) => {
    if (child instanceof SElement) {
      transform(child)
      walkElements(child, transform)
    }
  })
}

function findDescendant(parent: SParent, pred: (el: SElement) => boolean): Option.Option<SElement> {
  for (const child of parent.childNodes) {
    if (child instanceof SElement) {
      if (pred(child)) return Option.some(child)
      const inner = findDescendant(child, pred)
      if (Option.isSome(inner)) return inner
    }
  }
  return Option.none()
}

/** A document fragment. @internal */
export class SFragment extends SParent {
  readonly nodeType: number = DOCUMENT_FRAGMENT_NODE
  readonly nodeName: string = "#document-fragment"

  cloneNode(deep = false): SFragment {
    const copy = new SFragment(this.ownerDocument)
    if (deep) this.cloneChildrenInto(copy)
    return copy
  }

  serialize(out: Array<string>): void {
    this.childNodes.forEach((child) => child.serialize(out))
  }
}

/** An attribute of an element. @internal */
export interface SAttr {
  readonly name: string
  readonly namespaceURI: string | null
  value: string
}

/** The inline style of an element, kept in its `style` attribute. @internal */
export class SStyle {
  constructor(private readonly element: SElement) {}

  private declarations(): Array<[string, string]> {
    const text = this.element.getAttribute("style") ?? ""
    return text
      .split(";")
      .map((part): [string, string] => {
        const colon = part.indexOf(":")
        return colon < 0 ? ["", ""] : [part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim()]
      })
      .filter(([name, value]) => name !== "" && value !== "")
  }

  private write(declarations: ReadonlyArray<[string, string]>): void {
    if (declarations.length) {
      this.element.setAttribute("style", declarations.map(([name, value]) => `${name}: ${value};`).join(" "))
    } else this.element.removeAttribute("style")
  }

  get cssText(): string {
    return this.declarations()
      .map(([name, value]) => `${name}: ${value};`)
      .join(" ")
  }

  set cssText(text: string) {
    this.element.setAttribute("style", text)
    this.write(this.declarations())
  }

  get length(): number {
    return this.declarations().length
  }

  item(index: number): string {
    return this.declarations()[index]?.[0] ?? ""
  }

  getPropertyValue(name: string): string {
    const found = this.declarations().find(([prop]) => prop === name.toLowerCase())
    return found ? found[1] : ""
  }

  setProperty(name: string, value: string | null): void {
    const prop = name.toLowerCase()
    const rest = this.declarations().filter(([other]) => other !== prop)
    this.write(value ? [...rest, [prop, value]] : rest)
  }

  removeProperty(name: string): string {
    const old = this.getPropertyValue(name)
    this.setProperty(name, null)
    return old
  }

  get whiteSpace(): string {
    return this.getPropertyValue("white-space")
  }
}

/** The part of `DOMTokenList` the standalone DOM implements. @internal */
export interface ClassList {
  readonly contains: (name: string) => boolean
}

/** An element. @internal */
export class SElement extends SParent {
  readonly nodeType: number = ELEMENT_NODE
  readonly attributes: Array<SAttr> = []
  readonly style: SStyle = new SStyle(this)

  constructor(
    ownerDocument: SDocument | null,
    readonly namespaceURI: string | null,
    readonly qualifiedName: string
  ) {
    super(ownerDocument)
  }

  get localName(): string {
    const colon = this.qualifiedName.indexOf(":")
    return colon < 0 ? this.qualifiedName : this.qualifiedName.slice(colon + 1)
  }

  get tagName(): string {
    return this.namespaceURI === HTML_NS ? this.qualifiedName.toUpperCase() : this.qualifiedName
  }

  get nodeName(): string {
    return this.tagName
  }

  get className(): string {
    return this.getAttribute("class") ?? ""
  }

  get classList(): ClassList {
    return { contains: (name) => this.className.split(/\s+/).includes(name) }
  }

  private findAttr(name: string): SAttr | undefined {
    const lower = this.namespaceURI === HTML_NS ? name.toLowerCase() : name
    return this.attributes.find((attr) => attr.name === lower)
  }

  getAttribute(name: string): string | null {
    return this.findAttr(name)?.value ?? null
  }

  hasAttribute(name: string): boolean {
    return this.findAttr(name) !== undefined
  }

  setAttribute(name: string, value: unknown): void {
    assertValidName(isValidName(name), "attribute", name)
    const existing = this.findAttr(name)
    const text = String(value)
    if (existing) existing.value = text
    else
      this.attributes.push({
        name: this.namespaceURI === HTML_NS ? name.toLowerCase() : name,
        namespaceURI: null,
        value: text
      })
  }

  setAttributeNS(namespace: string | null, name: string, value: unknown): void {
    assertValidName(isValidQualifiedName(name), "attribute", name)
    const existing = this.attributes.find((attr) => attr.name === name && attr.namespaceURI === namespace)
    const text = String(value)
    if (existing) existing.value = text
    else this.attributes.push({ name, namespaceURI: namespace, value: text })
  }

  removeAttribute(name: string): void {
    const existing = this.findAttr(name)
    if (existing) this.attributes.splice(this.attributes.indexOf(existing), 1)
  }

  matches(selector: string): boolean {
    return compileSelector(selector)(this)
  }

  get outerHTML(): string {
    const out: Array<string> = []
    this.serialize(out)
    return out.join("")
  }

  cloneNode(deep = false): SElement {
    const copy = new SElement(this.ownerDocument, this.namespaceURI, this.qualifiedName)
    this.attributes.forEach((attr) => copy.attributes.push({ ...attr }))
    if (deep) this.cloneChildrenInto(copy)
    return copy
  }

  serialize(out: Array<string>): void {
    const name = this.namespaceURI === HTML_NS ? this.localName : this.qualifiedName
    out.push("<", name)
    this.attributes.forEach((attr) =>
      out.push(" ", serializedAttributeName(attr), '="', escapeAttribute(attr.value), '"')
    )
    out.push(">")
    if (this.namespaceURI === HTML_NS && voidElements.has(this.localName)) return
    this.childNodes.forEach((child) => child.serialize(out))
    out.push("</", name, ">")
  }
}

/** Bounds on the HTML parser's output. @internal */
export interface ParseLimits {
  /** The deepest an element can be nested; deeper elements become siblings. */
  readonly maxDepth: number
  /** The most attributes kept on one element; later ones are dropped. */
  readonly maxAttributes: number
}

/** @internal */
export const defaultParseLimits: ParseLimits = { maxDepth: 512, maxAttributes: 1024 }

/** A document. @internal */
export class SDocument extends SParent {
  readonly nodeType: number = DOCUMENT_NODE
  readonly nodeName: string = "#document"
  readonly documentElement: SElement
  readonly head: SElement
  readonly body: SElement
  readonly implementation = {
    createHTMLDocument: (title?: string): SDocument => createStandaloneDocument(title, this.limits),
    createDocument: (): SDocument => new SDocument(false, this.limits)
  }

  constructor(
    /** Whether this is an HTML document, whose `createElement` makes HTML elements. */
    readonly isHTML = true,
    /** Bounds on what the HTML parser builds, against hostile input. */
    readonly limits: ParseLimits = defaultParseLimits
  ) {
    super(null)
    this.documentElement = this.appendChild(this.createElement("html"))
    this.head = this.documentElement.appendChild(this.createElement("head"))
    this.body = this.documentElement.appendChild(this.createElement("body"))
  }

  createElement(name: string): SElement {
    assertValidName(isValidName(name), "element", name)
    return this.createParsedElement(name)
  }

  createElementNS(namespace: string | null, qualifiedName: string): SElement {
    assertValidName(isValidQualifiedName(qualifiedName), "element", qualifiedName)
    return this.createParsedElementNS(namespace, qualifiedName)
  }

  /**
   * `createElement` without the name check, for the HTML parser, whose
   * tokenizer accepts names (with `"`, `'` or `<`) that `createElement` rejects.
   */
  createParsedElement(name: string): SElement {
    return this.isHTML ? new SElement(this, HTML_NS, name.toLowerCase()) : new SElement(this, null, name)
  }

  /** `createElementNS` without the name check, for the HTML parser. */
  createParsedElementNS(namespace: string | null, qualifiedName: string): SElement {
    return new SElement(this, namespace === "" ? null : namespace, qualifiedName)
  }

  createTextNode(data: string): SText {
    return new SText(this, data)
  }

  createComment(data: string): SComment {
    return new SComment(this, data)
  }

  createDocumentFragment(): SFragment {
    return new SFragment(this)
  }

  cloneNode(): SDocument {
    return new SDocument(this.isHTML)
  }

  serialize(out: Array<string>): void {
    this.childNodes.forEach((child) => child.serialize(out))
  }
}

/** Create an empty standalone HTML document. @internal */
export function createStandaloneDocument(title?: string, limits: ParseLimits = defaultParseLimits): SDocument {
  const doc = new SDocument(true, limits)
  if (title !== undefined) {
    const titleElement = doc.head.appendChild(doc.createElement("title"))
    titleElement.textContent = title
  }
  return doc
}
