// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import {
  type AnySchema,
  type AttributeDefinition,
  type Attrs,
  type Node,
  NodeRange,
  type NodeType,
  type ResolvedPos,
  Slice
} from "../Model.ts"
import { type Command, type EditorState, type EditorViewLike, TextSelection, type Transaction } from "../State.ts"
import { liftTarget } from "../Transform.ts"
import type { ListAttributes } from "./schema.ts"

/**
 * Wrap a command so that each transaction it dispatches goes through
 * `patch` first.
 *
 * @internal
 */
export const patchCommand =
  (patch: (tr: Transaction<any>) => Transaction<any>) =>
  <E, R>(command: Command<any, E, R>): Command<any, E, R> =>
  (state, dispatch, view) =>
    command(state, dispatch && ((tr) => dispatch(patch(tr))), view)

const typeNameKey = "PROSEMIRROR_FLAT_LIST_TYPE_NAME"

/**
 * The name of the schema's list node type: the first node type in the
 * `flatList` group. Throws when the schema has none.
 *
 * @internal
 */
export const getListTypeName = (schema: AnySchema): string => {
  const cached = schema.cached[typeNameKey]
  if (Predicate.isString(cached)) return cached
  const found = Array.findFirst(Record.values(schema.nodes), (type: NodeType<any, any>) =>
    (type.spec.group || "").split(" ").includes("flatList")
  )
  if (Option.isNone(found))
    throw new TypeError("[effect-richtext/FlatList] Unable to find a flat list type in the schema")
  schema.cached[typeNameKey] = found.value.name
  return found.value.name
}

/**
 * The schema's list node type (see `getListTypeName`).
 *
 * @since 0.7.0
 * @category utils
 */
export const getListType = <Sc extends AnySchema>(schema: Sc): NodeType<Sc, any> =>
  // SAFETY: `getListTypeName` names one of the schema's node types.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  schema.nodes[getListTypeName(schema)] as NodeType<Sc, any>

/**
 * Whether a node type is its schema's list node type.
 *
 * @since 0.7.0
 * @category guards
 */
export const isListType = (type: NodeType<any, any>): boolean => getListTypeName(type.schema) === type.name

/**
 * Whether a node is a list node. Accepts an `Option`, for a child that
 * may be absent.
 *
 * @since 0.7.0
 * @category guards
 */
export const isListNode = (node: Node<any, any> | Option.Option<Node<any, any>>): boolean =>
  Option.isOption(node) ? Option.exists(node, (value) => isListType(value.type)) : isListType(node.type)

// A new list node keeps the `kind` of the one it splits from, and any
// attribute whose spec sets `splittable: true` (as prosemirror-splittable
// reads it); per-item state such as `checked` resets.
const isSplittable = (spec: AttributeDefinition): boolean =>
  Predicate.hasProperty(spec, "splittable") && spec.splittable === true

/**
 * The attributes of a new list node made from `listNode`: its `kind` and
 * its `splittable` attributes.
 *
 * @internal
 */
export const deriveListAttributes = (listNode: Node<any, any>): Attrs => {
  const inherited = Record.filter(listNode.type.spec.attrs ?? {}, isSplittable)
  return { ...Record.map(inherited, (_, name) => listNode.attrs[name]), kind: listNode.attrs.kind }
}

/**
 * The attributes for a list node a command adds inside `range`: those
 * derived from the closest list node around or in it (see
 * `deriveListAttributes`), so that a schema needn't default `kind`.
 * `undefined`, for the schema's defaults, when there is none.
 *
 * @internal
 */
export const newListAttributes = (range: NodeRange<any>): Attrs | undefined =>
  Option.getOrUndefined(Option.map(closestListNode(range), deriveListAttributes))

const closestListNode = (range: NodeRange<any>): Option.Option<Node<any, any>> => {
  const { $from, depth, parent, startIndex, endIndex } = range
  const around = Array.findFirst(Array.reverse(Array.range(0, depth)), (delta) => isListNode($from.node(delta)))
  if (Option.isSome(around)) return Option.some($from.node(around.value))
  return Array.findFirst(Array.range(startIndex, endIndex - 1), (index) => isListNode(parent.maybeChild(index))).pipe(
    Option.flatMap((index) => parent.maybeChild(index))
  )
}

/**
 * Whether a node is a collapsed list node.
 *
 * @since 0.7.0
 * @category guards
 */
export const isCollapsedListNode = (node: Node<any, any>): boolean => isListNode(node) && !!node.attrs.collapsed

