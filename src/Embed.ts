/**
 * Embedded content: transclusions, which show another document (or one
 * block of it) inside this one, and link cards, which show a URL as a
 * preview. The document stores only the reference; a resolver the host
 * provides finds what it points at.
 *
 * @since 0.9.0
 */
import { defineNodeSpec, definePlugin, union } from "./Extensions.ts"
import { linkCardSpec, transclusionNodeSpec } from "./embed/schema.ts"
import { embedViewPlugin, type EmbedViewOptions } from "./embed/view.ts"

/**
 * @since 0.9.0
 */
export * from "./embed/model.ts"

/**
 * @since 0.9.0
 */
export * from "./embed/render.ts"

/**
 * @since 0.9.0
 */
export * from "./embed/schema.ts"

/**
 * @since 0.9.0
 */
export * from "./embed/view.ts"

/**
 * Embeds for an editor: the `transclusion` and `link_card` nodes, and
 * `EmbedView` for both, resolving through `options.resolver`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { defineEmbeds, EmbedNotFound } from "@thomasfosterau/effect-richtext/Embed"
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 *
 * const editor = createEditorUnsafe(
 *   union(
 *     defineBasicExtension(),
 *     defineEmbeds({
 *       resolver: {
 *         transclusion: (ref) => Effect.fail(new EmbedNotFound({ reference: ref.docId })),
 *         linkCard: (url) => Effect.fail(new EmbedNotFound({ reference: url }))
 *       }
 *     })
 *   )
 * )
 * const card = editor.schema.nodes.link_card.createUnsafe({ url: "https://example.com/" })
 * assert.strictEqual(card.attrs.url, "https://example.com/")
 * ```
 *
 * @since 0.9.0
 * @category extensions
 */
export const defineEmbeds = (options: EmbedViewOptions & { readonly nodeView?: boolean }) =>
  union(
    defineNodeSpec("transclusion", transclusionNodeSpec(options)),
    defineNodeSpec("link_card", linkCardSpec),
    definePlugin(options.nodeView === false ? [] : [embedViewPlugin(options)])
  )

/**
 * Styles for embeds: a framed transclusion with its source link
 * beneath, a link card with its image beside its text, and a muted
 * placeholder and fallback.
 *
 * @since 0.9.0
 * @category styles
 */
export const embedCSS: string = `.transclusion { border-left: 3px solid #ccc; padding-left: 0.75em; margin: 1em 0; }
.transclusion-source { font-size: 0.85em; opacity: 0.8; }
.link-card-link { display: flex; gap: 0.75em; border: 1px solid #ddd; border-radius: 6px; padding: 0.5em; text-decoration: none; color: inherit; }
.link-card-image { width: 6em; height: 6em; object-fit: cover; border-radius: 4px; }
.link-card-body { display: flex; flex-direction: column; min-width: 0; }
.link-card-title { font-weight: 600; }
.link-card-description, .link-card-site { font-size: 0.85em; opacity: 0.8; }
.embed-placeholder, .transclusion-fallback, .link-card-fallback { opacity: 0.7; }
.embed-node.ProseMirror-selectednode { outline: 2px solid #8cf; }
`
