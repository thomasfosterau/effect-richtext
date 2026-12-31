// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
// Wires user input (arrow keys, deletion, triple clicks, pasting and
// mouse selection) to table functionality.
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { keydownHandler } from "../Keymap.ts"
import type { ResolvedPos } from "../Model.ts"
import { type Command, type EditorState, Selection, TextSelection, type Transaction } from "../State.ts"
import type { EditorView } from "../View.ts"
import { CellSelection } from "./cellselection.ts"
import { deleteCellSelection, type Direction, syncCommand } from "./commands.ts"
import { isCellNode } from "./schema.ts"
import { cellAround, inSameTable, nextCell, tableEditingKey } from "./util.ts"

type Axis = "horiz" | "vert"

const maybeSetSelection = (
  state: EditorState<any, any, any>,
  dispatch: ((tr: Transaction<any>) => void) | undefined,
  selection: Selection<any>
): boolean => {
  if (selection.eq(state.selection)) return false
  if (dispatch) dispatch(state.tr.setSelectionUnsafe(selection).scrollIntoView())
  return true
}

// The position before the cell the cursor is at the end of, when
// further motion would move out of the cell.
// fallow-ignore-next-line complexity -- ported as is from prosemirror-tables
function atEndOfCell(view: EditorView<any, any, any>, axis: Axis, dir: number): Option.Option<number> {
  if (!(view.state.selection instanceof TextSelection)) return Option.none()
  const { $head } = view.state.selection
  for (let delta = $head.depth - 1; delta >= 0; delta--) {
    const parent = $head.node(delta)
    const index = dir < 0 ? $head.index(delta) : $head.indexAfter(delta)
    if (index !== (dir < 0 ? 0 : parent.childCount)) return Option.none()
    if (isCellNode(parent)) {
      const cellPos = $head.beforeUnsafe(delta)
      const dirStr = axis === "vert" ? (dir > 0 ? "down" : "up") : dir > 0 ? "right" : "left"
      return view.endOfTextblock(dirStr) ? Option.some(cellPos) : Option.none()
    }
  }
  return Option.none()
}

/**
 * A command that moves the selection out of a cell with an arrow key.
 *
 * @internal
 */
export const arrow = (axis: Axis, dir: Direction): Command =>
  syncCommand((state, dispatch, view) => {
    if (!view) return false
    const sel = state.selection
    if (sel instanceof CellSelection) return maybeSetSelection(state, dispatch, Selection.near(sel.$headCell, dir))
    if (axis !== "horiz" && !sel.empty) return false
    const end = atEndOfCell(view, axis, dir)
    if (Option.isNone(end)) return false
    if (axis === "horiz") {
      return maybeSetSelection(state, dispatch, Selection.near(state.doc.resolveUnsafe(sel.head + dir), dir))
    }
    const $cell = state.doc.resolveUnsafe(end.value)
    const newSel = Option.match(nextCell($cell, axis, dir), {
      onSome: ($next) => Selection.near($next, 1),
      onNone: () =>
        dir < 0
          ? Selection.near(state.doc.resolveUnsafe($cell.beforeUnsafe(-1)), -1)
          : Selection.near(state.doc.resolveUnsafe($cell.afterUnsafe(-1)), 1)
    })
    return maybeSetSelection(state, dispatch, newSel)
  })

const shiftArrow = (axis: Axis, dir: Direction): Command =>
  syncCommand((state, dispatch, view) => {
    if (!view) return false
    const sel = state.selection
    let cellSel: CellSelection<any>
    if (sel instanceof CellSelection) {
      cellSel = sel
    } else {
      const end = atEndOfCell(view, axis, dir)
      if (Option.isNone(end)) return false
      cellSel = new CellSelection(state.doc.resolveUnsafe(end.value))
    }
    const $head = nextCell(cellSel.$headCell, axis, dir)
    if (Option.isNone($head)) return false
    return maybeSetSelection(state, dispatch, new CellSelection(cellSel.$anchorCell, $head.value))
  })

/**
 * The keydown handler of `tableEditing`.
 *
 * @internal
 */
export const handleKeyDown = keydownHandler({
  ArrowLeft: arrow("horiz", -1),
  ArrowRight: arrow("horiz", 1),
  ArrowUp: arrow("vert", -1),
  ArrowDown: arrow("vert", 1),
  "Shift-ArrowLeft": shiftArrow("horiz", -1),
  "Shift-ArrowRight": shiftArrow("horiz", 1),
  "Shift-ArrowUp": shiftArrow("vert", -1),
  "Shift-ArrowDown": shiftArrow("vert", 1),
  Backspace: deleteCellSelection,
  "Mod-Backspace": deleteCellSelection,
  Delete: deleteCellSelection,
  "Mod-Delete": deleteCellSelection
})

