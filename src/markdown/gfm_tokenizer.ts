/**
 * markdown-it rules for the GFM parser: task list items, footnotes, and
 * a paragraph around each table cell's content.
 *
 * @since 0.9.0
 */
import * as Arr from "effect/Array"
import * as MutableHashSet from "effect/MutableHashSet"
import * as Option from "effect/Option"
import MarkdownIt, {
  type MarkdownIt as Tokenizer,
  type StateBlock,
  type StateCore,
  type StateInline,
  type Token
} from "markdown-it"

/**
 * Options for `gfmTokenizer`.
 *
 * @since 0.9.0
 * @category models
 */
export interface GfmTokenizerOptions {
  /** Read `[^label]` references and `[^label]: …` definitions. Defaults to `true`. */
  readonly footnotes?: boolean
  /** Read `[ ]` / `[x]` list items as task items. Defaults to `true`. */
  readonly taskItems?: boolean
}

const footnoteLabels = Symbol.for("effect-richtext/markdown/footnoteLabels")

const labelsOf = (env: StateBlock["env"]): MutableHashSet.MutableHashSet<string> => {
  const found: unknown = env[footnoteLabels]
  if (MutableHashSet.isMutableHashSet<string>(found)) return found
  const labels = MutableHashSet.empty<string>()
  env[footnoteLabels] = labels
  return labels
}

// GFM matches footnote labels as link labels are matched: case-folded.
const normalizeLabel = (label: string): string => label.trim().replace(/\s+/g, " ").toLowerCase()

const OPEN_BRACKET = 0x5b
const CARET = 0x5e
const CLOSE_BRACKET = 0x5d
const COLON = 0x3a

// The end of a `[^label]` starting at `start` (the index after `]`), when
// the label is non-empty and holds no whitespace.
const scanLabel = (src: string, start: number, max: number): Option.Option<number> => {
  if (src.charCodeAt(start) !== OPEN_BRACKET || src.charCodeAt(start + 1) !== CARET) return Option.none()
  // A scan over the source, as markdown-it's own rules do.
  // oxlint-disable-next-line effect/imperative-loops
  for (let pos = start + 2; pos < max; pos++) {
    const ch = src.charCodeAt(pos)
    if (ch === CLOSE_BRACKET) return pos === start + 2 ? Option.none() : Option.some(pos + 1)
    if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === OPEN_BRACKET) return Option.none()
  }
  return Option.none()
}

