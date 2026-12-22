import * as Option from "effect/Option"
import type { MarkdownIt, StateBlock, StateInline } from "markdown-it"
import { InputRule } from "../InputRules.ts"
import type { NodeSerializer, ParseSpec } from "../Markdown.ts"
import { DOMSerializer, type Node, nodeSpec } from "../Model.ts"
import { NodeSelection, Plugin } from "../State.ts"
import type { EditorView, NodeView } from "../View.ts"
import { MathNode, row } from "./ast.ts"
import { fromMathML, mathToDOM } from "./mathml.ts"
import { parseTexLenient, toTex } from "./tex.ts"

const emptyMath: MathNode = row([])

const mathAttrs = { math: { schema: MathNode, default: emptyMath } }

/**
 * The spec of an inline maths node, `math_inline` by convention: an atom
 * holding a `MathNode` in its `math` attribute, rendered as a
 * `<math display="inline">` element and parsed back from one.
 *
 * @since 0.9.0
 * @category schema
 */
export const mathInlineSpec = nodeSpec({
  group: "inline",
  inline: true,
  atom: true,
  attrs: mathAttrs,
  parseDOM: [
    {
      tag: "math",
      getAttrs: (element: HTMLElement) =>
        element.getAttribute("display") === "block" ? false : { math: fromMathML(element) }
    }
  ],
  toDOM: (node: Node<any, any>) => mathToDOM(node.attrs.math, "inline"),
  leafText: (node: Node<any, any>) => toTex(node.attrs.math)
})

/**
 * The spec of a display maths node, `math_block` by convention: like
 * `mathInlineSpec`, as a block rendered as `<math display="block">`.
 *
 * @since 0.9.0
 * @category schema
 */
export const mathBlockSpec = nodeSpec({
  group: "block",
  atom: true,
  attrs: mathAttrs,
  parseDOM: [
    {
      tag: "math",
      priority: 60,
      getAttrs: (element: HTMLElement) =>
        element.getAttribute("display") === "block" ? { math: fromMathML(element) } : false
    }
  ],
  toDOM: (node: Node<any, any>) => mathToDOM(node.attrs.math, "block"),
  leafText: (node: Node<any, any>) => toTex(node.attrs.math)
})

/**
 * The node specs for maths, keyed by their conventional names.
 *
 * @since 0.9.0
 * @category schema
 */
export const mathNodes = { math_inline: mathInlineSpec, math_block: mathBlockSpec }

// Whether an odd number of backslashes precedes the character at `pos`.
const isEscaped = (src: string, pos: number): boolean => {
  let start = pos
  // oxlint-disable-next-line effect/imperative-loops -- counting escapes before the `$`
  while (src.charAt(start - 1) === "\\") start--
  return (pos - start) % 2 === 1
}

// `$…$`: the opening `$` is not followed by a space, the closing one not
// preceded by a space nor followed by a digit, so prices stay text. Only the
// next `$` can close: scanning past it would join a price to later maths.
const inlineMath = (state: StateInline, silent: boolean): boolean => {
  const src = state.src
  const start = state.pos
  if (src.charCodeAt(start) !== 0x24 || src.charCodeAt(start + 1) === 0x24) return false
  if (/\s/.test(src.charAt(start + 1)) || start + 1 >= state.posMax) return false
  let end = src.indexOf("$", start + 1)
  // oxlint-disable-next-line effect/imperative-loops -- a markdown-it rule scans its source
  while (end >= 0 && isEscaped(src, end)) end = src.indexOf("$", end + 1)
  if (end < 0 || end >= state.posMax) return false
  if (/\s/.test(src.charAt(end - 1)) || /\d/.test(src.charAt(end + 1))) return false
  if (!silent) {
    const token = state.push("math_inline", "math", 0)
    token.markup = "$"
    token.content = src.slice(start + 1, end)
  }
  state.pos = end + 1
  return true
}

