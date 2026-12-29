/**
 * An HTML parser that builds the tree a browser builds, for use where
 * there is no DOM. `/Html` has a smaller one built in, which doesn't
 * repair misnested formatting or move content out of tables. This one
 * parses with `@thomasfosterau/effect-xml`, an optional peer dependency
 * that must be installed to import this module.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { fromHTMLUnsafe } from "@thomasfosterau/effect-richtext/Html"
 * import * as HtmlParser from "@thomasfosterau/effect-richtext/HtmlParser"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const html = "<p><em>one<strong>two</em>three</strong></p>"
 * const read = fromHTMLUnsafe(schema, html, { htmlParser: HtmlParser.make() })
 * assert.strictEqual(read.toString(), 'doc(paragraph(em("one"), em(strong("two")), strong("three")))')
 * ```
 *
 * @since 0.14.0
 */
import * as XmlHtml from "@thomasfosterau/effect-xml/Html"
import * as Limits from "@thomasfosterau/effect-xml/Limits"
import * as Effect from "effect/Effect"
import * as MutableHashSet from "effect/MutableHashSet"
import * as Option from "effect/Option"
import type { HTMLStringParser, StandaloneDocumentOptions } from "./Html.ts"
import {
  createStandaloneDocument,
  defaultParseLimits,
  type SDocument,
  type SElement,
  type SParent
} from "./html/dom.ts"

/**
 * Create a parser to pass as the `htmlParser` option of `/Html`'s
 * functions. It reads the string as a browser's `innerHTML` does in a
 * `body`, and is always given HTML, whatever the `type` argument says.
 * What is inside a `<template>` is dropped, since a browser keeps it out
 * of the element's children.
 *
 * HTML over either limit is read by the built-in parser, which keeps to
 * them, so hostile input neither fails nor takes long.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as HtmlParser from "@thomasfosterau/effect-richtext/HtmlParser"
 *
 * // Text in a table, outside its cells, moves in front of it.
 * const { body } = HtmlParser.make().parseFromString("<table>a<tr><td>b</table>", "text/html")
 * assert.strictEqual(body.innerHTML, "a<table><tbody><tr><td>b</td></tr></tbody></table>")
 * ```
 *
 * @since 0.14.0
 * @category constructors
 */
export const make = (options: StandaloneDocumentOptions = {}): HTMLStringParser => {
  const limits = {
    maxDepth: options.maxDepth ?? defaultParseLimits.maxDepth,
    maxAttributes: options.maxAttributes ?? defaultParseLimits.maxAttributes
  }
  const parseOptions = { limits: { ...Limits.unlimited, ...limits } }
  return {
    parseFromString: (html) => {
      const doc = createStandaloneDocument(undefined, limits)
      Option.match(
        // It fails only when the HTML is over a limit.
        // oxlint-disable-next-line effect/effect-run-in-body -- `HTMLStringParser` is the DOM's synchronous interface
        Effect.runSync(Effect.option(XmlHtml.parseDocumentFragment(html.replace(/\0/g, ""), parseOptions))),
        {
          onNone: () => {
            doc.body.innerHTML = html
          },
          onSome: (nodes) => appendNodes(doc, doc.body, nodes)
        }
      )
      // SAFETY: the standalone document implements the part of `Document` that the model's parser uses.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
      return doc as unknown as Document
    }
  }
}

// A `head` start tag in a body is ignored, but effect-xml makes an element of it.
const isPagePart = (node: XmlHtml.HtmlElement): boolean => node.namespace === "html" && node.name === "head"

// Its depth is bounded by `maxDepth`.
const appendNodes = (doc: SDocument, parent: SParent, nodes: ReadonlyArray<XmlHtml.HtmlNode>): void =>
  nodes.forEach((node) => {
    if (XmlHtml.isHtmlText(node)) parent.appendChild(doc.createTextNode(node.data))
    else if (!XmlHtml.isHtmlElement(node)) parent.appendChild(doc.createComment(node.data))
    else if (isPagePart(node)) appendNodes(doc, parent, node.children)
    else {
      const el = parent.appendChild(doc.createParsedElementNS(XmlHtml.NAMESPACE_URIS[node.namespace], node.name))
      setAttributes(el, node.attributes)
      appendNodes(doc, el, node.children)
    }
  })

// effect-xml keeps an attribute written twice; browsers keep the first.
const setAttributes = (el: SElement, attributes: ReadonlyArray<XmlHtml.HtmlAttribute>): void => {
  const seen = MutableHashSet.empty<string>()
  attributes.forEach((attr) => {
    const name = attr.qualifiedName
    if (MutableHashSet.has(seen, name)) return
    MutableHashSet.add(seen, name)
    el.attributes.push({
      name,
      namespaceURI: Option.match(attr.namespace, {
        onNone: () => null,
        onSome: (namespace) => XmlHtml.ATTRIBUTE_NAMESPACE_URIS[namespace]
      }),
      value: attr.value
    })
  })
}
