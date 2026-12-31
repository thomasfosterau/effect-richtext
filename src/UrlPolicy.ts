/**
 * URL policies: which URLs a document may hold in the nodes and marks
 * that play `Role.link` and `Role.image`. `DocFromJSON`, `Html.toHTML`
 * and `Html.fromHTML`, `MarkdownParser` and the view's clipboard apply
 * `safe` by default.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as UrlPolicy from "@thomasfosterau/effect-richtext/UrlPolicy"
 *
 * assert.ok(UrlPolicy.isAllowed(UrlPolicy.safe, "https://example.com"))
 * assert.ok(!UrlPolicy.isAllowed(UrlPolicy.safe, " JaVa\tscript:alert(1)"))
 * assert.ok(UrlPolicy.isAllowed(UrlPolicy.safe, "data:image/png;base64,AAAA", "image"))
 *
 * const httpsOnly = UrlPolicy.make({ schemes: ["https"], allowRelative: false })
 * assert.ok(!UrlPolicy.isAllowed(httpsOnly, "/notes"))
 * ```
 *
 * @since 0.9.0
 */
import * as Schema from "effect/Schema"
import {
  type DisallowedUrl as ModelDisallowedUrl,
  type DocumentUrlPolicy,
  findDisallowedUrl,
  isUrlAllowed,
  safeUrlPolicy,
  sanitizeFragmentUrls,
  sanitizeSliceUrls,
  sanitizeUrls,
  unrestrictedUrlPolicy
} from "./Model.ts"

/**
 * A URL policy.
 *
 * @since 0.9.0
 * @category models
 */
export type UrlPolicy = DocumentUrlPolicy

/**
 * A URL a policy refused, and its JSON path in the document.
 *
 * @since 0.9.0
 * @category models
 */
export type DisallowedUrl = ModelDisallowedUrl

/**
 * Relative URLs, `http:`, `https:`, `mailto:` and `tel:` in links;
 * relative URLs, `http:`, `https:` and safe raster `data:` images. The default.
 *
 * @since 0.9.0
 * @category policies
 */
export const safe: UrlPolicy = safeUrlPolicy

/**
 * Every URL: documents are left as they are.
 *
 * @since 0.9.0
 * @category policies
 */
export const unrestricted: UrlPolicy = unrestrictedUrlPolicy

/**
 * Options for `make`.
 *
 * @since 0.9.0
 * @category policies
 */
export interface MakeOptions {
  /** Schemes admitted in links, lowercase without the colon. Defaults to `safe`'s. */
  readonly schemes?: ReadonlyArray<string>
  /** Schemes admitted in images. Defaults to `http` and `https`, plus `data` when `allowDataImages`. */
  readonly imageSchemes?: ReadonlyArray<string>
  /** Whether relative URLs are admitted. Defaults to `true`. */
  readonly allowRelative?: boolean
  /** Whether safe raster `data:` URLs are admitted in images. Defaults to `true`. */
  readonly allowDataImages?: boolean
}

/**
 * Make a policy. Admitting `javascript` or `vbscript` in a link lets a
 * document run script when the link is followed. Data URLs are limited to
 * safe raster image media types.
 *
 * @since 0.9.0
 * @category policies
 */
export const make = (options: MakeOptions = {}): UrlPolicy => {
  const schemes = options.schemes ?? safe.linkSchemes
  const images = options.imageSchemes ?? ["http", "https"]
  return {
    linkSchemes: schemes,
    imageSchemes: options.allowDataImages === false || images.includes("data") ? images : [...images, "data"],
    allowRelative: options.allowRelative ?? true,
    enabled: true
  }
}

/**
 * Whether a policy admits a URL as a link (the default) or an image.
 *
 * @since 0.9.0
 * @category checks
 */
export const isAllowed: (policy: UrlPolicy, url: string, kind?: "link" | "image") => boolean = isUrlAllowed

/**
 * A string schema that admits only the URLs a policy allows, for a
 * schema-specific URL attribute (an embed's `src`, say).
 *
 * @since 0.9.0
 * @category schemas
 */
export const Url = (policy: UrlPolicy, kind: "link" | "image" = "link"): Schema.String =>
  Schema.String.check(Schema.makeFilter((url) => isUrlAllowed(policy, url, kind) || `Disallowed ${kind} URL`))

/**
 * The first URL in a node that a policy refuses.
 *
 * @since 0.9.0
 * @category checks
 */
export const findDisallowed = findDisallowedUrl

/**
 * Remove the link marks, and link and image nodes, whose URLs a policy
 * refuses from a node.
 *
 * @since 0.9.0
 * @category sanitizing
 */
export const sanitize = sanitizeUrls

/**
 * `sanitize` for a fragment.
 *
 * @since 0.9.0
 * @category sanitizing
 */
export const sanitizeFragment = sanitizeFragmentUrls

/**
 * `sanitize` for a slice.
 *
 * @since 0.9.0
 * @category sanitizing
 */
export const sanitizeSlice = sanitizeSliceUrls
