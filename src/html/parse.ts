/**
 * An HTML parser for the standalone DOM. It tokenizes as the HTML
 * standard does and builds the tree with the common implied-end-tag
 * rules (paragraphs, list items, table parts, headings), without
 * the adoption agency or foster parenting.
 */
import { decodeHTML, decodeHTMLAttribute } from "entities/decode"
import type { SDocument, SElement, SNode, SParent, SText } from "./dom.ts"
import { HTML_NS, voidElements } from "./elements.ts"

const SVG_NS = "http://www.w3.org/2000/svg"
const MATHML_NS = "http://www.w3.org/1998/Math/MathML"

const rawText: ReadonlySet<string> = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes"])
const escapableRawText: ReadonlySet<string> = new Set(["textarea", "title"])
const skipLeadingNewline: ReadonlySet<string> = new Set(["pre", "listing", "textarea"])

const closesParagraph: ReadonlySet<string> = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "center",
  "details",
  "dialog",
  "dir",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "hr",
  "li",
  "dd",
  "dt",
  "listing",
  "main",
  "menu",
  "nav",
  "ol",
  "p",
  "plaintext",
  "pre",
  "search",
  "section",
  "summary",
  "table",
  "ul",
  "xmp"
])

const headings: ReadonlySet<string> = new Set(["h1", "h2", "h3", "h4", "h5", "h6"])

// Elements that end the search for an open element to close.
const scopeBoundaries: ReadonlySet<string> = new Set([
  "applet",
  "button",
  "caption",
  "html",
  "marquee",
  "object",
  "table",
  "td",
  "template",
  "th"
])

// HTML elements that end foreign (SVG or MathML) content.
const breaksForeignContent: ReadonlySet<string> = new Set([
  "b",
  "big",
  "blockquote",
  "body",
  "br",
  "center",
  "code",
  "dd",
  "div",
  "dl",
  "dt",
  "em",
  "embed",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "hr",
  "i",
  "img",
  "li",
  "listing",
  "menu",
  "meta",
  "nobr",
  "ol",
  "p",
  "pre",
  "ruby",
  "s",
  "small",
  "span",
  "strong",
  "strike",
  "sub",
  "sup",
  "table",
  "tt",
  "u",
  "ul",
  "var"
])

// SVG element names the tokenizer's lower-casing would otherwise break.
const svgTagNames: ReadonlyMap<string, string> = new Map(
  [
    "altGlyph",
    "altGlyphDef",
    "altGlyphItem",
    "animateColor",
    "animateMotion",
    "animateTransform",
    "clipPath",
    "feBlend",
    "feColorMatrix",
    "feComponentTransfer",
    "feComposite",
    "feConvolveMatrix",
    "feDiffuseLighting",
    "feDisplacementMap",
    "feDistantLight",
    "feDropShadow",
    "feFlood",
    "feFuncA",
    "feFuncB",
    "feFuncG",
    "feFuncR",
    "feGaussianBlur",
    "feImage",
    "feMerge",
    "feMergeNode",
    "feMorphology",
    "feOffset",
    "fePointLight",
    "feSpecularLighting",
    "feSpotLight",
    "feTile",
    "feTurbulence",
    "foreignObject",
    "glyphRef",
    "linearGradient",
    "radialGradient",
    "textPath"
  ].map((name) => [name.toLowerCase(), name])
)

const svgAttributeNames: ReadonlyMap<string, string> = new Map(
  [
    "attributeName",
    "attributeType",
    "baseFrequency",
    "clipPathUnits",
    "diffuseConstant",
    "gradientTransform",
    "gradientUnits",
    "kernelMatrix",
    "keySplines",
    "keyTimes",
    "lengthAdjust",
    "markerHeight",
    "markerUnits",
    "markerWidth",
    "maskContentUnits",
    "maskUnits",
    "numOctaves",
    "pathLength",
    "patternContentUnits",
    "patternTransform",
    "patternUnits",
    "preserveAspectRatio",
    "primitiveUnits",
    "refX",
    "refY",
    "repeatCount",
    "spreadMethod",
    "startOffset",
    "stdDeviation",
    "stitchTiles",
    "surfaceScale",
    "tableValues",
    "textLength",
    "viewBox",
    "xChannelSelector",
    "yChannelSelector"
  ].map((name) => [name.toLowerCase(), name])
)

