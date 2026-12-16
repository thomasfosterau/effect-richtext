// Flat lists as an extension for `/Extensions`' editors.
import { defineCommands, defineKeymap, defineNodeSpec, definePlugin, union } from "../Extensions.ts"
import { inputRules } from "../InputRules.ts"
import { protectCollapsed, createToggleCollapsedCommand, type ToggleCollapsedOptions } from "./collapsed.ts"
import { createDedentListCommand, type DedentListOptions } from "./dedent.ts"
import { createIndentListCommand, type IndentListOptions } from "./indent.ts"
import { listInputRules } from "./inputrules.ts"
import { createListKeymap } from "./keymap.ts"
import { createMoveListCommand } from "./move.ts"
import { createListPlugins } from "./plugins.ts"
import { createListSpec, type ListAttributes } from "./schema.ts"
import { createSplitListCommand } from "./split.ts"
import {
  createToggleListCommand,
  createUnwrapListCommand,
  createWrapInListCommand,
  type UnwrapListOptions
} from "./wrap.ts"

/**
 * Options for `defineFlatList`.
 *
 * @since 0.7.0
 * @category models
 */
export interface DefineFlatListOptions {
  /**
   * The `strict` option of the keymap's split, indent and dedent
   * commands, and of the `indentList` and `dedentList` commands' defaults.
   * Defaults to `false`.
   */
  readonly strict?: boolean
  /** Whether to add the list input rules (`- `, `1. `, `[ ] `, `>> `). Defaults to `true`. */
  readonly inputRules?: boolean
}

/**
 * Flat lists for an editor: the `list` node (in the `block` group; see
 * `createListSpec`), its plugins (marker clicks, the node view, native
 * lists on the clipboard), the list keymap (**Enter**, **Backspace**,
 * **Delete**, **Mod-[** and **Mod-]**), the list input rules, and the
 * `toggleList`, `wrapInList`, `unwrapList`, `indentList`, `dedentList`,
 * `splitList`, `moveList`, `toggleCollapsed` and `protectCollapsed`
 * commands.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { Effect } from "effect"
 * import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
 * import { defineFlatList } from "@thomasfosterau/effect-richtext/FlatList"
 *
 * const editor = createEditorUnsafe(union(defineBasicExtension(), defineFlatList()))
 * Effect.runSync(editor.commands.toggleList({ kind: "bullet" }))
 * assert.deepStrictEqual({ ...editor.state.doc.childUnsafe(0).attrs }, {
 *   kind: "bullet",
 *   order: null,
 *   checked: false,
 *   collapsed: false
 * })
 * ```
 *
 * @since 0.7.0
 * @category extensions
 */
export const defineFlatList = (options: DefineFlatListOptions = {}) => {
  const strict = options.strict ?? false
  return union(
    defineNodeSpec("list", createListSpec()),
    definePlugin((schema) => createListPlugins({ schema })),
    definePlugin(options.inputRules === false ? [] : [inputRules({ rules: listInputRules })]),
    defineKeymap(createListKeymap({ strict })),
    defineCommands({
      toggleList: (attrs: ListAttributes) => createToggleListCommand(attrs),
      wrapInList: (attrs: ListAttributes) => createWrapInListCommand(attrs),
      unwrapList: (unwrap?: UnwrapListOptions) => createUnwrapListCommand(unwrap),
      indentList: (indent?: IndentListOptions) => createIndentListCommand({ strict, ...indent }),
      dedentList: (dedent?: DedentListOptions) => createDedentListCommand({ strict, ...dedent }),
      splitList: () => createSplitListCommand({ strict }),
      moveList: (direction: "up" | "down") => createMoveListCommand(direction),
      toggleCollapsed: (toggle?: ToggleCollapsedOptions) => createToggleCollapsedCommand(toggle),
      protectCollapsed: () => protectCollapsed
    })
  )
}
