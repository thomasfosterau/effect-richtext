// Ported from prosemirror-flat-list (MIT, ocavue).
import {
  chainCommands,
  deleteSelection,
  joinTextblockBackward,
  joinTextblockForward,
  selectNodeBackward,
  selectNodeForward
} from "../Commands.ts"
import type { Command } from "../State.ts"
import { protectCollapsed } from "./collapsed.ts"
import { createDedentListCommand } from "./dedent.ts"
import { createIndentListCommand } from "./indent.ts"
import { joinCollapsedListBackward, joinListUp } from "./join.ts"
import { createSplitListCommand } from "./split.ts"

/**
 * Options for `createListKeymap`.
 *
 * @since 0.7.0
 * @category models
 */
export interface ListKeymapOptions {
  /**
   * The `strict` option of the split, indent and dedent commands.
   * Defaults to `false`.
   */
  readonly strict?: boolean
}

const createEnterCommand = (options?: ListKeymapOptions): Command =>
  chainCommands(protectCollapsed, createSplitListCommand(options))

/**
 * The **Enter** command: `protectCollapsed`, then `createSplitListCommand`.
 *
 * @since 0.7.0
 * @category commands
 */
export const enterCommand: Command = createEnterCommand()

/**
 * The **Backspace** command: `protectCollapsed`, `deleteSelection`,
 * `joinListUp`, `joinCollapsedListBackward`, `joinTextblockBackward`,
 * then `selectNodeBackward`.
 *
 * @since 0.7.0
 * @category commands
 */
export const backspaceCommand: Command = chainCommands(
  protectCollapsed,
  deleteSelection,
  joinListUp,
  joinCollapsedListBackward,
  joinTextblockBackward,
  selectNodeBackward
)

/**
 * The **Delete** command: `protectCollapsed`, `deleteSelection`,
 * `joinTextblockForward`, then `selectNodeForward`.
 *
 * @since 0.7.0
 * @category commands
 */
export const deleteCommand: Command = chainCommands(
  protectCollapsed,
  deleteSelection,
  joinTextblockForward,
  selectNodeForward
)

/**
 * The list keymap: **Enter** (`enterCommand`), **Backspace**
 * (`backspaceCommand`), **Delete** (`deleteCommand`), **Mod-[** to dedent
 * and **Mod-]** to indent.
 *
 * @since 0.7.0
 * @category keymaps
 */
export const createListKeymap = (options?: ListKeymapOptions) => ({
  Enter: createEnterCommand(options),
  Backspace: backspaceCommand,
  Delete: deleteCommand,
  "Mod-[": createDedentListCommand(options),
  "Mod-]": createIndentListCommand(options)
})

/**
 * `createListKeymap` with the default options.
 *
 * @since 0.7.0
 * @category keymaps
 */
export const listKeymap = createListKeymap()
