/**
 * The document schema used by CommonMark.
 *
 * @since 0.1.0
 */
// Ported from prosemirror-markdown (MIT, Marijn Haverbeke and others)
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import { Content, DocSchema, imageUrlSchemes, isSafeUrl, markSpec, nodeSpec, Role } from "../Model.ts"
import { readIntegerAttribute } from "../internal/integer.ts"

const imagePolicy = { allowedSchemes: imageUrlSchemes }

/**
 * The node specs of the Markdown schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const nodes = {
  doc: nodeSpec({
    content: Content.oneOrMore("block")
  }),

  paragraph: nodeSpec({
    content: Content.zeroOrMore("inline"),
    group: "block",
    parseDOM: [{ tag: "p" }],
    toDOM() {
      return ["p", 0]
    }
  }),

  blockquote: nodeSpec({
    content: Content.oneOrMore("block"),
    group: "block",
    parseDOM: [{ tag: "blockquote" }],
    toDOM() {
      return ["blockquote", 0]
    }
  }),

  horizontal_rule: nodeSpec({
    group: "block",
    parseDOM: [{ tag: "hr" }],
    toDOM() {
      return ["div", ["hr"]]
    }
  }),

  heading: nodeSpec({
    attrs: { level: { schema: S.Int, default: 1 } },
    content: Content.zeroOrMore(Content.choice("text", "image")),
    group: "block",
    defining: true,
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

  code_block: nodeSpec({
    content: Content.zeroOrMore("text"),
    group: "block",
    code: true,
    defining: true,
    marks: "",
    attrs: { params: { schema: S.String, default: "" } },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (node: HTMLElement) => ({ params: node.getAttribute("data-params") || "" })
      }
    ],
    toDOM(node) {
      return ["pre", node.attrs.params ? { "data-params": node.attrs.params } : {}, ["code", 0]]
    }
  }),

  ordered_list: nodeSpec({
    content: Content.oneOrMore("list_item"),
    group: "block",
    attrs: {
      order: { schema: S.Int, default: 1 },
      tight: { schema: S.Boolean, default: false }
    },
    parseDOM: [
      {
        tag: "ol",
        getAttrs(dom: HTMLElement) {
          return {
            order: readIntegerAttribute(dom.getAttribute("start") ?? "", 1),
            tight: dom.hasAttribute("data-tight")
          }
        }
      }
    ],
    toDOM(node) {
      return [
        "ol",
        {
          start: node.attrs.order == 1 ? null : node.attrs.order,
          "data-tight": node.attrs.tight ? "true" : null
        },
        0
      ]
    }
  }),

  bullet_list: nodeSpec({
    content: Content.oneOrMore("list_item"),
    group: "block",
    attrs: { tight: { schema: S.Boolean, default: false } },
    parseDOM: [{ tag: "ul", getAttrs: (dom: HTMLElement) => ({ tight: dom.hasAttribute("data-tight") }) }],
    toDOM(node) {
      return ["ul", { "data-tight": node.attrs.tight ? "true" : null }, 0]
    }
  }),

  list_item: nodeSpec({
    content: Content.oneOrMore("block"),
    defining: true,
    parseDOM: [{ tag: "li" }],
    toDOM() {
      return ["li", 0]
    }
  }),

  text: nodeSpec({
    group: "inline"
  }),

  image: nodeSpec({
    inline: true,
    attrs: {
      src: S.String,
      alt: { schema: S.NullOr(S.String), default: null },
      title: { schema: S.NullOr(S.String), default: null }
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
          if (!isSafeUrl(src, imagePolicy)) return false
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
      return ["img", { src: isSafeUrl(src, imagePolicy) ? src : null, alt, title }]
    }
  }),

  hard_break: nodeSpec({
    inline: true,
    group: "inline",
    selectable: false,
    parseDOM: [{ tag: "br" }],
    toDOM() {
      return ["br"]
    }
  })
}

/**
 * The mark specs of the Markdown schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const marks = {
  em: markSpec({
    parseDOM: [
      { tag: "i" },
      { tag: "em" },
      { style: "font-style=italic" },
      { style: "font-style=normal", clearMark: (m) => m.type.name === "em" }
    ],
    toDOM() {
      return ["em"]
    }
  }),

  strong: markSpec({
    parseDOM: [
      { tag: "strong" },
      { tag: "b", getAttrs: (node: HTMLElement) => node.style.fontWeight !== "normal" },
      { style: "font-weight=400", clearMark: (m) => m.type.name === "strong" },
      { style: "font-weight", getAttrs: (value: string) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) }
    ],
    toDOM() {
      return ["strong"]
    }
  }),

  link: markSpec({
    attrs: {
      href: S.String,
      title: { schema: S.NullOr(S.String), default: null }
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
          return isSafeUrl(href) ? { href, title: dom.getAttribute("title") } : false
        }
      }
    ],
    toDOM(node) {
      const { href, title } = node.attrs
      return ["a", { href: isSafeUrl(href) ? href : null, title }]
    }
  }),

  code: markSpec({
    code: true,
    parseDOM: [{ tag: "code" }],
    toDOM() {
      return ["code"]
    }
  })
}

/**
 * Document schema for the data model used by CommonMark.
 *
 * @since 0.1.0
 * @category schemas
 */
export const schema = DocSchema.makeUnsafe({ nodes, marks })

/**
 * @since 0.1.0
 * @category schemas
 */
export type MarkdownSchema = typeof schema