/**
 * Select the cell around `pos` on a triple click.
 *
 * @internal
 */
export const handleTripleClick = (view: EditorView<any, any, any>, pos: number): boolean =>
  Option.match(cellAround(view.state.doc.resolveUnsafe(pos)), {
    onNone: () => false,
    onSome: ($cell) => {
      view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(new CellSelection($cell)))
      return true
    }
  })

const isDOMNode = (target: EventTarget | null): target is globalThis.Node => Predicate.hasProperty(target, "nodeType")

function domInCell(view: EditorView<any, any, any>, target: EventTarget | null): Option.Option<globalThis.Node> {
  for (let node = isDOMNode(target) ? target : null; node && node !== view.dom; node = node.parentNode) {
    if (node.nodeName === "TD" || node.nodeName === "TH") return Option.some(node)
  }
  return Option.none()
}

function cellUnderMouse(view: EditorView<any, any, any>, event: MouseEvent): Option.Option<ResolvedPos<any>> {
  return Option.flatMap(view.posAtCoords({ left: event.clientX, top: event.clientY }), ({ inside, pos }) =>
    // Prefer `inside`, which is more accurate with merged cells.
    Option.orElse(inside >= 0 ? cellAround(view.state.doc.resolveUnsafe(inside)) : Option.none(), () =>
      cellAround(view.state.doc.resolveUnsafe(pos))
    )
  )
}

/**
 * Start a cell selection on a mouse press in a cell.
 *
 * @internal
 */
export function handleMouseDown(view: EditorView<any, any, any>, startEvent: MouseEvent): void {
  // Only the main button, so that the context menu doesn't select cells.
  if (startEvent.button !== 0) return
  if (startEvent.ctrlKey || startEvent.metaKey) return

  const startDOMCell = domInCell(view, startEvent.target)
  const selectingCells = () => Option.flatten(tableEditingKey.getState(view.state))

  // Create and dispatch a cell selection between the given anchor and
  // the position under the mouse.
  const setCellSelection = ($anchor: ResolvedPos<any>, event: MouseEvent): void => {
    const starting = Option.isNone(selectingCells())
    const under = Option.filter(cellUnderMouse(view, event), ($head) => inSameTable($anchor, $head))
    if (Option.isNone(under) && !starting) return
    const selection = new CellSelection(
      $anchor,
      Option.getOrElse(under, () => $anchor)
    )
    if (starting || !view.state.selection.eq(selection)) {
      const tr = view.state.tr.setSelectionUnsafe(selection)
      if (starting) tr.setMeta(tableEditingKey, $anchor.pos)
      view.dispatchUnsafe(tr)
    }
  }

  // Stop listening to mouse motion events.
  const stop = (): void => {
    view.root.removeEventListener("mouseup", stop)
    view.root.removeEventListener("dragstart", stop)
    view.root.removeEventListener("mousemove", move)
    if (Option.isSome(selectingCells())) view.dispatchUnsafe(view.state.tr.setMeta(tableEditingKey, -1))
  }

  const move = (event: Event): void => {
    if (!(event instanceof MouseEvent)) return
    const anchor = selectingCells()
    let $anchor = Option.none<ResolvedPos<any>>()
    if (Option.isSome(anchor)) {
      // Continuing an existing cross-cell selection
      $anchor = Option.some(view.state.doc.resolveUnsafe(anchor.value))
    } else if (Option.getOrUndefined(domInCell(view, event.target)) !== Option.getOrUndefined(startDOMCell)) {
      // Moving out of the initial cell: start a new cell selection
      $anchor = cellUnderMouse(view, startEvent)
      if (Option.isNone($anchor)) {
        stop()
        return
      }
    }
    if (Option.isSome($anchor)) setCellSelection($anchor.value, event)
  }

  // With shift, a selection that starts in another cell than the one
  // under the mouse becomes a cell selection.
  const $otherAnchor = Option.filter(
    cellAround(view.state.selection.$anchor),
    ($anchor) => !Option.exists(cellUnderMouse(view, startEvent), ($cell) => $cell.pos === $anchor.pos)
  )
  if (startEvent.shiftKey && view.state.selection instanceof CellSelection) {
    // Adding to an existing cell selection
    setCellSelection(view.state.selection.$anchorCell, startEvent)
    startEvent.preventDefault()
  } else if (startEvent.shiftKey && Option.isSome(startDOMCell) && Option.isSome($otherAnchor)) {
    setCellSelection($otherAnchor.value, startEvent)
    startEvent.preventDefault()
  } else if (Option.isNone(startDOMCell)) {
    // Not in a cell: let the default behavior happen.
    return
  }

  view.root.addEventListener("mouseup", stop)
  view.root.addEventListener("dragstart", stop)
  view.root.addEventListener("mousemove", move)
}