// `$$` on a line of its own (or opening the line), up to the `$$` that
// ends a line.
const blockMath = (state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean => {
  const lineText = (line: number) => state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line])
  if (state.sCount[startLine] - state.blkIndent >= 4) return false
  const first = lineText(startLine)
  if (!first.startsWith("$$")) return false
  if (silent) return true
  const rest = first.slice(2)
  const lines: Array<string> = []
  let line = startLine
  let closed = rest.trimEnd().endsWith("$$") && rest.trim().length >= 2
  if (closed) lines.push(rest.trimEnd().slice(0, -2))
  else if (rest.trim() !== "") lines.push(rest)
  // oxlint-disable-next-line effect/imperative-loops -- a markdown-it rule scans its lines
  while (!closed) {
    line++
    if (line >= endLine) break
    const text = lineText(line)
    if (text.trimEnd().endsWith("$$")) {
      const before = text.trimEnd().slice(0, -2)
      if (before.trim() !== "") lines.push(before)
      closed = true
    } else lines.push(text)
  }
  state.line = line + 1
  const token = state.push("math_block", "math", 0)
  token.block = true
  token.markup = "$$"
  token.content = lines.join("\n")
  token.map = [startLine, state.line]
  return true
}

/**
 * A markdown-it plugin that reads `$…$` as inline maths and `$$…$$` as
 * display maths, as `math_inline` and `math_block` tokens. Use it with
 * `mathMarkdownTokens` in a `MarkdownParser`.
 *
 * @since 0.9.0
 * @category markdown
 */
export const mathMarkdownIt = (md: MarkdownIt): void => {
  md.inline.ruler.after("escape", "math_inline", inlineMath)
  md.block.ruler.after("blockquote", "math_block", blockMath, {
    alt: ["paragraph", "reference", "blockquote", "list"]
  })
}

/**
 * The `MarkdownParser` token rules for the tokens `mathMarkdownIt` adds,
 * parsing their TeX into the nodes' `math` attribute.
 *
 * @since 0.9.0
 * @category markdown
 */
export const mathMarkdownTokens = {
  math_inline: {
    node: "math_inline" as const,
    noCloseToken: true,
    getAttrs: (token) => ({ math: parseTexLenient(token.content) })
  },
  math_block: {
    node: "math_block" as const,
    noCloseToken: true,
    getAttrs: (token) => ({ math: parseTexLenient(token.content.trim()) })
  }
} satisfies { readonly [token: string]: ParseSpec }

const inlineToMarkdown: NodeSerializer = (state, node) => {
  state.write(`$${toTex(node.attrs.math)}$`)
}

const blockToMarkdown: NodeSerializer = (state, node) => {
  state.write("$$")
  state.ensureNewLine()
  state.text(toTex(node.attrs.math), false)
  state.ensureNewLine()
  state.write("$$")
  state.closeBlock(node)
}

/**
 * The `MarkdownSerializer` node serializers for maths: `$…$` and
 * `$$…$$` around the nodes' TeX.
 *
 * @since 0.9.0
 * @category markdown
 */
export const mathToMarkdown = { math_inline: inlineToMarkdown, math_block: blockToMarkdown }

/**
 * An input rule that turns `$…$`, typed in a textblock, into an inline
 * maths node.
 *
 * @since 0.9.0
 * @category input rules
 */
export const mathInlineInputRule: InputRule = new InputRule(
  /(?:^|[^$\\])\$([^\s$](?:[^$]*[^\s$\\])?)\$$/,
  (state, match, start, end) => {
    const type = Option.fromNullishOr(state.schema.nodes.math_inline)
    if (Option.isNone(type)) return Option.none()
    const tex = match[1] ?? ""
    const from = start + match[0].length - tex.length - 2
    return Option.some(state.tr.replaceWithUnsafe(from, end, type.value.createUnsafe({ math: parseTexLenient(tex) })))
  },
  { inCodeMark: false }
)

/**
 * An input rule that turns `$$` and a space, at the start of an empty
 * paragraph, into an empty display maths node, selected for editing.
 *
 * @since 0.9.0
 * @category input rules
 */
export const mathBlockInputRule: InputRule = new InputRule(/^\$\$\s$/, (state, _match, start, end) => {
  const type = Option.fromNullishOr(state.schema.nodes.math_block)
  const $start = state.doc.resolveUnsafe(start)
  if (Option.isNone(type) || $start.parent.content.size !== end - start) return Option.none()
  const before = $start.beforeUnsafe()
  const tr = state.tr.replaceRangeWithUnsafe(before, $start.afterUnsafe(), type.value.createUnsafe())
  return Option.some(tr.setSelectionUnsafe(NodeSelection.createUnsafe(tr.doc, before)))
})

