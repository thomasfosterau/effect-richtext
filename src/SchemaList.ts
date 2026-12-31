/**
 * List node specs and list commands, ported from
 * `prosemirror-schema-list`.
 *
 * @since 0.1.0
 */
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import {
  Content,
  type ContentExpr,
  type ContentInput,
  type DOMOutputSpec,
  type NodeSpec,
  nodeSpec,
  Role
} from "./Model.ts"
import { readIntegerAttribute } from "./internal/integer.ts"

/** @since 0.1.0 */
export * from "./schema-list/commands.ts"

const olDOM: DOMOutputSpec = ["ol", 0],
  ulDOM: DOMOutputSpec = ["ul", 0],
  liDOM: DOMOutputSpec = ["li", 0]

/**
 * An ordered list node spec. Has a single attribute, `order`, which
 * determines the number at which the list starts counting, and
 * defaults to 1. Represented as an `<ol>` element. Plays
 * `Role.orderedList`, its `order` as the view's `start`.
 *
 * @since 0.1.0
 * @category specs
 */
export const orderedList = nodeSpec({
  attrs: { order: { schema: Schema.Int, default: 1 } },
  roles: [
    Role.play(Role.orderedList, {
      set: (view) => ({ order: view.start }),
      get: (attrs) => ({ start: attrs.order })
    })
  ],
  parseDOM: [
    {
      tag: "ol",
      getAttrs(dom: HTMLElement) {
        return { order: readIntegerAttribute(dom.getAttribute("start") ?? "", 1) }
      }
    }
  ],
  toDOM(node) {
    return node.attrs.order === 1 ? olDOM : ["ol", { start: node.attrs.order }, 0]
  }
})

/**
 * A bullet list node spec, represented in the DOM as `<ul>`. Plays
 * `Role.bulletList`.
 *
 * @since 0.1.0
 * @category specs
 */
export const bulletList = nodeSpec({
  roles: [Role.play(Role.bulletList)],
  parseDOM: [{ tag: "ul" }],
  toDOM() {
    return ulDOM
  }
})

/**
 * A list item (`<li>`) spec. Plays `Role.listItem`.
 *
 * @since 0.1.0
 * @category specs
 */
export const listItem = nodeSpec({
  roles: [Role.play(Role.listItem)],
  parseDOM: [{ tag: "li" }],
  toDOM() {
    return liDOM
  },
  defining: true
})

// The list nodes' group, when `addListNodes` was given one.
type ListGroup<Group extends string> = [Group] extends [never] ? unknown : { readonly group: Group }

/**
 * The node specs added by `addListNodes`.
 *
 * @since 0.1.0
 * @category type-level
 */
export type ListNodes<ItemRefs extends string, Group extends string = never> = {
  readonly ordered_list: typeof orderedList & { readonly content: ContentExpr<"list_item"> } & ListGroup<Group>
  readonly bullet_list: typeof bulletList & { readonly content: ContentExpr<"list_item"> } & ListGroup<Group>
  readonly list_item: typeof listItem & { readonly content: ContentExpr<ItemRefs> }
}

/**
 * Convenience function for adding list-related node types to a set of
 * node specs. Adds them under the names `"ordered_list"`,
 * `"bullet_list"`, and `"list_item"`.
 *
 * `itemContent` determines the content expression for the list items.
 * If you want the commands defined in this module to apply to your
 * list structure, it should have a shape like
 * `Content.seq("paragraph", Content.zeroOrMore("block"))`.
 * `listGroup` can be given to assign a group name to the list node
 * types, for example `"block"`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { addListNodes, wrapInList } from "@thomasfosterau/effect-richtext/SchemaList"
 * import { EditorState, TextSelection } from "@thomasfosterau/effect-richtext/State"
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes: addListNodes(nodes, Content.seq("paragraph", Content.zeroOrMore("block")), "block"),
 *   marks
 * })
 *
 * const start = schema.nodeUnsafe("doc", undefined, [schema.nodeUnsafe("paragraph", undefined, [schema.textUnsafe("item")])])
 * let state = EditorState.createUnsafe({ doc: start, selection: TextSelection.createUnsafe(start, 2) })
 *
 * // The list commands work on schemas built this way.
 * const wrapped = Effect.runSync(
 *   wrapInList(schema.nodes.bullet_list)(state, (tr) =>
 *     Effect.sync(() => {
 *       state = state.applyUnsafe(tr)
 *     })
 *   )
 * )
 * assert.strictEqual(wrapped, true)
 * assert.strictEqual(state.doc.toString(), 'doc(bullet_list(list_item(paragraph("item"))))')
 * ```
 *
 * @since 0.1.0
 * @category specs
 */
export const addListNodes = <
  const N extends { readonly [name: string]: NodeSpec },
  const ItemRefs extends string,
  const Group extends string = never
>(
  nodes: N,
  itemContent: ContentInput<ItemRefs>,
  listGroup?: Group
): N & ListNodes<ItemRefs, Group> =>
  // SAFETY: the three list nodes are spelled out as `ListNodes` describes them.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  ({
    ...nodes,
    ordered_list: { ...orderedList, content: Content.oneOrMore("list_item"), ...(listGroup && { group: listGroup }) },
    bullet_list: { ...bulletList, content: Content.oneOrMore("list_item"), ...(listGroup && { group: listGroup }) },
    list_item: { ...listItem, content: Predicate.isString(itemContent) ? Content.ref(itemContent) : itemContent }
  }) as N & ListNodes<ItemRefs, Group>
