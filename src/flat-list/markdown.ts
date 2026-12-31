// Flat lists in Markdown: a run of sibling list nodes is one Markdown list.
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import type { List, ListItem } from "@thomasfosterau/effect-document/Markdown"
import type { MarkdownNode, MarkdownSerializerState, NodeSerializer, ParseRules } from "../Markdown.ts"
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
  return (Predicate.isNumber(start) ? start : 1) + index - first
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
    node.forEach((child, _, index) => {
      if (index > 0 && isListNode(child)) state.flushClose(1)
      state.render(child, node, index)
    })
  )
  state.inTightList = prevTight
}

// The kind of an item from its task box or else its list, and a custom start
// for an ordered list's first item.
const itemAttrs = (item: ListItem, parent: Option.Option<MarkdownNode>) => {
  if (Option.isSome(item.checked)) return { kind: "task", checked: item.checked.value }
  const list = Option.filter(parent, (node): node is List => node.type === "list" && node.ordered)
  if (Option.isNone(list)) return { kind: "bullet", order: null }
  const start = list.value.children[0] === item ? list.value.start : Option.none()
  return { kind: "ordered", order: Option.getOrNull(Option.filter(start, (count) => count > 1)) }
}

/**
 * The `MarkdownParser` rules that read Markdown lists as flat list nodes:
 * each item becomes a `list` node (`task` for a `[ ]` / `[x]` item,
 * `ordered` for other numbered items, else `bullet`), and the list around the items
 * adds nothing. Spread them into a parser's rules in place of `list` and
 * `listItem`, and turn on its `taskListItems` extension to read tasks.
 *
 * @since 0.14.0
 * @category markdown
 */
export const listMarkdownRules = {
  list: { ignore: true },
  listItem: { block: "list" as const, getAttrs: itemAttrs }
} satisfies ParseRules