/**
 * Whether a node is a list node whose first child is a list node too. Such
 * a node shows no marker: it only indents its children one more level.
 *
 * @internal
 */
export const isHiddenWrapper = (node: Node<any, any> | Option.Option<Node<any, any>>): boolean => {
  const currentNode = Option.isOption(node) ? node : Option.some(node)
  return Option.exists(currentNode, (list) => isListNode(list) && isListNode(list.firstChild))
}

/**
 * Whether any list node around `$pos` is collapsed.
 *
 * @internal
 */
export const inCollapsedList = ($pos: ResolvedPos<any>): boolean => {
  for (let depth = $pos.depth; depth >= 0; depth--) {
    if (isCollapsedListNode($pos.node(depth))) return true
  }
  return false
}

/**
 * Whether every node of a range is a list node.
 *
 * @since 0.7.0
 * @category utils
 */
export const isListsRange = (range: NodeRange<any>): boolean => {
  const { startIndex, endIndex, parent } = range
  for (let index = startIndex; index < endIndex; index++) {
    if (!isListNode(parent.childUnsafe(index))) return false
  }
  return true
}

/**
 * The smallest block range that covers both positions and holds only
 * sibling list nodes.
 *
 * @since 0.7.0
 * @category utils
 */
export const findListsRange = <Sc extends AnySchema>(
  $from: ResolvedPos<Sc>,
  $to: ResolvedPos<Sc> = $from
): Option.Option<NodeRange<Sc>> => {
  if ($to.pos < $from.pos) return findListsRange($to, $from)
  let range = $from.blockRange($to)
  while (Option.isSome(range)) {
    if (isListsRange(range.value)) return range
    if (range.value.depth <= 0) break
    range = Option.some(new NodeRange($from, $to, range.value.depth - 1))
  }
  return Option.none()
}

/** @internal */
export const atStartBlockBoundary = ($pos: ResolvedPos<any>, depth: number): boolean => {
  for (let delta = depth; delta <= $pos.depth; delta++) {
    if ($pos.node(delta).isTextblock) continue
    if ($pos.index(delta) !== 0) return false
  }
  return true
}

/** @internal */
export const atEndBlockBoundary = ($pos: ResolvedPos<any>, depth: number): boolean => {
  for (let delta = depth; delta <= $pos.depth; delta++) {
    if ($pos.node(delta).isTextblock) continue
    if ($pos.index(delta) !== $pos.node(delta).childCount - 1) return false
  }
  return true
}

/**
 * A deeper block range covering the same content, if there is one.
 *
 * @internal
 */
export const zoomInRange = <Sc extends AnySchema>(range: NodeRange<Sc>): Option.Option<NodeRange<Sc>> => {
  const { $from, $to, depth, start, end } = range
  const doc = $from.doc
  const deeper = ($from.pos > start ? $from : doc.resolveUnsafe(start + 1)).blockRange(
    $to.pos < end ? $to : doc.resolveUnsafe(end - 1)
  )
  return Option.filter(deeper, (inner) => inner.depth > depth)
}

/**
 * A function that returns `pos` mapped through the steps added to `tr`
 * since this call.
 *
 * @internal
 */
export const mapPos = (tr: Transaction<any>, pos: number): (() => number) => {
  let nextStepIndex = tr.steps.length
  return () => {
    if (nextStepIndex < tr.steps.length) {
      const mapping = tr.mapping.slice(nextStepIndex)
      nextStepIndex = tr.steps.length
      pos = mapping.map(pos)
    }
    return pos
  }
}

/**
 * Lift a range out of its parent, when it can be lifted.
 *
 * @internal
 */
export const safeLift = (tr: Transaction<any>, range: NodeRange<any>): boolean =>
  Option.match(liftTarget(range), {
    onNone: () => false,
    onSome: (target) => {
      tr.liftUnsafe(range, target)
      return true
    }
  })

/** @internal */
export const safeLiftFromTo = (tr: Transaction<any>, from: number, to: number): boolean =>
  Option.exists(tr.doc.resolveUnsafe(from).blockRange(tr.doc.resolveUnsafe(to)), (range) => safeLift(tr, range))

/**
 * Set the attributes in `newAttrs` that differ from `oldAttrs` on the
 * node at `pos`. Returns whether any changed.
 *
 * @internal
 */
export const setNodeAttributes = (tr: Transaction<any>, pos: number, oldAttrs: Attrs, newAttrs: Attrs): boolean => {
  let needUpdate = false
  for (const [key, value] of Object.entries(newAttrs)) {
    if (value !== oldAttrs[key]) {
      tr.setNodeAttributeUnsafe(pos, key, value)
      needUpdate = true
    }
  }
  return needUpdate
}