// `[^label]: content`, with continuation lines indented by four columns.
// The content is tokenized as blocks between `footnote_definition_open`
// and `_close`, which carry the label in `meta.label`.
const footnoteDefinition = (state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean => {
  const start = state.bMarks[startLine] + state.tShift[startLine]
  const max = state.eMarks[startLine]
  if (state.sCount[startLine] - state.blkIndent >= 4) return false
  const end = scanLabel(state.src, start, max)
  if (Option.isNone(end) || state.src.charCodeAt(end.value) !== COLON) return false
  if (silent) return true
  const label = state.src.slice(start + 2, end.value - 1)
  MutableHashSet.add(labelsOf(state.env), normalizeLabel(label))

  const open = state.push("footnote_definition_open", "div", 1)
  open.meta = { label }
  open.map = [startLine, startLine]

  const oldBMark = state.bMarks[startLine]
  const oldTShift = state.tShift[startLine]
  const oldSCount = state.sCount[startLine]
  const oldParentType = state.parentType
  const afterColon = end.value + 1
  const initial = state.sCount[startLine] + afterColon - start
  let offset = initial
  let pos = afterColon
  // oxlint-disable-next-line effect/imperative-loops
  while (pos < max) {
    const ch = state.src.charCodeAt(pos)
    if (ch === 0x09) offset += 4 - (offset % 4)
    else if (ch === 0x20) offset++
    else break
    pos++
  }
  state.tShift[startLine] = pos - afterColon
  state.sCount[startLine] = offset - initial
  state.bMarks[startLine] = afterColon
  state.blkIndent += 4
  state.parentType = "footnote"
  if (state.sCount[startLine] < state.blkIndent) state.sCount[startLine] += state.blkIndent

  state.md.block.tokenize(state, startLine, endLine)

  state.parentType = oldParentType
  state.blkIndent -= 4
  state.tShift[startLine] = oldTShift
  state.sCount[startLine] = oldSCount
  state.bMarks[startLine] = oldBMark
  open.map[1] = state.line
  state.push("footnote_definition_close", "div", -1)
  return true
}

// `[^label]`, for a label some definition in the document has.
const footnoteReference = (state: StateInline, silent: boolean): boolean => {
  const end = scanLabel(state.src, state.pos, state.posMax)
  if (Option.isNone(end)) return false
  const label = state.src.slice(state.pos + 2, end.value - 1)
  if (!MutableHashSet.has(labelsOf(state.env), normalizeLabel(label))) return false
  if (!silent) state.push("footnote_ref", "sup", 0).meta = { label }
  state.pos = end.value
  return true
}

// GFM's autolink literals start with a scheme or `www.`, or are email
// addresses; linkify-it also finds bare domains, which this unlinks.
const literalStart = /^(?:https?:\/\/|ftp:\/\/|www\.)/i

const isLinkify = (token: Token): boolean => token.markup === "linkify" && token.info === "auto"

const autolinkLiterals = (state: StateCore): void =>
  state.tokens.forEach((block) => {
    if (block.type !== "inline" || !block.children) return
    const children = block.children
    block.children = children.flatMap((token, i) => {
      if (token.type === "link_open" && isLinkify(token)) {
        const text = children[i + 1]
        const href = String(token.attrGet("href") ?? "")
        const keep = literalStart.test(text?.content ?? "") || href.startsWith("mailto:")
        if (!keep) token.meta = { ...token.meta, unlink: true }
        return keep ? [token] : []
      }
      if (token.type === "link_close" && isLinkify(token)) {
        const open = Arr.findLast(children.slice(0, i), (t: Token) => t.type === "link_open")
        return Option.exists(open, (t) => t.meta?.unlink === true) ? [] : [token]
      }
      return [token]
    })
  })

const taskBox = /^\[([ \txX])\][ \t]+(?=\S)/

// The index of the token closing the one at `open`.
const closing = (tokens: ReadonlyArray<Token>, open: number): number => {
  const level = tokens[open].level
  // oxlint-disable-next-line effect/imperative-loops
  for (let i = open + 1; i < tokens.length; i++) if (tokens[i].level === level && tokens[i].nesting === -1) return i
  return tokens.length - 1
}

// A list item whose first paragraph starts with `[ ]` or `[x]` and some
// text is a task item: its tokens become `task_item_open` / `_close`,
// with `meta.checked`, and the box is removed from its text.
const taskItems = (state: StateCore): void => {
  const tokens = state.tokens
  tokens.forEach((token, i) => {
    if (token.type !== "list_item_open") return
    const paragraph = tokens[i + 1]
    const inline = tokens[i + 2]
    if (!paragraph || paragraph.type !== "paragraph_open" || !inline || inline.type !== "inline") return
    const box = taskBox.exec(inline.content)
    const first = inline.children?.[0]
    if (!box || !first || first.type !== "text" || !first.content.startsWith(box[0])) return
    inline.content = inline.content.slice(box[0].length)
    first.content = first.content.slice(box[0].length)
    const checked = box[1] === "x" || box[1] === "X"
    token.type = "task_item_open"
    token.meta = { ...token.meta, checked }
    tokens[closing(tokens, i)].type = "task_item_close"
  })
}

// GFM cells hold inline content; a schema's cells hold blocks, so each
// cell's content is wrapped in a paragraph.
const isCellOpen = (token: Token): boolean => token.type === "th_open" || token.type === "td_open"
const isCellClose = (token: Token): boolean => token.type === "th_close" || token.type === "td_close"

const cellParagraphs = (state: StateCore): void => {
  const paragraph = (type: "paragraph_open" | "paragraph_close", cell: Token): Token => {
    const token = new state.Token(type, "p", type === "paragraph_open" ? 1 : -1)
    token.block = true
    token.level = cell.level + 1
    return token
  }
  state.tokens = state.tokens.flatMap((token, i, tokens) => {
    const next = tokens[i + 1]
    if (isCellOpen(token) && next && next.type === "inline") return [token, paragraph("paragraph_open", token)]
    if (isCellClose(token) && i > 0 && tokens[i - 1].type === "inline") {
      return [paragraph("paragraph_close", token), token]
    }
    return [token]
  })
}

/**
 * A markdown-it tokenizer for GitHub Flavored Markdown, without raw
 * HTML: CommonMark with tables, `~~strikethrough~~`, autolink literals
 * (`www.example.com`, `https://example.com`, `user@example.com`), task
 * list items (`task_item_open` tokens with `meta.checked`) and, unless
 * turned off, footnotes (`footnote_ref` tokens and
 * `footnote_definition_open` blocks, with `meta.label`). Every table
 * cell's content is wrapped in a paragraph.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { gfmTokenizer } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const types = gfmTokenizer().parse("- [x] done", {}).map((t) => t.type)
 * assert.ok(types.includes("task_item_open"))
 * ```
 *
 * @since 0.9.0
 * @category parsers
 */
export const gfmTokenizer = (options: GfmTokenizerOptions = {}): Tokenizer => {
  const md = new MarkdownIt("default", { html: false, linkify: true })
  // Fuzzy links find `www.` links; `autolinkLiterals` drops bare domains.
  md.linkify.set({ fuzzyLink: true })
  md.core.ruler.after("linkify", "gfm_autolink_literals", autolinkLiterals)
  if (options.taskItems ?? true) md.core.ruler.push("gfm_task_items", taskItems)
  md.core.ruler.push("gfm_cell_paragraphs", cellParagraphs)
  if (options.footnotes ?? true) {
    md.block.ruler.before("reference", "footnote_definition", footnoteDefinition, {
      alt: ["paragraph", "reference"]
    })
    md.inline.ruler.after("image", "footnote_ref", footnoteReference)
  }
  return md
}
