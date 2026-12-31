// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { Content, type DOMOutputSpec, type Node, nodeSpec, type TagParseRule } from "../Model.ts"
import { findCheckboxInListItem, isHiddenWrapper, parseInteger } from "./utils.ts"

/**
 * The kinds of list that the commands, input rules and styles know:
 * `bullet`, `ordered`, `task` (with a checkbox) and `toggle` (which can
 * collapse its content after the first child). The `kind` attribute
 * accepts any string.
 *
 * @since 0.7.0
 * @category models
 */
export type ListKind = "bullet" | "ordered" | "task" | "toggle"

/**
 * The attributes of a `list` node, as prosemirror-flat-list stores them:
 * `order` is `null` unless the list starts at a custom number.
 *
 * @since 0.7.0
 * @category models
 */
export interface ListAttributes {
  readonly kind?: string
  readonly order?: number | null
  readonly checked?: boolean
  readonly collapsed?: boolean
}

/**
 * The group every list node type belongs to. The commands find the list
 * node type of a schema through it, so a schema has one list node type.
 *
 * @since 0.7.0
 * @category constants
 */
export const flatListGroup = "flatList"

/**
 * The rules that parse HTML into list nodes: the list node's own
 * `div[data-list-kind]` rendering, native `ul` / `ol` items (task items
 * from a checkbox or a `[ ]` / `[x]` text prefix, toggle items from
 * `data-toggle-list-item`), and the nested lists Dropbox Paper copies.
 *
 * @since 0.7.0
 * @category schema
 */
export const createParseDomRules = (): ReadonlyArray<TagParseRule> => {
  return [
    { tag: "div[data-list-kind]", getAttrs: fromListElement },
    { tag: "div[data-list]", getAttrs: fromListElement },
    { tag: "ul > li", getAttrs: bulletItemAttrs },
    {
      tag: "ol > li",
      getAttrs: (element): ListAttributes => ({
        kind: "ordered",
        order: parseInteger(element.getAttribute("data-list-order"))
      })
    },
    // Nested lists copied from Dropbox Paper, which is technically invalid HTML.
    { tag: ":is(ul, ol) > :is(ul, ol)", getAttrs: (): ListAttributes => ({ kind: "bullet" }) }
  ]
}

const fromListElement = (element: HTMLElement): ListAttributes => ({
  kind: element.getAttribute("data-list-kind") || "bullet",
  order: parseInteger(element.getAttribute("data-list-order")),
  checked: element.hasAttribute("data-list-checked"),
  collapsed: element.hasAttribute("data-list-collapsed")
})

const taskPrefix = /^\[[\sx|]\]\s{1,2}/

function bulletItemAttrs(element: HTMLElement): ListAttributes {
  const checkbox = findCheckboxInListItem(element)
  if (Option.isSome(checkbox)) return { kind: "task", checked: checkbox.value.hasAttribute("checked") }
  if (element.hasAttribute("data-task-list-item") || element.getAttribute("data-list-kind") === "task") {
    return {
      kind: "task",
      checked: element.hasAttribute("data-list-checked") || element.hasAttribute("data-checked")
    }
  }
  if (element.hasAttribute("data-toggle-list-item") || element.getAttribute("data-list-kind") === "toggle") {
    return { kind: "toggle", collapsed: element.hasAttribute("data-list-collapsed") }
  }
  const first = element.firstChild
  if (first && first.nodeType === 3) {
    const text = first.textContent
    if (text && taskPrefix.test(text)) {
      first.textContent = text.replace(taskPrefix, "")
      return { kind: "task", checked: text.startsWith("[x]") }
    }
  }
  return { kind: "bullet" }
}

/**
 * Options for `listToDOM`.
 *
 * @since 0.7.0
 * @category models
 */
export interface ListToDOMOptions {
  /** The list node to render. */
  readonly node: Node<any, any>
  /**
   * Render the list as a native `<ul>` or `<ol>` element (see
   * `joinListElements` to merge the adjacent ones afterwards).
   * Defaults to `false`.
   */
  readonly nativeList?: boolean
  /** The elements inside `<div class="list-marker">`; `None` hides the marker. */
  readonly getMarkers?: (node: Node<any, any>) => Option.Option<ReadonlyArray<DOMOutputSpec>>
  /** The attributes of the rendered element. */
  readonly getAttributes?: (node: Node<any, any>) => Record<string, string | undefined>
}

/**
 * Render a list node: a `div` with the list's attributes as `data-list-*`
 * attributes, holding a marker (a checkbox for task lists) and a
 * `div.list-content` for its children, as prosemirror-flat-list does.
 *
 * @since 0.7.0
 * @category schema
 */
