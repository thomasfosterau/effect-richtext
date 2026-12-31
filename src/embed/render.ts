import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as HashMap from "effect/HashMap"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import { HtmlEnvironment, toHTML } from "../Html.ts"
import {
  type AnySchema,
  type DocumentUrlPolicy,
  DOMSerializer,
  type DOMOutputSpec,
  type Fragment,
  isUrlAllowed,
  type Node,
  safeUrlPolicy,
  sanitizeFragmentUrls
} from "../Model.ts"
import {
  embedKey,
  type EmbedResolver,
  type Embeds,
  type LinkPreview,
  linkCardUrl,
  refLabel,
  resolveEmbeds,
  type ResolveOptions,
  type Resolution,
  type TransclusionRef,
  transclusionRef
} from "./model.ts"
import {
  linkCardAttrs,
  linkCardFallback,
  type TransclusionHref,
  transclusionAttrs,
  transclusionFallback,
  transclusionLink
} from "./schema.ts"

/**
 * Options for rendering embeds.
 *
 * @since 0.9.0
 * @category models
 */
export interface RenderEmbedOptions<Sc extends AnySchema = AnySchema> {
  /** How a transclusion links to what it shows. Defaults to `defaultTransclusionHref`. */
  readonly href?: TransclusionHref
  /** Which links and preview images the HTML may hold. Defaults to `safeUrlPolicy`. */
  readonly urlPolicy?: DocumentUrlPolicy
  /** The serializer for everything other than embeds. Defaults to `DOMSerializer.fromSchema(schema)`. */
  readonly base?: DOMSerializer<Sc>
}

const policyOf = (options: RenderEmbedOptions<any>) => options.urlPolicy ?? safeUrlPolicy

const titleSpec = (title: string, className: string) => ["span", { class: className }, title]

const previewSpec = (url: string, preview: LinkPreview, policy: DocumentUrlPolicy) =>
  [
    "div",
    { class: "link-card", ...linkCardAttrs(url) },
    [
      "a",
      { class: "link-card-link", href: url },
      ...Array.getSomes([
        Option.map(
          Option.filter(preview.image, (src) => isUrlAllowed(policy, src, "image")),
          (src) => ["img", { class: "link-card-image", src, alt: "" }]
        ),
        Option.some([
          "span",
          { class: "link-card-body" },
          titleSpec(
            Option.getOrElse(preview.title, () => url),
            "link-card-title"
          ),
          ...Array.getSomes([
            Option.map(preview.description, (text) => titleSpec(text, "link-card-description")),
            Option.map(preview.siteName, (text) => titleSpec(text, "link-card-site"))
          ])
        ])
      ])
    ]
  ] as const

// The base serializer belongs to one schema; content of another gets its own.
const withoutBase = ({ base: _base, ...rest }: RenderEmbedOptions<any>): RenderEmbedOptions<any> => rest

const schemaOf = (content: Fragment<any, any>, fallback: AnySchema): AnySchema =>
  Option.match(content.firstChild, { onNone: () => fallback, onSome: (first) => first.type.schema })

const element = (document: Document, spec: DOMOutputSpec): Element => {
  const { dom } = DOMSerializer.renderSpecUnsafe(document, spec)
  // SAFETY: an array spec renders as an element, never a text node.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see SAFETY above
  return dom as Element
}

const renderTranscluded = (
  document: Document,
  ref: TransclusionRef,
  resolution: Extract<Resolution, { readonly _tag: "Transcluded" }>,
  schema: AnySchema,
  options: RenderEmbedOptions<any>
): Element => {
  const policy = policyOf(options)
  const { dom, contentDOM } = DOMSerializer.renderSpecUnsafe(document, [
    "div",
    { class: "transclusion", ...transclusionAttrs(ref) },
    ["div", { class: "transclusion-content" }, 0],
    [
      "div",
      { class: "transclusion-source" },
      transclusionLink(ref, { ...options, label: Option.getOrElse(resolution.title, () => refLabel(ref)) })
    ]
  ])
  const inner = schemaOf(resolution.content, schema)
  const serializer = embedSerializer(
    inner,
    resolution.embeds,
    document,
    inner === schema ? options : withoutBase(options)
  )
  serializer.serializeFragment(sanitizeFragmentUrls(policy, resolution.content), { document }, contentDOM)
  // SAFETY: the spec above is an array, so it rendered an element.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see SAFETY above
  return dom as Element
}

