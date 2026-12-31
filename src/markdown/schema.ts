/**
 * The document schema used by CommonMark.
 *
 * @since 0.1.0
 */
// Ported from prosemirror-markdown (MIT, Marijn Haverbeke and others)
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { Content, DocSchema, nodeSpec, Role, type UrlPolicy } from "../Model.ts"
import { imageSpec, linkSpec, marks as basicMarks, nodes as basicNodes } from "../SchemaBasic.ts"
import { bulletList, listItem, orderedList } from "../SchemaList.ts"
import { readIntegerAttribute } from "../internal/integer.ts"

/**
 * The URL policies of a Markdown schema's links and images. Each falls back
 * to the policy of `SchemaBasic`'s `linkSpec` / `imageSpec`.
 *
 * @since 0.9.0
 * @category models
 */
export interface MarkdownUrlPolicy {
  readonly link?: UrlPolicy
  readonly image?: UrlPolicy
}

const tightAttr = { schema: Schema.Boolean, default: false } as const

/**
 * The node specs of a Markdown schema whose images admit the URLs `policy`
 * allows. They are `SchemaBasic`'s and `SchemaList`'s, with the changes
 * prosemirror-markdown makes: headings hold only text and images, code
 * blocks keep their info string as `params`, and lists record whether
 * they are `tight`.
 *
 * @since 0.9.0
 * @category specs
 */
export const makeNodes = (policy: UrlPolicy = {}) => ({
  doc: basicNodes.doc,
  paragraph: basicNodes.paragraph,
  blockquote: basicNodes.blockquote,

  horizontal_rule: nodeSpec({
    ...basicNodes.horizontal_rule,
    toDOM() {
      return ["div", ["hr"]]
    }
  }),

  heading: nodeSpec({
    ...basicNodes.heading,
    content: Content.zeroOrMore(Content.choice("text", "image"))
  }),

  code_block: nodeSpec({
    ...basicNodes.code_block,
    attrs: { params: { schema: Schema.String, default: "" } },
    // The info string's first word is the language, as CommonMark renders it.
    roles: [
      Role.play(Role.codeBlock, {
        set: ({ language }) => ({ params: Option.getOrElse(language, () => "") }),
        get: ({ params }) => ({
          language: Option.liftPredicate(params.trim().split(/\s+/)[0] ?? "", (text) => text !== "")
        })
      })
    ],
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
    ...orderedList,
    content: Content.oneOrMore("list_item"),
    group: "block",
    attrs: { order: orderedList.attrs.order, tight: tightAttr },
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
    ...bulletList,
    content: Content.oneOrMore("list_item"),
    group: "block",
    attrs: { tight: tightAttr },
    parseDOM: [{ tag: "ul", getAttrs: (dom: HTMLElement) => ({ tight: dom.hasAttribute("data-tight") }) }],
    toDOM(node) {
      return ["ul", { "data-tight": node.attrs.tight ? "true" : null }, 0]
    }
  }),

  list_item: nodeSpec({
    ...listItem,
    content: Content.oneOrMore("block")
  }),

  text: basicNodes.text,
  image: imageSpec(policy),
  hard_break: basicNodes.hard_break
})

/**
 * The mark specs of a Markdown schema whose links admit the URLs `policy`
 * allows.
 *
 * @since 0.9.0
 * @category specs
 */
export const makeMarks = (policy: UrlPolicy = {}) => ({
  em: basicMarks.em,
  strong: basicMarks.strong,
  link: linkSpec(policy),
  code: basicMarks.code
})

/**
 * The node specs of the Markdown schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const nodes = makeNodes()

/**
 * The mark specs of the Markdown schema.
 *
 * @since 0.1.0
 * @category specs
 */
export const marks = makeMarks()

/**
 * A Markdown document schema with its own link and image URL policies.
 * `schema` is `makeSchema()`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { linkUrlSchemes } from "@thomasfosterau/effect-richtext/Model"
 * import { MarkdownParser, makeSchema } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const schema = makeSchema({ link: { allowedSchemes: [...linkUrlSchemes, "tel"] } })
 * assert.ok(schema.marks.link.spec.roles)
 * ```
 *
 * @since 0.9.0
 * @category schemas
 */
export const makeSchema = (policy: MarkdownUrlPolicy = {}) =>
  DocSchema.makeUnsafe({ nodes: makeNodes(policy.image), marks: makeMarks(policy.link) })

/**
 * Document schema for the data model used by CommonMark.
 *
 * @since 0.1.0
 * @category schemas
 */
export const schema = makeSchema()

/**
 * @since 0.1.0
 * @category schemas
 */
export type MarkdownSchema = typeof schema