const XLINK_NS = "http://www.w3.org/1999/xlink"
const XML_NS = "http://www.w3.org/XML/1998/namespace"
const XMLNS_NS = "http://www.w3.org/2000/xmlns/"

interface StartTag {
  readonly name: string
  readonly attrs: ReadonlyArray<readonly [string, string]>
  readonly selfClosing: boolean
}

/** Parse HTML and append the resulting nodes to `root`. @internal */
export function parseInto(root: SParent, doc: SDocument, html: string): void {
  new TreeBuilder(root, doc, html.replace(/\r\n?/g, "\n").replace(/\0/g, "")).run()
}

const isHTML = (el: SElement): boolean => el.namespaceURI === HTML_NS
const isText = (node: SNode | null): node is SText => node !== null && node.nodeType === 3
const isElement = (node: SParent): node is SElement => node.nodeType === 1
const tableSections: ReadonlySet<string> = new Set(["table", "tbody", "thead", "tfoot"])
const tableScope: ReadonlySet<string> = new Set(["table", "template", "html"])
// Elements whose end tag also closes the cell, caption or button it is in.
const tableParts: ReadonlySet<string> = new Set(["table", "tbody", "thead", "tfoot", "tr", "td", "th", "caption"])
const noBoundaries: ReadonlySet<string> = new Set()

// The elements an end tag named `name` can't close past.
const endTagScope = (name: string): ReadonlySet<string> => {
  if (name === "template") return noBoundaries
  return tableParts.has(name) ? tableScope : scopeBoundaries
}