/**
 * Render an embed node as an element: what it resolved to, or its
 * fallback link when it failed (with the failure's tag in
 * `data-embed-error`) or isn't in `resolution`.
 *
 * @since 0.9.0
 * @category serialization
 */
export const renderEmbed = (
  document: Document,
  node: Node<any, any>,
  resolution: Option.Option<Resolution>,
  options: RenderEmbedOptions<any> = {}
): Element => {
  const policy = policyOf(options)
  const fallback = (error: Option.Option<string>) => {
    const spec = Option.match(transclusionRef(node), {
      onSome: (ref) => transclusionFallback(ref, options),
      onNone: () =>
        linkCardFallback(
          Option.getOrElse(linkCardUrl(node), () => ""),
          policy
        )
    })
    const rendered = element(document, spec)
    Option.map(error, (tag) => rendered.setAttribute("data-embed-error", tag))
    return rendered
  }
  return Option.match(resolution, {
    onNone: () => fallback(Option.none()),
    onSome: Match.valueTags({
      Failed: ({ error }) => fallback(Option.some(error._tag)),
      Previewed: ({ url, preview }) => element(document, previewSpec(url, preview, policy)),
      Transcluded: (transcluded) => renderTranscluded(document, transcluded.ref, transcluded, node.type.schema, options)
    })
  })
}

/**
 * A `DOMSerializer` that renders the embeds of a fragment as `embeds`
 * resolved them, and everything else as `options.base` does. Nodes of
 * transcluded content are rendered the same way, with their own
 * resolutions.
 *
 * @since 0.9.0
 * @category serialization
 */
export const embedSerializer = <Sc extends AnySchema>(
  schema: Sc,
  embeds: Embeds,
  document: Document,
  options: RenderEmbedOptions<Sc> = {}
): DOMSerializer<Sc> => {
  const base = options.base ?? DOMSerializer.fromSchema(schema)
  const nodes = { ...base.nodes }
  Array.forEach(Record.keys(schema.nodes), (name) => {
    const type = schema.nodes[name]
    const serialize = nodes[name]
    if (type === undefined || serialize === undefined) return
    nodes[name] = (node) =>
      Option.match(embedKey(node), {
        onNone: () => serialize(node),
        onSome: (key) => renderEmbed(document, node, HashMap.get(embeds, key), options)
      })
  })
  return new DOMSerializer(nodes, base.marks)
}

/**
/**
 * Serialize a document to HTML, in `document`, with its embeds as
 * `embeds` resolved them.
 *
 * @since 0.9.0
 * @category serialization
 */
export const embedsToHTML = <Sc extends AnySchema>(
  doc: Node<Sc, any>,
  embeds: Embeds,
  document: Document,
  options: RenderEmbedOptions<Sc> = {}
): string =>
  toHTML(doc, {
    document,
    serializer: embedSerializer(doc.type.schema, embeds, document, options),
    urlPolicy: policyOf(options)
  })

/**
 * Resolve a document's embeds and serialize it to HTML with them, in
 * the `HtmlEnvironment`'s document: the
 * transcluded content and link previews where they resolved, and the
 * fallback links where they didn't.
 *
 * @since 0.9.0
 * @category serialization
 */
export const resolveToHTML = <Sc extends AnySchema>(
  doc: Node<Sc, any>,
  options: RenderEmbedOptions<Sc> & ResolveOptions = {}
): Effect.Effect<string, never, EmbedResolver | HtmlEnvironment> =>
  Effect.gen(function* () {
    const { document } = yield* HtmlEnvironment
    const embeds = yield* resolveEmbeds(doc, options)

    return embedsToHTML(doc, embeds, document, options)
  })
