// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { chainCommands } from "../Commands.ts"
import { type Node, NodeRange } from "../Model.ts"
import { type Command, NodeSelection } from "../State.ts"
import { findWrapping } from "../Transform.ts"
import { fromSync } from "../state/sync-command.ts"
import { dedentOutOfList } from "./dedent.ts"
import type { ListAttributes } from "./schema.ts"
import { getListType, isListNode, safeLiftFromTo, setNodeAttributes } from "./utils.ts"

/**
 * The attributes of the list to wrap in, or a function from the
 * selection's block range to them (`None` when the command shouldn't
 * apply).
 *
 * @since 0.7.0
 * @category models
 */
export type WrapInListGetAttrs<T extends ListAttributes> = T | ((range: NodeRange<any>) => Option.Option<T>)

const rangeAllowsInlineContent = (range: NodeRange<any>): boolean => {
  const { parent, startIndex, endIndex } = range
  for (let index = startIndex; index < endIndex; index++) {
    if (parent.childUnsafe(index).inlineContent) return true
  }
  return false
}

/**
 * A command that wraps the selected blocks in list nodes with the given
 * attributes; selected list nodes take the attributes instead.
 *
 * @since 0.7.0
 * @category commands
 */
export const createWrapInListCommand = <T extends ListAttributes = ListAttributes>(
  getAttrs: WrapInListGetAttrs<T>
): Command =>
  fromSync((state, dispatch) => {
    const { $from, $to } = state.selection
    const blockRange = $from.blockRange($to)
    if (Option.isNone(blockRange)) return false
    let range = blockRange.value
    if (rangeAllowsInlineContent(range) && isListNode(range.parent) && range.depth > 0 && range.startIndex === 0) {
      range = new NodeRange($from, $to, range.depth - 1)
    }
    const attrs = Predicate.isFunction(getAttrs) ? getAttrs(range) : Option.some(getAttrs)
    if (Option.isNone(attrs)) return false
    if (!dispatch) return true

    const { parent, startIndex, endIndex, depth } = range
    const tr = state.tr
    const listType = getListType(state.schema)
    for (let index = endIndex - 1; index >= startIndex; index--) {
      const node = parent.childUnsafe(index)
      if (isListNode(node)) {
        setNodeAttributes(tr, $from.posAtIndex(index, depth), node.attrs, { ...node.attrs, ...attrs.value })
      } else {
        const beforeNode = $from.posAtIndex(index, depth)
        const afterNode = $from.posAtIndex(index + 1, depth)
        const nodeStart = Math.min(beforeNode + 1, afterNode - 1)
        const nodeEnd = Math.max(beforeNode + 1, afterNode - 1)
        const inner = new NodeRange(tr.doc.resolveUnsafe(nodeStart), tr.doc.resolveUnsafe(nodeEnd), depth)
        Option.map(findWrapping(inner, listType, attrs.value), (wrapping) => tr.wrapUnsafe(inner, wrapping))
      }
    }
    dispatch(tr)
    return true
  })

/**
 * Options for `createUnwrapListCommand`.
 *
 * @since 0.7.0
 * @category models
 */
export interface UnwrapListOptions {
  /** Unwrap only lists of this kind. */
  readonly kind?: string
}

const isTargetList = (node: Node<any, any>, kind: string | undefined): boolean =>
  isListNode(node) && (kind === undefined || node.attrs.kind === kind)

const isTargetListsRange = (range: NodeRange<any>, kind: string | undefined): boolean => {
  const { startIndex, endIndex, parent } = range
  for (let index = startIndex; index < endIndex; index++) {
    if (!isTargetList(parent.childUnsafe(index), kind)) return false
  }
  return true
}

/**
 * A command that lifts the content of the list around the selection out
 * of it.
 *
 * @since 0.7.0
 * @category commands
 */
export const createUnwrapListCommand = (options?: UnwrapListOptions): Command => {
  const kind = options?.kind
  return fromSync((state, dispatch) => {
    const selection = state.selection
    if (selection instanceof NodeSelection && isTargetList(selection.node, kind)) {
      if (dispatch) {
        const tr = state.tr
        safeLiftFromTo(tr, tr.selection.from + 1, tr.selection.to - 1)
        dispatch(tr.scrollIntoView())
      }
      return true
    }

    const range = selection.$from.blockRange(selection.$to)
    if (Option.isSome(range) && isTargetListsRange(range.value, kind)) {
      const tr = state.tr
      if (dedentOutOfList(tr, range.value)) {
        dispatch?.(tr)
        return true
      }
    }

    if (Option.isSome(range) && isTargetList(range.value.parent, kind)) {
      if (dispatch) {
        const tr = state.tr
        safeLiftFromTo(tr, range.value.$from.start(range.value.depth), range.value.$to.end(range.value.depth))
        dispatch(tr.scrollIntoView())
      }
      return true
    }

    return false
  })
}

/**
 * A command that unwraps the list around the selection when it already
 * has the given `kind`, and otherwise wraps the selection in a list with
 * the given attributes (or gives the selected lists those attributes).
 * The toolbar's bullet, ordered and task list buttons.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { Effect } from "effect"
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 * import { defineFlatList } from "@thomasfosterau/effect-richtext/FlatList"
 *
 * const editor = createEditorUnsafe(union(defineBasicExtension(), defineFlatList()))
 * Effect.runSync(editor.commands.toggleList({ kind: "task" }))
 * assert.strictEqual(editor.state.doc.childUnsafe(0).toJSON().attrs?.kind, "task")
 * Effect.runSync(editor.commands.toggleList({ kind: "task" }))
 * assert.strictEqual(editor.state.doc.childUnsafe(0).type.name, "paragraph")
 * ```
 *
 * @since 0.7.0
 * @category commands
 */
export const createToggleListCommand = (attrs: ListAttributes): Command =>
  chainCommands(
    createUnwrapListCommand(attrs.kind === undefined ? {} : { kind: attrs.kind }),
    createWrapInListCommand(attrs)
  )