export const listToDOM = (options: ListToDOMOptions): DOMOutputSpec => {
  const {
    node,
    nativeList = false,
    getMarkers = defaultMarkerGetter,
    getAttributes = defaultAttributesGetter
  } = options
  const markers = isHiddenWrapper(node) ? Option.none() : getMarkers(node)
  const domAttrs = getAttributes(node)
  const contentContainer: DOMOutputSpec = ["div", { class: "list-content" }, 0]
  const markerContainer = Option.map(markers, (children): DOMOutputSpec => [
    "div",
    // Not editable, so that clicking the marker doesn't put the cursor in it.
    { class: "list-marker list-marker-click-target", contenteditable: "false" },
    ...children
  ])
  if (nativeList) {
    const listTag = node.attrs.kind === "ordered" ? "ol" : "ul"
    return Option.match(markerContainer, {
      onNone: () => [listTag, ["li", domAttrs, 0]],
      onSome: (marker) => [listTag, ["li", domAttrs, marker, contentContainer]]
    })
  }
  return Option.match(markerContainer, {
    onNone: () => ["div", domAttrs, contentContainer],
    onSome: (marker) => ["div", domAttrs, marker, contentContainer]
  })
}

/**
 * The default markers: a checkbox in a `label` for task lists, an empty
 * marker for toggle lists, and none (`None`) for the other kinds, which
 * the stylesheet draws.
 *
 * @since 0.7.0
 * @category schema
 */
export const defaultMarkerGetter = (node: Node<any, any>): Option.Option<ReadonlyArray<DOMOutputSpec>> => {
  if (node.attrs.kind === "task") {
    // A label, so that the area around the checkbox toggles it too.
    return Option.some([["label", ["input", { type: "checkbox", checked: node.attrs.checked ? "" : undefined }]]])
  }
  return node.attrs.kind === "toggle" ? Option.some([]) : Option.none()
}

/**
 * The default attributes of a rendered list node: the `prosemirror-flat-list`
 * class, `data-list-kind` (left out when the marker is hidden),
 * `data-list-order` with the `--prosemirror-flat-list-order` custom
 * property, and the `data-list-checked`, `data-list-collapsed` and
 * `data-list-collapsable` flags.
 *
 * @since 0.7.0
 * @category schema
 */
export const defaultAttributesGetter = (node: Node<any, any>) => {
  const attrs: ListAttributes = node.attrs
  const order = Option.fromNullishOr(attrs.order)
  return {
    class: "prosemirror-flat-list",
    "data-list-kind": isHiddenWrapper(node) ? undefined : attrs.kind || "bullet",
    "data-list-order": Option.getOrUndefined(Option.map(order, String)),
    "data-list-checked": attrs.checked ? "" : undefined,
    "data-list-collapsed": attrs.collapsed ? "" : undefined,
    "data-list-collapsable": node.childCount >= 2 ? "" : undefined,
    style: Option.getOrUndefined(Option.map(order, (value) => `--prosemirror-flat-list-order: ${value};`))
  }
}

/**
 * The spec of the `list` node: `block+` content, in the `flatList` and
 * `block` groups, with the `kind` (default `"bullet"`), `order` (default
 * `null`), `checked` and `collapsed` (default `false`) attributes. It
 * reads and writes the same JSON as prosemirror-flat-list's
 * `createListSpec`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { createListSpec } from "@thomasfosterau/effect-richtext/FlatList"
 * import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes: {
 *     doc: { content: Content.oneOrMore("block") },
 *     paragraph: { content: Content.zeroOrMore("text"), group: "block", toDOM: () => ["p", 0] },
 *     list: createListSpec(),
 *     text: {}
 *   }
 * })
 * const json = {
 *   type: "doc",
 *   content: [
 *     {
 *       type: "list",
 *       attrs: { kind: "task", order: null, checked: true, collapsed: false },
 *       content: [{ type: "paragraph", content: [{ type: "text", text: "Done" }] }]
 *     }
 *   ]
 * }
 * // The JSON prosemirror-flat-list stores comes back unchanged.
 * assert.strictEqual(JSON.stringify(schema.nodeFromJSONUnsafe(json).toJSON()), JSON.stringify(json))
 * ```
 *
 * @since 0.7.0
 * @category schema
 */
export const createListSpec = () =>
  nodeSpec({
    content: Content.oneOrMore("block"),
    group: `${flatListGroup} block`,
    definingForContent: true,
    definingAsContext: false,
    attrs: {
      kind: { schema: Schema.String, default: "bullet" },
      order: { schema: Schema.NullOr(Schema.Finite), default: null },
      checked: { schema: Schema.Boolean, default: false },
      collapsed: { schema: Schema.Boolean, default: false }
    },
    toDOM: (node: Node<any, any>): DOMOutputSpec => listToDOM({ node }),
    parseDOM: createParseDomRules()
  })
