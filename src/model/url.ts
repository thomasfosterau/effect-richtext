import * as HashSet from "effect/HashSet"
import * as Option from "effect/Option"
import { dataMimeTypeOf, schemeOf } from "../internal/url.ts"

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
 * `https` and `data`. Data URLs are limited to PNG, JPEG, GIF, WebP and
 * AVIF raster images.
 *
 * @since 0.7.0
 * @category urls
 */
export const imageUrlSchemes: ReadonlyArray<string> = ["http", "https", "data"]

const safeDataImageMimeTypes = HashSet.make("image/png", "image/jpeg", "image/gif", "image/webp", "image/avif")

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
   * to widen it. Admitting `javascript` or `vbscript` in a link lets a
   * document run script when the link is followed. Data URLs are limited to
   * safe raster image media types.
   */
  readonly allowedSchemes?: ReadonlyArray<string>
}

/**
 * Whether a URL is safe to put in an `href` or `src`: it is relative (a
 * path, query or fragment), or its scheme is one of the allowed schemes
 * (`linkUrlSchemes` unless `policy.allowedSchemes` says otherwise).
 * The scheme is read the way a browser reads it, so `" JaVa\tscript:"`
 * is a `javascript:` URL. An admitted `data:` URL must have a PNG, JPEG, GIF,
 * WebP or AVIF image media type; other media types and malformed data URLs
 * are refused.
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
  const name = schemeOf(url)
  if (Option.isNone(name)) return true
  if (!(policy.allowedSchemes ?? linkUrlSchemes).includes(name.value)) return false
  return (
    name.value !== "data" ||
    HashSet.has(
      safeDataImageMimeTypes,
      Option.getOrElse(dataMimeTypeOf(url), () => "")
    )
  )
}
