/**
 * The URL schemes that `isSafeUrl` admits by default, and the stock
 * schemas admit in a link's `href`: `http`, `https` and `mailto`.
 * Relative URLs and fragments are always admitted.
 *
 * @since 0.7.0
 * @category urls
 */
export const linkUrlSchemes: ReadonlyArray<string> = ["http", "https", "mailto"]

/**
 * The URL schemes the stock schemas admit in an image's `src`: `http`,
 * `https` and `data` (an `<img>` runs no script, whatever its `data:`
 * media type).
 *
 * @since 0.7.0
 * @category urls
 */
export const imageUrlSchemes: ReadonlyArray<string> = ["http", "https", "data"]

/**
 * Options for `isSafeUrl`.
 *
 * @since 0.7.0
 * @category urls
 */
export interface UrlPolicy {
  /**
   * The schemes to admit, lowercase and without the colon. Replaces
   * the default (`linkUrlSchemes`), so pass `[...linkUrlSchemes, "tel"]`
   * to widen it. Admitting `javascript`, `vbscript` or `data` in a link lets a
   * document run script when the link is followed.
   */
  readonly allowedSchemes?: ReadonlyArray<string>
}

// Browsers drop tab, LF and CR anywhere in a URL, and leading C0 controls
// and spaces, before reading its scheme.
const ignoredAnywhere = /[\t\n\r]/g
// oxlint-disable-next-line no-control-regex -- the URL standard strips leading C0 controls
const leadingControls = /^[\u0000-\u0020]+/
const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/

/**
 * Whether a URL is safe to put in an `href` or `src`: it is relative (a
 * path, query or fragment), or its scheme is one of the allowed schemes
 * (`linkUrlSchemes` unless `policy.allowedSchemes` says otherwise).
 * The scheme is read the way a browser reads it, so `" JaVa\tscript:"`
 * is a `javascript:` URL.
 *
 * The stock schemas (`SchemaBasic`, `compat/schema-basic` and the
 * Markdown schema) check link and image URLs with it when parsing and
 * rendering; a schema of your own should do the same.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { isSafeUrl } from "@thomasfosterau/effect-richtext/Model"
 *
 * assert.ok(isSafeUrl("https://example.com"))
 * assert.ok(isSafeUrl("/docs#intro"))
 * assert.ok(!isSafeUrl("javascript:alert(1)"))
 * assert.ok(isSafeUrl("tel:+61400000000", { allowedSchemes: ["tel"] }))
 * ```
 *
 * @since 0.7.0
 * @category urls
 */
export const isSafeUrl = (url: string, policy: UrlPolicy = {}): boolean => {
  const name = scheme.exec(url.replace(ignoredAnywhere, "").replace(leadingControls, ""))?.[1]
  return name === undefined || (policy.allowedSchemes ?? linkUrlSchemes).includes(name.toLowerCase())
}
