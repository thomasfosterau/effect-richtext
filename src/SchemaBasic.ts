/**
 * A basic document schema, ported from `prosemirror-schema-basic`.
 *
 * It supports paragraphs, blockquotes, horizontal rules, headings, code
 * blocks, images, hard breaks, and the `link`, `em`, `strong` and
 * `code` marks. It is mostly useful as an example and a starting point
 * for your own schemas.
 *
 * @since 0.1.0
 */
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import {
  Content,
  DocSchema,
  type DOMOutputSpec,
  imageUrlSchemes,
  isSafeUrl,
  markSpec,
  nodeSpec,
  Role,
  type UrlPolicy
} from "./Model.ts"

const pDOM: DOMOutputSpec = ["p", 0],
  blockquoteDOM: DOMOutputSpec = ["blockquote", 0],
  hrDOM: DOMOutputSpec = ["hr"],
  preDOM: DOMOutputSpec = ["pre", ["code", 0]],
  brDOM: DOMOutputSpec = ["br"]

/**
 * The basic schema's `image` node, admitting the `src` URLs `policy`
 * allows (by default, relative URLs and `imageUrlSchemes`). `nodes.image`
 * is `imageSpec()`; a `src` outside the policy is not parsed from HTML
 * and not rendered.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { imageSpec, marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * // Admit only HTTPS and relative image URLs.
 * const schema = DocSchema.makeUnsafe({
 *   nodes: { ...nodes, image: imageSpec({ allowedSchemes: ["https"] }) },
 *   marks
 * })
 * assert.ok(schema.nodes.image)
 * ```
 *
 * @since 0.7.0
 * @category specs
 */
export const imageSpec = (policy: UrlPolicy = {}) => {
  const srcPolicy: UrlPolicy = { allowedSchemes: policy.allowedSchemes ?? imageUrlSchemes }
  return nodeSpec({
    inline: true,
    attrs: {
      src: Schema.String,
      alt: { schema: Schema.NullOr(Schema.String), default: null },
      title: { schema: Schema.NullOr(Schema.String), default: null }
    },
    group: "inline",
    draggable: true,
    roles: [
      Role.play(Role.image, {
        set: ({ alt, src, title }) => ({ src, alt: Option.getOrNull(alt), title: Option.getOrNull(title) }),
        get: ({ alt, src, title }) => ({ src, alt: Option.fromNullOr(alt), title: Option.fromNullOr(title) })
      })
    ],
    parseDOM: [
      {
        tag: "img[src]",
        getAttrs(dom: HTMLElement) {
          const src = dom.getAttribute("src") ?? ""
          if (!isSafeUrl(src, srcPolicy)) return false
          return {
            src,
            title: dom.getAttribute("title"),
            alt: dom.getAttribute("alt")
          }
        }
      }
    ],
    toDOM(node) {
      const { alt, src, title } = node.attrs
      return ["img", { src: isSafeUrl(src, srcPolicy) ? src : null, alt, title }]
    }
  })
}

/**
 * The basic schema's `link` mark, admitting the `href` URLs `policy`
 * allows (by default, relative URLs and `linkUrlSchemes`). `marks.link`
 * is `linkSpec()`; an `href` outside the policy is not parsed from HTML (the
 * link's text is kept) and not rendered.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { DocSchema, linkUrlSchemes } from "@thomasfosterau/effect-richtext/Model"
 * import { linkSpec, marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes,
 *   marks: { ...marks, link: linkSpec({ allowedSchemes: [...linkUrlSchemes, "tel"] }) }
 * })
 * assert.ok(schema.marks.link)
 * ```
 *
 * @since 0.7.0
 * @category specs
 */
export const linkSpec = (policy: UrlPolicy = {}) =>
  markSpec({
    attrs: {
      href: Schema.String,
      title: { schema: Schema.NullOr(Schema.String), default: null }
    },
    inclusive: false,
    roles: [
      Role.play(Role.link, {
        set: ({ href, title }) => ({ href, title: Option.getOrNull(title) }),
        get: ({ href, title }) => ({ href, title: Option.fromNullOr(title) })
      })
    ],
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs(dom: HTMLElement) {
          const href = dom.getAttribute("href") ?? ""
          return isSafeUrl(href, policy) ? { href, title: dom.getAttribute("title") } : false
        }
      }
    ],
    toDOM(node) {
      const { href, title } = node.attrs
      return ["a", { href: isSafeUrl(href, policy) ? href : null, title }, 0]
    }
  })