/**
 * The maths input rules: `mathInlineInputRule` and `mathBlockInputRule`.
 *
 * @since 0.9.0
 * @category input rules
 */
export const mathInputRules: ReadonlyArray<InputRule> = [mathInlineInputRule, mathBlockInputRule]

/**
 * A node view for maths nodes: shows the rendered MathML, and while the
 * node is selected, a field with its TeX. **Enter** (**Mod-Enter** in
 * display maths) or leaving the field saves it; **Escape** discards the
 * edit.
 *
 * @since 0.9.0
 * @category views
 */
export class MathView implements NodeView {
  readonly dom: HTMLElement
  readonly source: HTMLTextAreaElement
  private readonly rendered: HTMLElement
  private editing = false

  constructor(
    private node: Node<any, any>,
    private readonly view: EditorView<any, any, any>,
    private readonly getPos: () => Option.Option<number>
  ) {
    const doc = view.dom.ownerDocument
    const block = node.type.name === "math_block" || !node.isInline
    this.dom = doc.createElement(block ? "div" : "span")
    this.dom.className = block ? "math-node math-display" : "math-node math-inline"
    this.rendered = this.dom.appendChild(doc.createElement(block ? "div" : "span"))
    this.source = doc.createElement("textarea")
    this.source.className = "math-source"
    this.source.rows = block ? 3 : 1
    this.source.spellcheck = false
    this.source.setAttribute("aria-label", "TeX source")
    this.source.addEventListener("keydown", (event) => this.onKey(event))
    this.source.addEventListener("blur", () => this.commit())
    this.render()
  }

  private render(): void {
    const { dom } = DOMSerializer.renderSpecUnsafe(
      this.dom.ownerDocument,
      mathToDOM(this.node.attrs.math, this.node.isInline ? "inline" : "block")
    )
    this.rendered.replaceChildren(dom)
  }

  private onKey(event: KeyboardEvent): void {
    const block = !this.node.isInline
    if (event.key === "Escape") {
      event.preventDefault()
      this.source.value = toTex(this.node.attrs.math)
      this.stopEditing()
      this.view.focus()
    } else if (event.key === "Enter" && (!block || event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      this.commit()
      this.stopEditing()
      this.view.focus()
    }
  }

  private commit(): void {
    if (!this.editing) return
    const tex = this.source.value.trim()
    if (tex === toTex(this.node.attrs.math)) return
    Option.map(this.getPos(), (pos) =>
      this.view.dispatchUnsafe(
        this.view.state.tr.setNodeMarkupUnsafe(pos, undefined, { ...this.node.attrs, math: parseTexLenient(tex) })
      )
    )
  }

  private stopEditing(): void {
    this.editing = false
    this.source.remove()
  }

  update(node: Node<any, any>): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    if (this.editing && this.dom.ownerDocument.activeElement !== this.source) {
      this.source.value = toTex(node.attrs.math)
    }
    return true
  }

  selectNode(): void {
    this.dom.classList.add("ProseMirror-selectednode")
    if (!this.view.editable) return
    this.editing = true
    this.source.value = toTex(this.node.attrs.math)
    this.dom.appendChild(this.source)
    this.source.focus()
  }

  deselectNode(): void {
    this.dom.classList.remove("ProseMirror-selectednode")
    this.commit()
    this.stopEditing()
  }

  stopEvent(event: Event): boolean {
    return event.target === this.source
  }

  ignoreMutation(): boolean {
    return true
  }

  destroy(): void {
    this.source.remove()
  }
}

/**
 * A plugin that gives `math_inline` and `math_block` nodes a `MathView`.
 *
 * @since 0.9.0
 * @category views
 */
export const mathViewPlugin = (): Plugin =>
  new Plugin({
    props: {
      nodeViews: {
        math_inline: (node: Node<any, any>, view, getPos) => new MathView(node, view, getPos),
        math_block: (node: Node<any, any>, view, getPos) => new MathView(node, view, getPos)
      }
    }
  })