const tagName = /<([^\s/>]+)/y
const tagClose = /[\s/]*>/y
const attribute = /[\s/]*([^\s/>=][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"?|'([^']*)'?|([^\s>]*)))?/y

class TreeBuilder {
  // The open elements below the root, innermost last.
  readonly open: Array<SElement> = []
  pos = 0

  constructor(
    readonly root: SParent,
    readonly doc: SDocument,
    readonly text: string
  ) {}

  get current(): SParent {
    return this.open[this.open.length - 1] ?? this.root
  }

  currentName(): string {
    return this.open[this.open.length - 1]?.localName ?? ""
  }

  run(): void {
    const text = this.text
    while (this.pos < text.length) {
      const lt = text.indexOf("<", this.pos)
      const end = lt < 0 ? text.length : lt
      if (end > this.pos) this.insertText(decodeHTML(text.slice(this.pos, end)))
      this.pos = end
      if (lt >= 0) this.readMarkup()
    }
  }

  // Move past the next `marker`, or to the end of the input.
  skipPast(marker: string, from = this.pos): number {
    const end = this.text.indexOf(marker, from)
    this.pos = end < 0 ? this.text.length : end + marker.length
    return end < 0 ? this.text.length : end
  }

  readMarkup(): void {
    const text = this.text
    const next = text.charAt(this.pos + 1)
    if (text.startsWith("<!--", this.pos)) {
      const start = this.pos + 4
      // `<!-->` and `<!--->` are whole empty comments.
      const abrupt = /^-?>/.exec(text.slice(start, start + 2))
      if (abrupt) {
        this.pos = start + abrupt[0].length
        this.current.appendChild(this.doc.createComment(""))
        return
      }
      const end = this.skipPast("-->", start)
      this.current.appendChild(this.doc.createComment(text.slice(start, end)))
    } else if (/[a-zA-Z]/.test(next)) {
      this.startTag(this.readStartTag())
    } else if (next === "/" && /[a-zA-Z]/.test(text.charAt(this.pos + 2))) {
      const match = /^<\/([^\s/>]+)[^>]*>?/.exec(text.slice(this.pos))
      this.pos += match ? match[0].length : 2
      if (match) this.endTag(match[1].toLowerCase())
    } else if (next === "!" || next === "?" || next === "/") {
      // A doctype, CDATA section, processing instruction or bogus comment: dropped.
      this.skipPast(">")
    } else {
      this.insertText("<")
      this.pos++
    }
  }

  readStartTag(): StartTag {
    const text = this.text
    tagName.lastIndex = this.pos
    const nameMatch = tagName.exec(text)
    const name = nameMatch ? nameMatch[1].toLowerCase() : ""
    this.pos += nameMatch ? nameMatch[0].length : 1
    const attrs: Array<readonly [string, string]> = []
    const seen = new Set<string>()
    const { maxAttributes } = this.doc.limits
    while (this.pos < text.length) {
      tagClose.lastIndex = this.pos
      const close = tagClose.exec(text)
      if (close) {
        this.pos += close[0].length
        return { name, attrs, selfClosing: close[0].endsWith("/>") }
      }
      attribute.lastIndex = this.pos
      const attr = attribute.exec(text)
      if (!attr) break
      this.pos += attr[0].length
      const attrName = attr[1].toLowerCase()
      if (seen.has(attrName) || seen.size >= maxAttributes) continue
      seen.add(attrName)
      attrs.push([attrName, decodeHTMLAttribute(attr[2] ?? attr[3] ?? attr[4] ?? "")])
    }
    this.pos = text.length
    return { name, attrs, selfClosing: false }
  }

  insertText(data: string): void {
    if (!data) return
    const parent = this.current
    const last = parent.lastChild
    if (isText(last)) last.data += data
    else parent.appendChild(this.doc.createTextNode(data))
  }

  // The namespace of an element named `name` inserted at the current node.
  namespaceFor(name: string): string {
    if (name === "svg") return SVG_NS
    if (name === "math") return MATHML_NS
    const cur = this.current
    if (!isElement(cur) || isHTML(cur) || ["foreignObject", "desc", "title"].includes(cur.localName)) return HTML_NS
    return cur.namespaceURI ?? HTML_NS
  }

  // Past the depth limit an element is appended but not opened, so what
  // follows it lands beside it, as in browsers' parsers.
  openElement(el: SElement): void {
    if (this.open.length < this.doc.limits.maxDepth) this.open.push(el)
  }

  startTag(tag: StartTag): void {
    const name = tag.name
    if (name === "html" || name === "head" || name === "body") return
    let namespace = this.namespaceFor(name)
    if (namespace !== HTML_NS && breaksForeignContent.has(name)) {
      this.popForeign()
      namespace = HTML_NS
    }
    if (namespace === HTML_NS) this.closeImplied(name)
    const el = this.createElement(namespace, tag)
    this.current.appendChild(el)
    if (namespace !== HTML_NS) {
      if (!tag.selfClosing) this.openElement(el)
    } else if (!voidElements.has(name)) {
      this.enterHTMLElement(el, name)
    }
  }

  createElement(namespace: string, tag: StartTag): SElement {
    const name = tag.name
    const el =
      namespace === HTML_NS
        ? this.doc.createParsedElement(name)
        : this.doc.createParsedElementNS(namespace, namespace === SVG_NS ? (svgTagNames.get(name) ?? name) : name)
    tag.attrs.forEach(([attrName, value]) => setParsedAttribute(el, namespace, attrName, value))
    return el
  }

  enterHTMLElement(el: SElement, name: string): void {
    if (rawText.has(name) || escapableRawText.has(name)) {
      this.readRawText(el, name)
    } else if (name === "plaintext") {
      el.appendChild(this.doc.createTextNode(this.text.slice(this.pos)))
      this.pos = this.text.length
    } else {
      this.openElement(el)
      if (skipLeadingNewline.has(name) && this.text.charAt(this.pos) === "\n") this.pos++
    }
  }

  readRawText(el: SElement, name: string): void {
    const text = this.text
    const match = new RegExp(`</${name}[\\s/>]`, "i").exec(text.slice(this.pos))
    const end = match ? this.pos + match.index : text.length
    let content = text.slice(this.pos, end)
    if (name === "textarea" && content.startsWith("\n")) content = content.slice(1)
    if (content) el.appendChild(this.doc.createTextNode(escapableRawText.has(name) ? decodeHTML(content) : content))
    this.pos = end
    if (match) this.skipPast(">", end)
  }

  popForeign(): void {
    while (this.open.length && !isHTML(this.open[this.open.length - 1])) this.open.pop()
  }

  // The index among the open elements of the nearest HTML element named
  // `name`, not looking past `boundaries`; -1 when there is none.
  findOpen(name: string, boundaries: ReadonlySet<string> = scopeBoundaries): number {
    for (let index = this.open.length - 1; index >= 0; index--) {
      const el = this.open[index]
      if (isHTML(el) && el.localName === name) return index
      if (boundaries.has(el.localName)) return -1
    }
    return -1
  }

  // Close the open element at `index` and everything inside it.
  closeFrom(index: number): void {
    if (index >= 0) this.open.length = index
  }

  closeImplied(name: string): void {
    if (closesParagraph.has(name)) this.closeFrom(this.findOpen("p"))
    if (headings.has(name) && headings.has(this.currentName())) this.open.pop()
    if (name === "li") this.closeListItem(["li"], new Set(["ul", "ol", "menu"]))
    else if (name === "dd" || name === "dt") this.closeListItem(["dd", "dt"], new Set(["dl"]))
    else if (name === "option" || name === "optgroup") this.closeOptions(name)
    else if (name === "a") this.closeFrom(this.findOpen("a", noBoundaries))
    else this.closeTableParts(name)
  }

  closeOptions(name: string): void {
    if (this.currentName() === "option") this.open.pop()
    if (name === "optgroup" && this.currentName() === "optgroup") this.open.pop()
  }

  closeListItem(names: ReadonlyArray<string>, containers: ReadonlySet<string>): void {
    for (let index = this.open.length - 1; index >= 0; index--) {
      const local = this.open[index].localName
      if (names.includes(local)) {
        this.closeFrom(index)
        return
      }
      if (containers.has(local) || scopeBoundaries.has(local)) return
    }
  }

  // The innermost of the open elements with these names, within the table.
  findOpenIn(names: ReadonlyArray<string>): number {
    return Math.max(...names.map((name) => this.findOpen(name, tableScope)))
  }

  closeTableParts(name: string): void {
    if (name === "td" || name === "th") {
      this.closeFrom(this.findOpenIn(["td", "th"]))
      if (tableSections.has(this.currentName())) this.startTag(impliedTag("tr"))
    } else if (name === "tr") {
      this.closeFrom(this.findOpenIn(["tr"]))
      if (this.currentName() === "table") this.startTag(impliedTag("tbody"))
    } else if (tableSections.has(name) && name !== "table") {
      this.closeFrom(this.findOpenIn(["tbody", "thead", "tfoot"]))
    }
  }

  endTag(name: string): void {
    if (name === "html" || name === "head" || name === "body") return
    if (name === "br" || (name === "p" && this.findOpen("p") < 0)) this.startTag(impliedTag(name))
    if (name !== "br") this.closeFrom(this.findClosable(name))
  }

  // The open element an end tag named `name` closes, or -1.
  findClosable(name: string): number {
    const boundaries = endTagScope(name)
    for (let index = this.open.length - 1; index >= 0; index--) {
      const el = this.open[index]
      if (el.localName.toLowerCase() === name) return index
      if (isHTML(el) && boundaries.has(el.localName)) return -1
    }
    return -1
  }
}

const impliedTag = (name: string): StartTag => ({ name, attrs: [], selfClosing: false })

// The parser has already dropped repeated names, so each attribute is
// appended without looking for an existing one.
function setParsedAttribute(el: SElement, namespace: string, name: string, value: string): void {
  el.attributes.push({
    name: parsedAttributeName(namespace, name),
    namespaceURI: parsedAttributeNamespace(namespace, name),
    value
  })
}

const parsedAttributeNamespace = (namespace: string, name: string): string | null => {
  if (namespace === HTML_NS) return null
  if (name.startsWith("xlink:")) return XLINK_NS
  if (name.startsWith("xml:")) return XML_NS
  if (name === "xmlns" || name.startsWith("xmlns:")) return XMLNS_NS
  return null
}

const parsedAttributeName = (namespace: string, name: string): string =>
  namespace === SVG_NS && parsedAttributeNamespace(namespace, name) === null
    ? (svgAttributeNames.get(name) ?? name)
    : name
