import * as Option from "effect/Option"
import { type Component, flushSync, mount, unmount } from "svelte"
import type { Attachment } from "svelte/attachments"
import { createSubscriber } from "svelte/reactivity"
import type { AnySchema, Node, NodeNames } from "../Model.ts"
import type {
  Decoration,
  DecorationSource,
  EditorView,
  NodeView,
  NodeViewConstructor,
  ViewMutationRecord
} from "../View.ts"

/**
 * The props of a node view component. All but `view`, `getPos` and
 * `content` are reactive.
 *
 * @since 0.5.0
 * @category models
 */
export interface NodeViewProps<Sc extends AnySchema = AnySchema, N extends NodeNames<Sc> = NodeNames<Sc>> {
  readonly node: Node<Sc, N>
  readonly view: EditorView<Sc, any, any>
  /** The node's current position, or `None` when it is not in the document. */
  readonly getPos: () => Option.Option<number>
  /** Whether the node is selected as a node selection. */
  readonly selected: boolean
  readonly decorations: ReadonlyArray<Decoration>
  readonly innerDecorations: DecorationSource
  /**
   * Attach to the element that should hold the node's editable content
   * (`<div {@attach content}></div>`). Unused for leaf nodes.
   */
  readonly content: Attachment<HTMLElement>
}

/**
 * Options for `nodeView`.
 *
 * @since 0.5.0
 * @category models
 */
export interface NodeViewOptions<Sc extends AnySchema = AnySchema> {
  /** The tag of the outer element. Defaults to `span` for inline nodes and `div` otherwise. */
  readonly as?: string
  /** The tag of the content element. Defaults like `as`. */
  readonly contentAs?: string
  /** Stop the editor from handling some events from inside the node view. */
  readonly stopEvent?: (event: Event) => boolean
  /**
   * Whether the editor should ignore a mutation. By default it ignores
   * mutations outside the content element, which the component owns.
   */
  readonly ignoreMutation?: (mutation: ViewMutationRecord) => boolean
  /** Whether the view can show another node of the same type. Defaults to true. */
  readonly update?: (node: Node<Sc>) => boolean
}

const noop = () => {}

const makeNodeView = <Sc extends AnySchema, N extends NodeNames<Sc>>(
  component: Component<NodeViewProps<Sc, N>>,
  options: NodeViewOptions<Sc>,
  initial: Node<Sc, N>,
  view: EditorView<Sc, any, any>,
  getPos: () => Option.Option<number>,
  initialDecorations: ReadonlyArray<Decoration>,
  initialInner: DecorationSource
): NodeView<Sc> => {
  let node = initial
  let selected = false
  let decorations = initialDecorations
  let innerDecorations = initialInner
  let notify = noop
  const subscribe = createSubscriber((update) => {
    notify = update
    return () => {
      notify = noop
    }
  })
  const doc = view.dom.ownerDocument
  const tag = node.isInline ? "span" : "div"
  const dom = doc.createElement(options.as ?? tag)
  const contentDOM = node.isLeaf
    ? Option.none()
    : Option.some(doc.createElement(options.contentAs ?? options.as ?? tag))
  const props: NodeViewProps<Sc, N> = {
    get node() {
      subscribe()
      return node
    },
    get selected() {
      subscribe()
      return selected
    },
    get decorations() {
      subscribe()
      return decorations
    },
    get innerDecorations() {
      subscribe()
      return innerDecorations
    },
    view,
    getPos,
    content: (element) => {
      if (Option.isSome(contentDOM)) element.appendChild(contentDOM.value)
    }
  }
  const instance = mount(component, { target: dom, props })
  flushSync()
  const setSelected = (value: boolean) => {
    dom.classList.toggle("ProseMirror-selectednode", value)
    selected = value
    notify()
  }
  const nodeView: NodeView<Sc> = {
    dom,
    update: (next, nextDecorations, nextInner) => {
      if (next.type !== node.type || (options.update && !options.update(next))) return false
      // SAFETY: a node of the same type as `node`, which is named `N`.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      node = next as Node<Sc, N>
      decorations = nextDecorations
      innerDecorations = nextInner
      notify()
      flushSync()
      return true
    },
    selectNode: () => setSelected(true),
    deselectNode: () => setSelected(false),
    stopEvent: (event) => options.stopEvent?.(event) ?? false,
    ignoreMutation: (mutation) =>
      options.ignoreMutation
        ? options.ignoreMutation(mutation)
        : mutation.type !== "selection" && !Option.exists(contentDOM, (content) => content.contains(mutation.target)),
    destroy: () => {
      void unmount(instance)
    }
  }
  if (Option.isSome(contentDOM)) nodeView.contentDOM = contentDOM.value
  return nodeView
}

/**
 * Render nodes with a Svelte component. The component gets
 * `NodeViewProps`; for a node with content, it places the editable
 * content with the `content` attachment.
 *
 * @since 0.5.0
 * @category constructors
 */
export const nodeView =
  <Sc extends AnySchema, N extends NodeNames<Sc> = NodeNames<Sc>>(
    component: Component<NodeViewProps<Sc, N>>,
    options: NodeViewOptions<Sc> = {}
  ): NodeViewConstructor<Sc, N> =>
  (node, view, getPos, decorations, innerDecorations) =>
    makeNodeView(component, options, node, view, getPos, decorations, innerDecorations)
