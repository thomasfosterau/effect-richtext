// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import { type AnySchema, type DOMOutputSpec, DOMSerializer, type Fragment, type Node } from "../Model.ts"
import { type Command, Plugin } from "../State.ts"
import { safari } from "../view/browser.ts"
import type { EditorView, NodeView, NodeViewConstructor, ViewMutationRecord } from "../View.ts"
import { fromSync } from "../state/sync-command.ts"
import { getSafeSelection, withSafeSelection } from "./selection.ts"
import { createImeSpanPlugin } from "./safari.ts"
import { listToDOM, type ListAttributes } from "./schema.ts"
import { findCheckboxInListItem, isHiddenWrapper, isListNode, setNodeAttributes, unwrapListSlice } from "./utils.ts"

/**
 * What clicking a list's marker does: given the list node, the attributes
 * it should have.
 *
 * @since 0.7.0
 * @category models
 */
export type ListClickHandler = (node: Node<any, any>) => ListAttributes

/**
 * Clicking a task list's marker toggles `checked`, and a toggle list's
 * marker toggles `collapsed`.
 *
 * @since 0.7.0
 * @category plugins
 */
export const defaultListClickHandler: ListClickHandler = (node) => {
  const attrs: ListAttributes = node.attrs
  if (attrs.kind === "task") return { ...attrs, checked: !attrs.checked }
  if (attrs.kind === "toggle") return { ...attrs, collapsed: !attrs.collapsed }
  return attrs
}

const listMarkerMouseDown = (pos: number, onListClick: ListClickHandler): Command =>
  withSafeSelection(
    fromSync((state, dispatch) => {
      const tr = state.tr
      const $pos = tr.doc.resolveUnsafe(pos)
      const list = $pos.parent
      if (!isListNode(list)) return false
      if (setNodeAttributes(tr, $pos.beforeUnsafe($pos.depth), list.attrs, onListClick(list))) dispatch?.(tr)
      return true
    })
  )

/**
 * Handle a `mousedown` on a list marker (`.list-marker-click-target`):
 * apply `onListClick` to the list. Returns whether the event was handled.
 *
 * @since 0.7.0
 * @category plugins
 */
export const handleListMarkerMouseDown = (options: {
  readonly view: EditorView<any, any, any>
  readonly event: MouseEvent
  readonly onListClick?: ListClickHandler
}): Effect.Effect<boolean> => {
  const { view, event, onListClick = defaultListClickHandler } = options
  const target = event.target
  if (!(target instanceof Element) || !target.closest(".list-marker-click-target")) return Effect.succeed(false)
  event.preventDefault()
  return Result.match(
    Result.try(() => view.posAtDOMUnsafe(target, -10, -10)),
    {
      onFailure: () => Effect.succeed(false),
      onSuccess: (pos) => listMarkerMouseDown(pos, onListClick)(view.state, (tr) => view.dispatch(tr))
    }
  )
}

/**
 * A plugin that handles clicks on list markers (see
 * `handleListMarkerMouseDown`).
 *
 * @since 0.7.0
 * @category plugins
 */
export const createListEventPlugin = (): Plugin =>
  new Plugin({
    props: {
      handleDOMEvents: {
        mousedown: (view, event) => handleListMarkerMouseDown({ view, event })
      }
    }
  })

/**
 * A node view for list nodes that redraws the node when its marker
 * should change: when its attributes change, or it gains or loses a
 * hidden marker or a second child.
 *
 * @since 0.7.0
 * @category plugins
 */
export const createListNodeView: NodeViewConstructor<any, any> = (node) => {
  let prevNode = node
  const prevNested = isHiddenWrapper(node)
  const prevSingleChild = node.childCount === 1
  const spec: DOMOutputSpec = node.type.spec.toDOM ? node.type.spec.toDOM(node) : ["div", 0]
  const { dom, contentDOM } = DOMSerializer.renderSpecUnsafe(document, spec)
  const element = dom instanceof Element ? Option.some(dom) : Option.none<Element>()
  // iOS Safari moves the selection around a toggle list's empty marker; a
  // span in it prevents that.
  if (safari && node.attrs.kind === "toggle") {
    Option.map(
      Option.flatMap(element, (el) => Option.fromNullishOr(el.querySelector(".list-marker-click-target"))),
      (marker) => marker.appendChild(document.createElement("span"))
    )
  }
  const marker = Option.flatMap(element, (el) => Option.fromNullishOr(el.querySelector(".list-marker")))
  const view: NodeView<any> = {
    dom,
    update: (next) => {
      if (!next.sameMarkup(prevNode)) return false
      if (prevNested !== isHiddenWrapper(next) || prevSingleChild !== (next.childCount === 1)) return false
      prevNode = next
      return true
    },
    // The marker holds no content, so attribute changes in it (a
    // `caret-color` a test runner writes, say) don't redraw the list.
    ignoreMutation: (mutation: ViewMutationRecord) =>
      mutation.type === "attributes" && Option.exists(marker, (el) => el.contains(mutation.target))
  }
  if (contentDOM) view.contentDOM = contentDOM
  return view
}

/**
 * A plugin that renders list nodes with `createListNodeView`, and keeps a
 * selection read from the DOM out of the hidden content of collapsed list
 * nodes (see `getSafeSelection`).
 *
 * @since 0.7.0
 * @category plugins
 */
