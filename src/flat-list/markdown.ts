// Flat lists in Markdown: a run of sibling list nodes is one Markdown list.
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import type { Token } from "markdown-it"
import type { MarkdownSerializerState, NodeSerializer, ParseSpec } from "../Markdown.ts"
import type { Node } from "../Model.ts"
import { isListNode } from "./utils.ts"

// The 1-based position of an ordered list node in its run of ordered
// siblings, counted from the run's first `order`.
function ordinal(parent: Node<any, any>, index: number): number {
  let first = index
  while (first > 0) {
    const prev = parent.childUnsafe(first - 1)
    if (!isListNode(prev) || prev.attrs.kind !== "ordered") break
    first--
  }
  const start = parent.childUnsafe(first).attrs.order
  return (P.isNumber(start) ? start : 1) + index - first
}

function marker(node: Node<any, any>, parent: Node<any, any>, index: number): string {
  if (node.attrs.kind === "ordered") return `${ordinal(parent, index)}. `
  if (node.attrs.kind === "task") return node.attrs.checked ? "- [x] " : "- [ ] "
  return "- "
}

/**
 * The Markdown serializer for list nodes, for a `MarkdownSerializer`'s
 * `list` entry. Sibling list nodes form one tight list; `ordered` items
 * are numbered from the first item's `order`, `task` items get a `[ ]` /
 * `[x]` box, and `toggle` items are bullets. A list node whose first
 * child is a list node keeps its own marker (`- - A`), so the nesting
 * survives a round trip.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { Effect } from "effect"
 * import { defaultMarkdownSerializer, MarkdownSerializer } from "@thomasfosterau/effect-richtext/Markdown"
 * import { createListSpec, listToMarkdown } from "@thomasfosterau/effect-richtext/FlatList"
 * import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes: {
 *     doc: { content: Content.oneOrMore("block") },
 *     paragraph: { content: Content.zeroOrMore("text"), group: "block" },
 *     list: createListSpec(),
 *     text: {}
 *   }
 * })
 * const serializer = new MarkdownSerializer(
 *   { ...defaultMarkdownSerializer.nodes, list: listToMarkdown },
 *   defaultMarkdownSerializer.marks
 * )
 * const item = (kind: string, text: string) =>
 *   schema.nodes.list.createUnsafe({ kind }, schema.nodes.paragraph.createUnsafe(undefined, schema.textUnsafe(text)))
 * const doc = schema.nodes.doc.createUnsafe(undefined, [item("task", "Buy milk"), item("task", "Call home")])
 * assert.strictEqual(Effect.runSync(serializer.serialize(doc)), "- [ ] Buy milk\n- [ ] Call home")
 * ```
 *
 * @since 0.7.0
 * @category markdown
 */
export const listToMarkdown: NodeSerializer = (state, node, parent, index) => {
  const prev = index > 0 ? Option.some(parent.childUnsafe(index - 1)) : Option.none()
  // Sibling items form one tight list.
  if (Option.exists(prev, isListNode) && Option.exists(state.closed, (closed) => isListNode(closed))) {
    state.flushClose(1)
  }
  // A list node whose first child is a list keeps its own marker ("- - A"),
  // so the nesting survives a round trip.
  const first = marker(node, parent, index)
  const indent = " ".repeat(first.length)
  writeItem(state, node, indent, first)
}

function writeItem(state: MarkdownSerializerState<any>, node: Node<any, any>, indent: string, first: string): void {
  const prevTight = state.inTightList
  state.inTightList = true
  state.wrapBlock(indent, Option.some(first), node, () =>
    node.forEach((child, _, i) => {
      if (i > 0 && isListNode(child)) state.flushClose(1)
      state.render(child, node, i)
    })
  )
  state.inTightList = prevTight
}

const taskBox = /^\[([ xX])\]\s+/

// The attributes of a markdown-it `list_item_open` token: the kind from
// its marker, a custom start for an ordered list's first item, and a task
// box at the start of its text, which this removes.
function itemAttrs(token: Token, tokens: ReadonlyArray<Token>, index: number) {
  const ordered = token.markup === "." || token.markup === ")"
  const listOpen = tokens[index - 1]
  const start = ordered && listOpen && listOpen.type === "ordered_list_open" ? Number(listOpen.attrGet("start")) : 1
  const inline = tokens[index + 2]
  const text = inline && inline.type === "inline" ? inline.children?.[0] : undefined
  const box = !ordered && text && text.type === "text" ? taskBox.exec(text.content) : null
  if (box && text && inline) {
    text.content = text.content.slice(box[0].length)
    inline.content = inline.content.slice(box[0].length)
    return { kind: "task", checked: box[1] !== " " }
  }
  return { kind: ordered ? "ordered" : "bullet", order: ordered && start > 1 ? start : null }
}

/**
 * The `MarkdownParser` token rules that read Markdown lists as flat list
 * nodes: each item becomes a `list` node (`ordered` for numbered items,
 * `task` for a `[ ]` / `[x]` item, else `bullet`), and the list around
 * the items adds nothing. Spread them into a parser's token rules in
 * place of `bullet_list`, `ordered_list` and `list_item`.
 *
 * @since 0.7.0
 * @category markdown
 */
export const listMarkdownTokens = {
  bullet_list: { ignore: true },
  ordered_list: { ignore: true },
  list_item: { block: "list" as const, getAttrs: itemAttrs }
} satisfies { readonly [token: string]: ParseSpec }
