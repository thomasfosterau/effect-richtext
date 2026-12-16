// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
import * as R from "effect/Record"
import { chainCommands, createParagraphNear, newlineInCode, splitBlock } from "../Commands.ts"
import { type AttributeDefinition, Fragment, type Node, NodeRange, Slice } from "../Model.ts"
import { type Command, type EditorState, NodeSelection, Selection, TextSelection, type Transaction } from "../State.ts"
import { canSplit } from "../Transform.ts"
import { fromSync } from "../state/sync-command.ts"
import { withAutoFixList } from "./autofix.ts"
import { dedentNodeRange } from "./dedent.ts"
import { isListNode } from "./utils.ts"

/**
 * Options for `createSplitListCommand`.
 *
 * @since 0.7.0
 * @category models
 */
export interface SplitListOptions {
  /**
   * Never leave a list node whose first child is a list node (a list
   * node with a hidden marker). **Enter** in an empty list node dedents
   * it, so this is `createDedentListCommand`'s `strict` option.
   * Defaults to `false`.
   */
  readonly strict?: boolean
}

/**
 * The **Enter** of `prosemirror-commands`' base keymap without
 * `liftEmptyBlock`.
 *
 * @since 0.7.0
 * @category commands
 */
export const enterWithoutLift: Command = chainCommands(newlineInCode, createParagraphNear, splitBlock)

// A new list node keeps the `kind` of the one it splits from, and any
// attribute whose spec sets `splittable: true` (as prosemirror-splittable
// reads it); per-item state such as `checked` resets.
const isSplittable = (spec: AttributeDefinition): boolean =>
  P.hasProperty(spec, "splittable") && spec.splittable === true

const deriveListAttributes = (listNode: Node<any, any>) => {
  const inherited = R.filter(listNode.type.spec.attrs ?? {}, isSplittable)
  return { ...R.map(inherited, (_, name) => listNode.attrs[name]), kind: listNode.attrs.kind }
}

const isBlockNodeSelection = (selection: Selection<any>): selection is NodeSelection<any> =>
  selection instanceof NodeSelection && selection.node.type.isBlock

const splitBlockNodeSelectionInList = fromSync((state, dispatch) => {
  const selection = state.selection
  if (!isBlockNodeSelection(selection)) return false
  const { $to, node } = selection
  const parent = $to.parent
  // Only a list node holding just this one non-list block.
  if (
    isListNode(node) ||
    !isListNode(parent) ||
    parent.childCount !== 1 ||
    !Option.exists(parent.firstChild, (child) => child === node)
  ) {
    return false
  }
  const listType = parent.type
  const nextList = listType.createAndFillOption(deriveListAttributes(parent))
  if (Option.isNone(nextList)) return false
  if (dispatch) {
    const tr = state.tr
    const cutPoint = $to.pos
    tr.replaceUnsafe(cutPoint, cutPoint, new Slice(Fragment.fromArray([listType.createUnsafe(), nextList.value]), 1, 1))
    const newSelection = TextSelection.near(tr.doc.resolveUnsafe(cutPoint))
    if (newSelection instanceof TextSelection) {
      tr.setSelectionUnsafe(newSelection)
      dispatch(tr)
    }
  }
  return true
})

const splitListInner =
  (strict: boolean): Command =>
  (state, dispatch, view) =>
    Effect.suspend(() => {
      if (isBlockNodeSelection(state.selection)) return Effect.succeed(false)
      const { $from, $to } = state.selection
      if (!$from.sameParent($to) || $from.depth < 2) return Effect.succeed(false)
      const listDepth = $from.depth - 1
      const listNode = $from.node(listDepth)
      if (!isListNode(listNode)) return Effect.succeed(false)

      const parentEmpty = $from.parent.content.size === 0
      // In the list's first child: dedent when the block is empty, else split
      // the list. In a later child: a new paragraph when the block is empty.
      if ($from.index(listDepth) === 0) {
        if (parentEmpty) {
          return fromSync((current, dispatchSync) => {
            const $listEnd = current.doc.resolveUnsafe($from.end(listDepth))
            const listParentDepth = listDepth - 1
            const listParent = $from.node(listParentDepth)
            // Dedent the whole list when it is its parent's last child, else
            // only its content.
            const range =
              $from.index(listParentDepth) === listParent.childCount - 1
                ? new NodeRange($from, $listEnd, listParentDepth)
                : new NodeRange($from, $listEnd, listDepth)
            const tr = current.tr
            if (dedentNodeRange(range, tr, strict)) {
              dispatchSync?.(tr)
              return true
            }
            return false
          })(state, dispatch, view)
        }
        return fromSync((current, dispatchSync) => doSplitList(current, listNode, dispatchSync))(state, dispatch, view)
      }
      return parentEmpty ? enterWithoutLift(state, dispatch, view) : Effect.succeed(false)
    })

/**
 * A command that splits the list node around the selection, as **Enter**
 * does: an empty first block dedents the list, a non-empty one splits
 * it into a new list node of the same kind, and an empty later block
 * becomes a new paragraph.
 *
 * @since 0.7.0
 * @category commands
 */
export const createSplitListCommand = (options?: SplitListOptions): Command =>
  withAutoFixList(chainCommands(splitBlockNodeSelectionInList, splitListInner(options?.strict ?? false)))

/**
 * Split `listNode` at the selection, in ProseMirror's synchronous style.
 *
 * @internal
 */
export function doSplitList(
  state: EditorState<any, any, any>,
  listNode: Node<any, any>,
  dispatch?: (tr: Transaction<any>) => void
): boolean {
  const tr = state.tr
  const listType = listNode.type
  const newAttrs = deriveListAttributes(listNode)

  tr.deleteUnsafe(tr.selection.from, tr.selection.to)
  const { $from, $to } = tr.selection
  const atStart = $to.parentOffset === 0
  const atEnd = $to.parentOffset === $to.parent.content.size

  if (atStart || (atEnd && listNode.attrs.collapsed)) {
    const newList = listType.createAndFillOption(newAttrs)
    if (Option.isNone(newList)) return false
    if (dispatch) {
      if (atStart) {
        tr.insertUnsafe($from.beforeUnsafe(-1), newList.value)
      } else {
        const pos = $from.afterUnsafe(-1)
        tr.insertUnsafe(pos, newList.value)
        tr.setSelectionUnsafe(Selection.near(tr.doc.resolveUnsafe(pos)))
      }
      dispatch(tr.scrollIntoView())
    }
    return true
  }

  // At the end, the new item starts with the default block (a paragraph);
  // elsewhere it keeps the current block's type (a heading, say).
  const nextType = atEnd ? listNode.contentMatchAtUnsafe(0).defaultType : Option.none()
  const typesAfter = [Option.some({ type: listType, attrs: newAttrs }), Option.map(nextType, (type) => ({ type }))]
  if (!canSplit(tr.doc, $from.pos, 2, typesAfter)) return false
  dispatch?.(tr.splitUnsafe($from.pos, 2, typesAfter).scrollIntoView())
  return true
}