export const createListRenderingPlugin = (): Plugin =>
  new Plugin({
    props: {
      nodeViews: { list: createListNodeView },
      adjustSelectionFromDOM: (_view, selection) => getSafeSelection(selection)
    }
  })

/**
 * A workaround for a Safari bug: a composition-based IME (for Chinese,
 * Japanese or Korean text) removes an empty element styled
 * `position: relative`, such as a list's content at the start of an empty
 * list item. While a composition is in progress, the plugin puts an empty
 * span at the cursor. It does nothing in other browsers.
 *
 * See also https://github.com/ProseMirror/prosemirror/issues/934.
 *
 * @since 0.8.0
 * @category plugins
 */
export const createSafariInputMethodWorkaroundPlugin = (): Plugin => createImeSpanPlugin(safari)

/**
 * Merge adjacent `<ul>` elements, and adjacent `<ol>` elements, into one.
 *
 * @since 0.7.0
 * @category serializers
 */
export const joinListElements = <T extends Element | DocumentFragment>(parent: T): T => {
  for (let index = 0; index < parent.childNodes.length; index++) {
    const child = parent.children.item(index)
    if (!child) continue
    if (child.tagName === "UL" || child.tagName === "OL") {
      let next = child.nextElementSibling
      while (next && next.tagName === child.tagName) {
        child.append(...Array.from(next.children))
        next.remove()
        next = child.nextElementSibling
      }
    }
    joinListElements(child)
  }
  return parent
}

const textBlockTagNames = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6"])

function normalizeTaskListElement(element: Element): void {
  if (
    !element.classList.contains("prosemirror-flat-list") ||
    element.getAttribute("data-list-kind") !== "task" ||
    element.children.length !== 2
  ) {
    return
  }
  const marker = element.children.item(0)
  if (!marker || !marker.classList.contains("list-marker")) return
  const checkbox = findCheckboxInListItem(marker)
  if (Option.isNone(checkbox)) return
  const content = element.children.item(1)
  if (!content || !content.classList.contains("list-content")) return
  const textBlock = content.children.item(0)
  if (!textBlock || !textBlockTagNames.has(textBlock.tagName)) return
  element.replaceChildren(...Array.from(content.children))
  textBlock.prepend(checkbox.value)
}

/**
 * Move each task list item's checkbox into its first textblock, the
 * shape [rehype-remark](https://github.com/rehypejs/rehype-remark) reads
 * as a task item.
 *
 * @since 0.7.0
 * @category serializers
 */
export const normalizeTaskListElements = <T extends Element | DocumentFragment>(parent: T): T => {
  if (parent instanceof Element) normalizeTaskListElement(parent)
  for (const child of Array.from(parent.children)) normalizeTaskListElements(child)
  return parent
}

/**
 * A DOM serializer that renders list nodes as native `<ul>` / `<ol>`
 * lists (adjacent ones merged), for the clipboard and for HTML export.
 *
 * @since 0.7.0
 * @category serializers
 */
export class ListDOMSerializer<Sc extends AnySchema = AnySchema> extends DOMSerializer<Sc> {
  /** The schema's node serializers, with native lists for list nodes. */
  static override nodesFromSchema<Sc extends AnySchema>(
    schema: Sc
  ): ReturnType<typeof DOMSerializer.nodesFromSchema<Sc>> {
    return {
      ...DOMSerializer.nodesFromSchema(schema),
      list: (node: Node<any, any>) => listToDOM({ node, nativeList: true, getMarkers: () => Option.none() })
    }
  }

  /** The list serializer for a schema, cached on it. */
  static override fromSchema<Sc extends AnySchema>(schema: Sc): ListDOMSerializer<Sc> {
    const cached = schema.cached.listDomSerializer
    if (cached instanceof ListDOMSerializer) return cached
    const serializer = new ListDOMSerializer<Sc>(
      ListDOMSerializer.nodesFromSchema(schema),
      DOMSerializer.marksFromSchema(schema)
    )
    schema.cached.listDomSerializer = serializer
    return serializer
  }

  override serializeFragment(
    fragment: Fragment<Sc, any>,
    options?: { readonly document?: Document },
    target?: HTMLElement | DocumentFragment
  ): HTMLElement | DocumentFragment {
    return joinListElements(super.serializeFragment(fragment, options, target))
  }
}

/**
 * A plugin that copies list nodes to the clipboard as native HTML lists
 * (see `ListDOMSerializer`), and copies text from deep in a nested list
 * without its list structure (see `unwrapListSlice`).
 *
 * @since 0.7.0
 * @category plugins
 */
export const createListClipboardPlugin = (schema: AnySchema): Plugin =>
  new Plugin({
    props: {
      clipboardSerializer: ListDOMSerializer.fromSchema(schema),
      transformCopied: unwrapListSlice
    }
  })

/**
 * The plugins lists need: `createListEventPlugin`,
 * `createListRenderingPlugin`, `createListClipboardPlugin` and
 * `createSafariInputMethodWorkaroundPlugin`.
 *
 * @since 0.7.0
 * @category plugins
 */
export const createListPlugins = (options: { readonly schema: AnySchema }): ReadonlyArray<Plugin> => [
  createListEventPlugin(),
  createListRenderingPlugin(),
  createListClipboardPlugin(options.schema),
  createSafariInputMethodWorkaroundPlugin()
]
