/**
 * Maths in documents: a presentation AST stored in the document, a
 * TeX-like syntax to type and write it, MathML to render it, and the
 * nodes, Markdown, input rules and node view that put it in an editor.
 *
 * @since 0.9.0
 */
import { defineNodeSpec, definePlugin, union } from "./Extensions.ts"
import { inputRules } from "./InputRules.ts"
import { mathBlockSpec, mathInlineSpec, mathInputRules, mathViewPlugin } from "./maths/schema.ts"

/**
 * @since 0.9.0
 */
export * from "./maths/ast.ts"

/**
 * @since 0.9.0
 */
export * from "./maths/mathml.ts"

/**
 * @since 0.9.0
 */
export * from "./maths/schema.ts"

/**
 * @since 0.9.0
 */
export * from "./maths/tex.ts"

/**
 * Options for `defineMaths`.
 *
 * @since 0.9.0
 * @category models
 */
export interface DefineMathsOptions {
  /** Whether to add the maths input rules (`$…$`, and `$$ ` in an empty paragraph). Defaults to `true`. */
  readonly inputRules?: boolean
  /** Whether to edit maths nodes with `MathView`. Defaults to `true`. */
  readonly nodeView?: boolean
}

/**
 * Maths for an editor: the `math_inline` and `math_block` nodes, their
 * input rules and their node view.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 * import { defineMaths, parseTexUnsafe } from "@thomasfosterau/effect-richtext/Maths"
 *
 * const editor = createEditorUnsafe(union(defineBasicExtension(), defineMaths()))
 * const maths = editor.schema.nodes.math_block.createUnsafe({ math: parseTexUnsafe("e^{i\\pi} + 1 = 0") })
 * assert.strictEqual(maths.textContent, "e^{i\\pi} + 1 = 0")
 * ```
 *
 * @since 0.9.0
 * @category extensions
 */
export const defineMaths = (options: DefineMathsOptions = {}) =>
  union(
    defineNodeSpec("math_inline", mathInlineSpec),
    defineNodeSpec("math_block", mathBlockSpec),
    definePlugin(options.inputRules === false ? [] : [inputRules({ rules: mathInputRules })]),
    definePlugin(options.nodeView === false ? [] : [mathViewPlugin()])
  )

/**
 * Styles for `MathView`: the TeX field under the rendered maths, and the
 * outline of a selected maths node.
 *
 * @since 0.9.0
 * @category styles
 */
export const mathsCSS: string = `.math-node.ProseMirror-selectednode { outline: 2px solid #8cf; }
.math-inline .math-source { display: inline-block; vertical-align: middle; min-width: 4em; resize: none; field-sizing: content; }
.math-display .math-source { display: block; width: 100%; box-sizing: border-box; font-family: monospace; }
`