/**
 * The node specs of the basic schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const nodes = {
  /** The top level document node. */
  doc: nodeSpec({
    content: Content.oneOrMore("block")
  }),

  /** A plain paragraph textblock. Represented in the DOM as a `<p>` element. */
  paragraph: nodeSpec({
    content: Content.zeroOrMore("inline"),
    group: "block",
    roles: [Role.play(Role.paragraph)],
    parseDOM: [{ tag: "p" }],
    toDOM() {
      return pDOM
    }
  }),

  /** A blockquote (`<blockquote>`) wrapping one or more blocks. */
  blockquote: nodeSpec({
    content: Content.oneOrMore("block"),
    group: "block",
    defining: true,
    roles: [Role.play(Role.blockquote)],
    parseDOM: [{ tag: "blockquote" }],
    toDOM() {
      return blockquoteDOM
    }
  }),

  /** A horizontal rule (`<hr>`). */
  horizontal_rule: nodeSpec({
    group: "block",
    roles: [Role.play(Role.horizontalRule)],
    parseDOM: [{ tag: "hr" }],
    toDOM() {
      return hrDOM
    }
  }),

  /**
   * A heading textblock, with a `level` attribute that should hold the
   * number 1 to 6. Parsed and serialized as `<h1>` to `<h6>` elements.
   */
  heading: nodeSpec({
    attrs: { level: { schema: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 6 })), default: 1 } },
    content: Content.zeroOrMore("inline"),
    group: "block",
    defining: true,
    roles: [Role.play(Role.heading)],
    parseDOM: [
      { tag: "h1", attrs: { level: 1 } },
      { tag: "h2", attrs: { level: 2 } },
      { tag: "h3", attrs: { level: 3 } },
      { tag: "h4", attrs: { level: 4 } },
      { tag: "h5", attrs: { level: 5 } },
      { tag: "h6", attrs: { level: 6 } }
    ],
    toDOM(node) {
      return ["h" + node.attrs.level, 0]
    }
  }),

  /**
   * A code listing. Disallows marks or non-text inline nodes by default.
   * Represented as a `<pre>` element with a `<code>` element inside of
   * it.
   */
  code_block: nodeSpec({
    content: Content.zeroOrMore("text"),
    marks: "",
    group: "block",
    code: true,
    defining: true,
    // No language attribute to set, so generic code can read code blocks but not build them.
    roles: [Role.play(Role.codeBlock, { get: () => ({ language: Option.none() }) })],
    parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
    toDOM() {
      return preDOM
    }
  }),

  /** The text node. */
  text: nodeSpec({
    group: "inline"
  }),

  /**
   * An inline image (`<img>`) node. Supports `src`, `alt`, and `title`
   * attributes. The latter two default to `null`. A `src` that
   * `isSafeUrl` rejects is not parsed and not rendered; use `imageSpec`
   * to admit other schemes.
   */
  image: imageSpec(),

  /** A hard line break, represented in the DOM as `<br>`. */
  hard_break: nodeSpec({
    inline: true,
    group: "inline",
    selectable: false,
    roles: [Role.play(Role.hardBreak)],
    parseDOM: [{ tag: "br" }],
    toDOM() {
      return brDOM
    }
  })
}

const emDOM: DOMOutputSpec = ["em", 0],
  strongDOM: DOMOutputSpec = ["strong", 0],
  codeDOM: DOMOutputSpec = ["code", 0]

/**
 * The mark specs of the basic schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const marks = {
  /**
   * A link. Has `href` and `title` attributes. `title` defaults to
   * `null`. Rendered and parsed as an `<a>` element. An `href` that
   * `isSafeUrl` rejects is not parsed and not rendered; use `linkSpec`
   * to admit other schemes.
   */
  link: linkSpec(),

  /** An emphasis mark. Rendered as an `<em>` element. */
  em: markSpec({
    roles: [Role.play(Role.emphasis)],
    parseDOM: [
      { tag: "i" },
      { tag: "em" },
      { style: "font-style=italic" },
      { style: "font-style=normal", clearMark: (mark) => mark.type.name === "em" }
    ],
    toDOM() {
      return emDOM
    }
  }),

  /** A strong mark. Rendered as `<strong>`, parse rules also match `<b>` and `font-weight: bold`. */
  strong: markSpec({
    roles: [Role.play(Role.strong)],
    parseDOM: [
      { tag: "strong" },
      // This works around a Google Docs misbehavior where pasted
      // content will be inexplicably wrapped in `<b>` tags with a
      // font-weight normal.
      { tag: "b", getAttrs: (node: HTMLElement) => node.style.fontWeight !== "normal" },
      { style: "font-weight=400", clearMark: (mark) => mark.type.name === "strong" },
      { style: "font-weight", getAttrs: (value: string) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) }
    ],
    toDOM() {
      return strongDOM
    }
  }),

  /** Code font mark. Represented as a `<code>` element. */
  code: markSpec({
    code: true,
    roles: [Role.play(Role.code)],
    parseDOM: [{ tag: "code" }],
    toDOM() {
      return codeDOM
    }
  })
}

/**
 * This schema roughly corresponds to the document schema used by
 * CommonMark, minus the list elements, which are defined in the
 * `schema-list` module.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const heading = schema.nodeUnsafe("heading", { level: 3 }, [schema.textUnsafe("Title", [schema.markUnsafe("em")])])
 * const doc = schema.nodeUnsafe("doc", undefined, [heading])
 *
 * assert.strictEqual(doc.toString(), 'doc(heading(em("Title")))')
 * assert.strictEqual(schema.nodes.heading.name, "heading")
 * ```
 *
 * @since 0.1.0
 * @category schemas
 */
export const schema = DocSchema.makeUnsafe({ nodes, marks })

/**
 * @since 0.1.0
 * @category schemas
 */
export type BasicSchema = typeof schema
