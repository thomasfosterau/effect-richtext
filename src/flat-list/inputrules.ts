// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { InputRule, type InputRuleHandler } from "../InputRules.ts"
import type { Attrs } from "../Model.ts"
import { findWrapping } from "../Transform.ts"
import type { ListAttributes } from "./schema.ts"
import { getListType, isListNode, parseInteger } from "./utils.ts"

/**
 * Computes a list input rule's attributes from the match and, when the
 * textblock already starts a list node, that node's attributes.
 *
 * @since 0.7.0
 * @category models
 */
export type ListInputRuleAttributesGetter = (options: {
  readonly match: RegExpMatchArray
  readonly attributes?: ListAttributes
}) => ListAttributes

/**
 * A list input rule's handler: it deletes the matched text, then updates
 * the list node that the textblock starts (`None` when nothing changes),
 * or wraps the textblock in a new list node.
 *
 * @since 0.7.0
 * @category input rules
 */
export const createListInputRuleHandler =
  (getAttrs: ListAttributes | ListInputRuleAttributesGetter): InputRuleHandler =>
  (state, match, start, end) => {
    const tr = state.tr
    tr.deleteRangeUnsafe(start, end)
    const $pos = tr.selection.$from
    const listNode = $pos.index(-1) === 0 ? Option.some($pos.node(-1)) : Option.none()
    if (Option.isSome(listNode) && isListNode(listNode.value)) {
      const oldAttrs: Attrs = listNode.value.attrs
      const newAttrs: Attrs = Predicate.isFunction(getAttrs) ? getAttrs({ match, attributes: oldAttrs }) : getAttrs
      const entries = Object.entries(newAttrs).filter(([key, value]) => oldAttrs[key] !== value)
      return Array.match(entries, {
        onEmpty: () => Option.none(),
        onNonEmpty: (changed) => {
          const pos = $pos.beforeUnsafe(-1)
          for (const [key, value] of changed) tr.setNodeAttributeUnsafe(pos, key, value)
          return Option.some(tr)
        }
      })
    }
    const range = tr.doc.resolveUnsafe(start).blockRange()
    if (Option.isNone(range)) return Option.none()
    const newAttrs: Attrs = Predicate.isFunction(getAttrs) ? getAttrs({ match }) : getAttrs
    return Option.map(findWrapping(range.value, getListType(state.schema), newAttrs), (wrapping) =>
      tr.wrapUnsafe(range.value, wrapping)
    )
  }

/**
 * An input rule that wraps a textblock in a list node (or updates the
 * list node it starts) when text matching `regexp` is typed at its start.
 *
 * @since 0.7.0
 * @category input rules
 */
export const wrappingListInputRule = (
  regexp: RegExp,
  getAttrs: ListAttributes | ListInputRuleAttributesGetter
): InputRule => new InputRule(regexp, createListInputRuleHandler(getAttrs))

/**
 * `- ` or `* ` starts a bullet list.
 *
 * @since 0.7.0
 * @category input rules
 */
export const bulletListInputRule: InputRule = wrappingListInputRule(/^\s?([*-])\s$/, {
  kind: "bullet",
  collapsed: false
})

/**
 * `1. ` starts an ordered list; a number above 1 becomes its `order`.
 *
 * @since 0.7.0
 * @category input rules
 */
export const orderedListInputRule: InputRule = wrappingListInputRule(/^\s?(\d{1,9})\.\s$/, ({ match }) => {
  const order = parseInteger(match[1])
  return { kind: "ordered", collapsed: false, order: order !== null && order >= 2 ? order : null }
})

/**
 * `[ ] ` or `[x] ` starts a task list.
 *
 * @since 0.7.0
 * @category input rules
 */
export const taskListInputRule: InputRule = wrappingListInputRule(/^\s?\[([\sX]?)\]\s$/i, ({ match }) => ({
  kind: "task",
  checked: ["x", "X"].includes(match[1]),
  collapsed: false
}))

/**
 * `>> ` starts a toggle list.
 *
 * @since 0.7.0
 * @category input rules
 */
export const toggleListInputRule: InputRule = wrappingListInputRule(/^\s?>>\s$/, { kind: "toggle" })

/**
 * The bullet, ordered, task and toggle list input rules, for
 * `inputRules({ rules })`.
 *
 * @since 0.7.0
 * @category input rules
 */
export const listInputRules: ReadonlyArray<InputRule> = [
  bulletListInputRule,
  orderedListInputRule,
  taskListInputRule,
  toggleListInputRule
]
