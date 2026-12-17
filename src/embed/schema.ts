import * as Option from "effect/Option"
import * as S from "effect/Schema"
import type { NodeSerializer } from "../Markdown.ts"
import { type DocumentUrlPolicy, isUrlAllowed, type Node, nodeSpec, Role, safeUrlPolicy } from "../Model.ts"
import {
  linkCardRole,
  linkCardUrl,
  refLabel,
  type TransclusionRef,
  transclusionRef,
  transclusionRole
} from "./model.ts"

/**
 * How a transclusion's reference becomes a link, for fallbacks and
 * Markdown.
 *
 * @since 0.9.0
 * @category models
 */
export type TransclusionHref = (ref: TransclusionRef) => string

/**
 * The default `TransclusionHref`: the document id as a relative URL,
 * with the block id as its fragment (`notes/a#b1`).
 *
 * @since 0.9.0
 * @category links
 */
export const defaultTransclusionHref: TransclusionHref = (ref) =>
  encodeURI(ref.docId) + Option.match(ref.blockId, { onNone: () => "", onSome: (id) => `#${encodeURIComponent(id)}` })

/**
 * Options for `transclusionNodeSpec`.
 *
 * @since 0.9.0
 * @category models
 */
export interface TransclusionSpecOptions {
  /** How the unresolved node links to what it shows. Defaults to `defaultTransclusionHref`. */
  readonly href?: TransclusionHref
  /** Which links the fallback may hold. Defaults to `safeUrlPolicy`. */
  readonly urlPolicy?: DocumentUrlPolicy
}

/**
 * A URL as a link the policy admits, or `None`.
 *
 * @since 0.9.0
 * @category links
 */
export const allowedHref = (policy: DocumentUrlPolicy, url: string): Option.Option<string> =>
  Option.liftPredicate(url, (candidate) => isUrlAllowed(policy, candidate, "link"))

const linkOrText = (policy: DocumentUrlPolicy, url: string, label: string, className: string) =>
  Option.match(allowedHref(policy, url), {
    onNone: () => ["span", { class: className }, label],
    onSome: (href) => ["a", { class: className, href }, label]
  })

/**
 * The attributes the HTML of a transclusion carries, from which
 * `transclusionNodeSpec` parses it back.
 *
 * @since 0.9.0
 * @category serialization
 */
export const transclusionAttrs = (ref: TransclusionRef) => ({
  "data-transclusion": "",
  "data-doc-id": ref.docId,
  ...Option.match(ref.blockId, { onNone: () => ({}), onSome: (id) => ({ "data-block-id": id }) })
})

/**
 * The attributes the HTML of a link card carries.
 *
 * @since 0.9.0
 * @category serialization
 */
export const linkCardAttrs = (url: string) => ({
  "data-link-card": "",
  "data-url": url
})

/**
 * A link to what a transclusion shows, labelled with its reference (or
 * `options.label`); text when the policy refuses the link.
 *
 * @since 0.9.0
 * @category serialization
 */
export const transclusionLink = (
  ref: TransclusionRef,
  options: TransclusionSpecOptions & { readonly label?: string } = {}
) =>
  linkOrText(
    options.urlPolicy ?? safeUrlPolicy,
    (options.href ?? defaultTransclusionHref)(ref),
    options.label ?? refLabel(ref),
    "transclusion-link"
  )

/**
 * A transclusion's fallback: `transclusionLink` in a block that parses
 * back to the transclusion.
 *
 * @since 0.9.0
 * @category serialization
 */
export const transclusionFallback = (ref: TransclusionRef, options: TransclusionSpecOptions = {}) =>
  [
    "div",
    { class: "transclusion transclusion-fallback", ...transclusionAttrs(ref) },
    transclusionLink(ref, options)
  ] as const

/**
 * A link card's fallback: the URL as a plain link (as text when the
 * policy refuses it).
 *
 * @since 0.9.0
 * @category serialization
 */
export const linkCardFallback = (url: string, policy: DocumentUrlPolicy = safeUrlPolicy) =>
  [
    "div",
    { class: "link-card link-card-fallback", ...linkCardAttrs(url) },
    linkOrText(policy, url, url, "link-card-link")
  ] as const

const getString = (element: HTMLElement, name: string): Option.Option<string> =>
  Option.fromNullishOr(element.getAttribute(name))

/**
 * A transclusion node spec: a block atom holding a document id and an
 * optional block id. Unresolved, it renders as a link to what it shows;
 * `embedSerializer` and `EmbedView` render what it resolves to.
 *
 * @since 0.9.0
 * @category schema
 */
