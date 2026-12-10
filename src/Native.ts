/**
 * Documents and schemas as plain JSON for code that can't run this
 * package: native renderers and editors in Swift, Kotlin or C#. A
 * schema becomes a `SchemaManifest` (content automata, mark rules,
 * flags, roles), and a document becomes render JSON (its stored JSON
 * plus each node's and mark's role views). The repository's
 * `native/fixtures` hold golden files of both that every native package
 * is tested against.
 *
 * @since 0.6.0
 */

/** @since 0.6.0 */
export * from "./native/manifest.ts"
/** @since 0.6.0 */
export * from "./native/render.ts"
