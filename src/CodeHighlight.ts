/**
 * Syntax highlighting for code blocks: a `Highlighter` seam the host
 * fills with any engine, small regular-expression grammars as a
 * default, editor decorations that follow edits, and a serializer that
 * writes token spans into HTML so pages need no script.
 *
 * @since 0.9.0
 */
import { defineNodeSpec, definePlugin, Priority, union, withPriority } from "./Extensions.ts"
import type { Highlighter } from "./code-highlight/highlighter.ts"
import { codeHighlight } from "./code-highlight/plugin.ts"
import { codeBlockSpec } from "./code-highlight/schema.ts"

/**
 * @since 0.9.0
 */
export * from "./code-highlight/grammars.ts"
/**
 * @since 0.9.0
 */
export * from "./code-highlight/highlighter.ts"
/**
 * @since 0.9.0
 */
export * from "./code-highlight/plugin.ts"
/**
 * @since 0.9.0
 */
export * from "./code-highlight/schema.ts"

/**
 * Code highlighting for `/Extensions`: `code_block` becomes
 * `codeBlockSpec`, with its `language` attribute, and the
 * `codeHighlight` plugin highlights it.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { defineCodeHighlight, regexHighlighter, rust } from "@thomasfosterau/effect-richtext/CodeHighlight"
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 *
 * const editor = createEditorUnsafe(
 *   union(defineBasicExtension(), defineCodeHighlight({ highlighter: regexHighlighter([rust]) }))
 * )
 * const block = editor.schema.nodes.code_block.createUnsafe({ language: "rust" }, editor.schema.textUnsafe("fn main() {}"))
 * assert.strictEqual(block.attrs.language, "rust")
 * ```
 *
 * @since 0.9.0
 * @category extensions
 */
export const defineCodeHighlight = (options: { readonly highlighter: Highlighter }) =>
  union(withPriority(defineNodeSpec("code_block", codeBlockSpec), Priority.high), definePlugin(codeHighlight(options)))
