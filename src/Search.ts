/**
 * Find and replace, ported from `prosemirror-search`: a query, a plugin
 * that highlights its matches, and commands that step through and replace
 * them. A match stays within one textblock.
 *
 * @since 0.11.0
 */

/** @since 0.11.0 */
export * from "./search/query.ts"
/** @since 0.11.0 */
export * from "./search/search.ts"

/**
 * Styles for the matches, from prosemirror-search. Add them to a document
 * with `/ViewCss`'s `injectCSS`, or write your own.
 *
 * @since 0.11.0
 * @category styles
 */
export const searchCSS: string = `.ProseMirror-search-match {
  background-color: #ffff0054;
}

.ProseMirror-active-search-match {
  background-color: #ff6a0054;
}
`