export const transclusionNodeSpec = (options: TransclusionSpecOptions = {}) =>
  nodeSpec({
    group: "block",
    atom: true,
    selectable: true,
    draggable: true,
    attrs: { docId: { schema: S.String }, blockId: { schema: S.NullOr(S.String), default: null } },
    roles: [
      Role.play(transclusionRole, {
        set: ({ docId, blockId }) => ({ docId, blockId: Option.getOrNull(blockId) }),
        get: ({ docId, blockId }) => ({ docId, blockId: Option.fromNullishOr(blockId) })
      })
    ],
    parseDOM: [
      {
        tag: "div[data-transclusion]",
        getAttrs: (element: HTMLElement) =>
          Option.match(getString(element, "data-doc-id"), {
            onNone: () => false as const,
            onSome: (docId) => ({ docId, blockId: Option.getOrNull(getString(element, "data-block-id")) })
          })
      }
    ],
    toDOM: (node: Node<any, any>) =>
      Option.match(transclusionRef(node), {
        onNone: () => ["div"],
        onSome: (ref) => transclusionFallback(ref, options)
      })
  })

/**
 * `transclusionNodeSpec` with the default links.
 *
 * @since 0.9.0
 * @category schema
 */
export const transclusionSpec = transclusionNodeSpec()

/**
 * A link card node spec: a block atom holding a URL. Unresolved, it
 * renders as a plain link; `embedSerializer` and `EmbedView` render the
 * preview.
 *
 * @since 0.9.0
 * @category schema
 */
export const linkCardSpec = nodeSpec({
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  attrs: { url: { schema: S.String } },
  roles: [Role.play(linkCardRole, { set: ({ url }) => ({ url }), get: ({ url }) => ({ url }) })],
  parseDOM: [
    {
      tag: "div[data-link-card]",
      getAttrs: (element: HTMLElement) =>
        Option.match(
          Option.orElse(getString(element, "data-url"), () =>
            Option.flatMapNullishOr(Option.fromNullishOr(element.querySelector("a")), (a) => a.getAttribute("href"))
          ),
          { onNone: () => false as const, onSome: (url) => ({ url }) }
        )
    }
  ],
  toDOM: (node: Node<any, any>) => linkCardFallback(Option.getOrElse(linkCardUrl(node), () => ""))
})

/**
 * The embed node specs, keyed by their conventional names.
 *
 * @since 0.9.0
 * @category schema
 */
export const embedNodes = { transclusion: transclusionSpec, link_card: linkCardSpec }

// Spaces and control characters end a destination, and `<` opens the
// angle-bracket form, so they are percent-encoded or escaped.
const escapeDestination = (url: string): string =>
  url
    .replace(/[\\()"<>]/g, "\\$&")
    // oxlint-disable-next-line no-control-regex -- control characters are what it encodes
    .replace(/[\u0000-\u0020\u007f]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))

/**
 * Options for `embedToMarkdown`.
 *
 * @since 0.9.0
 * @category models
 */
export interface EmbedMarkdownOptions {
  /** How a transclusion links to what it shows. Defaults to `defaultTransclusionHref`. */
  readonly href?: TransclusionHref
  /** Which links may be written. Defaults to `safeUrlPolicy`; a refused one is written as text. */
  readonly urlPolicy?: DocumentUrlPolicy
}

/**
 * The Markdown serializers `embedToMarkdown` makes.
 *
 * @since 0.9.0
 * @category markdown
 */
export interface EmbedMarkdownSerializers {
  readonly transclusion: NodeSerializer
  readonly link_card: NodeSerializer
}

/**
 * The `MarkdownSerializer` node serializers for embeds: each is written
 * as a link in a paragraph of its own, a transclusion as
 * `[docId#blockId](href)` and a link card as `<url>`.
 *
 * @since 0.9.0
 * @category markdown
 */
export const embedToMarkdown = (options: EmbedMarkdownOptions = {}): EmbedMarkdownSerializers => {
  const policy = options.urlPolicy ?? safeUrlPolicy
  const href = options.href ?? defaultTransclusionHref
  const link = (state: Parameters<NodeSerializer>[0], url: string, label: Option.Option<string>) =>
    Option.match(allowedHref(policy, url), {
      onNone: () => state.text(Option.getOrElse(label, () => url)),
      onSome: (allowed) =>
        Option.match(label, {
          onNone: () => state.write(`<${allowed.replace(/[<>\s]/g, encodeURIComponent)}>`),
          onSome: (text) => state.write(`[${state.esc(text)}](${escapeDestination(allowed)})`)
        })
    })
  return {
    transclusion: (state, node) => {
      Option.map(transclusionRef(node), (ref) => link(state, href(ref), Option.some(refLabel(ref))))
      state.closeBlock(node)
    },
    link_card: (state, node) => {
      Option.map(linkCardUrl(node), (url) => link(state, url, Option.none()))
      state.closeBlock(node)
    }
  }
}
