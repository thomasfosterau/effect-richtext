// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Option from "effect/Option"
import { Plugin } from "../State.ts"
import { drawCellSelection, normalizeSelection } from "./cellselection.ts"
import { fixTables } from "./fixtables.ts"
import { handlePaste } from "./copypaste.ts"
import { handleKeyDown, handleMouseDown, handleTripleClick } from "./input.ts"
import { tableEditingKey } from "./util.ts"

/**
 * Options for `tableEditing`.
 *
 * @since 0.5.0
 * @category models
 */
export interface TableEditingOptions {
  /**
   * Whether a node selection of a whole table stays one, rather than
   * becoming a cell selection of all its cells. Defaults to false.
   */
  readonly allowTableNodeSelection?: boolean
}

/**
 * A plugin that makes cell selections from user input, handles
 * copying and pasting cells, and keeps tables well formed (every row
 * the same width, no overlapping cells).
 *
 * Put it near the end of the plugins: it handles mouse and arrow key
 * events in tables broadly, and more specific plugins (gap cursor,
 * column resizing) should get a turn first.
 *
 * @since 0.5.0
 * @category plugins
 */
export const tableEditing = (options: TableEditingOptions = {}): Plugin<Option.Option<number>> => {
  const allowTableNodeSelection = options.allowTableNodeSelection ?? false
  return new Plugin<Option.Option<number>>({
    key: tableEditingKey,
    // The anchor cell of a cell selection being made with the mouse, so
    // that it continues as transactions (which may move it) come in.
    state: {
      init: () => Option.none(),
      apply(tr, cur) {
        const set = tr.getMeta<number>(tableEditingKey)
        if (Option.isSome(set)) return set.value === -1 ? Option.none() : Option.some(set.value)
        if (Option.isNone(cur) || !tr.docChanged) return cur
        const { deleted, pos } = tr.mapping.mapResult(cur.value)
        return deleted ? Option.none() : Option.some(pos)
      }
    },
    props: {
      decorations: drawCellSelection,
      handleDOMEvents: {
        mousedown: (view, event) => handleMouseDown(view, event)
      },
      createSelectionBetween: (view) =>
        Option.isSome(Option.flatten(tableEditingKey.getState(view.state)))
          ? Option.some(view.state.selection)
          : Option.none(),
      handleTripleClick: (view, pos) => handleTripleClick(view, pos),
      handleKeyDown,
      handlePaste
    },
    appendTransaction: (_, oldState, state) =>
      normalizeSelection(state, fixTables(state, oldState), allowTableNodeSelection)
  })
}
