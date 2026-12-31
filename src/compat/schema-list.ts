/**
 * A `prosemirror-schema-list`-compatible module: list node specs,
 * `addListNodes`, and the list commands (bridged to the core
 * `@thomasfosterau/effect-richtext/SchemaList` commands).
 *
 * Ported from prosemirror-schema-list (MIT, Marijn Haverbeke and others).
 *
 * @since 0.1.0
 */
import * as Option from "effect/Option"
import * as SL from "../SchemaList.ts"
import { fromCoreCommand } from "./commands.ts"
import { CORE } from "./internal/core.ts"
import { type Attrs, type DOMOutputSpec, type NodeRange, type NodeSpec, NodeType } from "./model.ts"
import type { OrderedMap } from "./orderedmap.ts"
import type { Command, Transaction } from "./state.ts"
import { readIntegerAttribute } from "../internal/integer.ts"

const olDOM: DOMOutputSpec = ["ol", 0],
  ulDOM: DOMOutputSpec = ["ul", 0],
  liDOM: DOMOutputSpec = ["li", 0]

/**
 * An ordered list node spec.
 *
 * @since 0.1.0
 * @category specs
 */
export const orderedList: NodeSpec = {
  attrs: { order: { default: 1, validate: "number" } },
  parseDOM: [
    {
      tag: "ol",
      getAttrs(dom: HTMLElement) {
        return { order: readIntegerAttribute(dom.getAttribute("start") ?? "", 1) }
      }
    }
  ],
  toDOM(node) {
    return node.attrs.order == 1 ? olDOM : ["ol", { start: node.attrs.order }, 0]
  }
}

/**
 * A bullet list node spec.
 *
 * @since 0.1.0
 * @category specs
 */
export const bulletList: NodeSpec = {
  parseDOM: [{ tag: "ul" }],
  toDOM() {
    return ulDOM
  }
}

/**
 * A list item node spec.
 *
 * @since 0.1.0
 * @category specs
 */
export const listItem: NodeSpec = {
  parseDOM: [{ tag: "li" }],
  toDOM() {
    return liDOM
  },
  defining: true
}

function add(obj: { [prop: string]: any }, props: { [prop: string]: any }) {
  const copy: { [prop: string]: any } = {}
  // ProseMirror's for-in copies inherited properties too, so this keeps it.
  // oxlint-disable-next-line effect/imperative-loops
  for (const prop in obj) copy[prop] = obj[prop]
  // oxlint-disable-next-line effect/imperative-loops
  for (const prop in props) copy[prop] = props[prop]
  return copy
}

/**
 * Convenience function for adding list-related node types to a map
 * specifying the nodes for a schema.
 *
 * @since 0.1.0
 * @category specs
 */
export function addListNodes(
  nodes: OrderedMap<NodeSpec>,
  itemContent: string,
  listGroup?: string
): OrderedMap<NodeSpec> {
  return nodes.append({
    ordered_list: add(orderedList, { content: "list_item+", group: listGroup }),
    bullet_list: add(bulletList, { content: "list_item+", group: listGroup }),
    list_item: add(listItem, { content: itemContent })
  })
}

/**
 * Returns a command function that wraps the selection in a list with
 * the given type and attributes.
 *
 * @since 0.1.0
 * @category commands
 */
export function wrapInList(listType: NodeType, attrs: Attrs | null = null): Command {
  return fromCoreCommand(SL.wrapInList(listType[CORE], attrs ?? undefined))
}

/**
 * Try to wrap the given node range in a list of the given type.
 * Return `true` when this is possible, `false` otherwise. When `tr` is
 * non-null, the wrapping is added to that transaction.
 *
 * @since 0.1.0
 * @category commands
 */
export function wrapRangeInList(
  tr: Transaction | null,
  range: NodeRange,
  listType: NodeType,
  attrs: Attrs | null = null
): boolean {
  // SAFETY: a facade transaction's core is untyped, so it fits any list type.
  return SL.wrapRangeInList(
    tr ? Option.some(tr[CORE] as any) : Option.none(),
    range[CORE],
    listType[CORE],
    attrs ?? undefined
  )
}

// One item type or several (prosemirror-schema-list 1.6.0), as core types.
const coreItemTypes = (itemType: NodeType | ReadonlyArray<NodeType>): any =>
  itemType instanceof NodeType ? itemType[CORE] : itemType.map((nodeType) => nodeType[CORE])

/**
 * Build a command that splits a non-empty textblock at the top level
 * of a list item by also splitting that list item.
 *
 * @since 0.1.0
 * @category commands
 */
export function splitListItem(itemType: NodeType | ReadonlyArray<NodeType>, itemAttrs?: Attrs): Command {
  return fromCoreCommand(SL.splitListItem(coreItemTypes(itemType), itemAttrs))
}

/**
 * Acts like `splitListItem`, but without resetting the set of active
 * marks at the cursor.
 *
 * @since 0.1.0
 * @category commands
 */
export function splitListItemKeepMarks(itemType: NodeType | ReadonlyArray<NodeType>, itemAttrs?: Attrs): Command {
  return fromCoreCommand(SL.splitListItemKeepMarks(coreItemTypes(itemType), itemAttrs))
}

/**
 * Create a command to lift the list item around the selection up into
 * a wrapping list.
 *
 * @since 0.1.0
 * @category commands
 */
export function liftListItem(itemType: NodeType | ReadonlyArray<NodeType>): Command {
  return fromCoreCommand(SL.liftListItem(coreItemTypes(itemType)))
}

/**
 * Create a command to sink the list item around the selection down
 * into an inner list.
 *
 * @since 0.1.0
 * @category commands
 */
export function sinkListItem(itemType: NodeType | ReadonlyArray<NodeType>): Command {
  return fromCoreCommand(SL.sinkListItem(coreItemTypes(itemType)))
}