/**
 * Merge `attrs` into the attributes of the list node at `pos`. Returns
 * whether any changed.
 *
 * @internal
 */
export const setListAttributes = (tr: Transaction<any>, pos: number, attrs: ListAttributes): boolean =>
  Option.exists(
    Option.filter(tr.doc.resolveUnsafe(pos).nodeAfter, (node) => isListNode(node)),
    (node) => setNodeAttributes(tr, pos, node.attrs, { ...node.attrs, ...attrs })
  )

/**
 * The cursor, when the selection is a cursor at the start of its
 * textblock (as the view sees it, when there is a view).
 *
 * @internal
 */
export const atTextblockStart = (
  state: EditorState<any, any, any>,
  view?: EditorViewLike
): Option.Option<ResolvedPos<any>> => {
  const sel = state.selection
  const $cursor = sel instanceof TextSelection ? sel.$cursor : Option.none()
  return Option.filter($cursor, (cursor) => (view ? view.endOfTextblock("backward", state) : cursor.parentOffset <= 0))
}

/**
 * Parse a decimal integer attribute; `null` when it is absent or not a
 * safe integer.
 *
 * @since 0.7.0
 * @category utils
 */
export const parseInteger = (attr: string | null | undefined): number | null => {
  if (attr == null) return null
  const int = Number.parseInt(attr, 10)
  return Number.isSafeInteger(int) ? int : null
}

/**
 * Find an `<input type="checkbox">` in a `<li>`, without descending into
 * a nested list.
 *
 * @since 0.7.0
 * @category utils
 */
export const findCheckboxInListItem = (node: Element, depth = 0, maxDepth = 3): Option.Option<Element> => {
  if (node.nodeName === "INPUT" && node.getAttribute("type") === "checkbox") return Option.some(node)
  if ((depth > 0 && ["UL", "OL", "LI"].includes(node.nodeName)) || depth >= maxDepth) return Option.none()
  for (const child of globalThis.Array.from(node.children)) {
    const checkbox = findCheckboxInListItem(child, depth + 1, maxDepth)
    if (Option.isSome(checkbox)) return checkbox
  }
  return Option.none()
}

/**
 * Lower the open depth of a slice that holds a single list node, so that
 * text copied from deep in a nested list doesn't paste the whole list
 * structure.
 *
 * @since 0.7.0
 * @category utils
 */
export const unwrapListSlice = <Sc extends AnySchema>(slice: Slice<Sc>): Slice<Sc> => {
  while (
    slice.openStart >= 2 &&
    slice.openEnd >= 2 &&
    slice.content.childCount === 1 &&
    isListNode(slice.content.childUnsafe(0))
  ) {
    slice = new Slice(slice.content.childUnsafe(0).content, slice.openStart - 1, slice.openEnd - 1)
  }
  return slice
}

/**
 * A debugging string describing the nodes of a range.
 *
 * @since 0.7.0
 * @category utils
 */
export const rangeToString = (range: NodeRange<any>): string =>
  range.parent.content.cutByIndex(range.startIndex, range.endIndex).toString()

/**
 * The positions a list command acts on: `options.from` / `options.to`,
 * defaulting to the selection's.
 *
 * @internal
 */
export const commandPositions = (
  tr: Transaction<any>,
  options?: { readonly from?: number | undefined; readonly to?: number | undefined }
): readonly [ResolvedPos<any>, ResolvedPos<any>] => [
  options?.from === undefined ? tr.selection.$from : tr.doc.resolveUnsafe(options.from),
  options?.to === undefined ? tr.selection.$to : tr.doc.resolveUnsafe(options.to)
]

/**
 * Split a range before its child at `splitIndex`: the range of the
 * children before, and a thunk for the range of the rest, mapped through
 * the steps added in the meantime.
 *
 * @internal
 */
export const splitRangeAt = (
  range: NodeRange<any>,
  tr: Transaction<any>,
  splitIndex: number
): Option.Option<readonly [NodeRange<any>, () => Option.Option<NodeRange<any>>]> => {
  const { $from, $to, depth } = range
  const splitPos = $from.posAtIndex(splitIndex, depth)
  return Option.map($from.blockRange(tr.doc.resolveUnsafe(splitPos - 1)), (first) => {
    const getFrom = mapPos(tr, splitPos + 1)
    const getTo = mapPos(tr, $to.pos)
    return [first, () => tr.doc.resolveUnsafe(getFrom()).blockRange(tr.doc.resolveUnsafe(getTo()))] as const
  })
}
