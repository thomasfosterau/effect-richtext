// Ported from prosemirror-tables (MIT, Marijn Haverbeke and others).
import * as Option from "effect/Option"
import type { Attrs, Node } from "../Model.ts"
import { type EditorState, Plugin, PluginKey, type Transaction } from "../State.ts"
import { Decoration, DecorationSet, type EditorView, type NodeView } from "../View.ts"
import { tableNodeTypes } from "./schema.ts"
import { cellAt, cellAttrs, TableMap } from "./tablemap.ts"
import { TableView, updateColumnsOnResize } from "./tableview.ts"
import { cellAfter, cellAround, pointsAtCell } from "./util.ts"

/**
 * A column drag in progress: where it started, and the column's width
 * then.
 *
 * @since 0.5.0
 * @category models
 */
export interface Dragging {
  readonly startX: number
  readonly startWidth: number
}

/**
 * The state of `columnResizing`: the cell whose right edge has the
 * active handle (-1 for none), and the drag in progress.
 *
 * @since 0.5.0
 * @category models
 */
export class ResizeState {
  constructor(
    readonly activeHandle: number,
    readonly dragging: Option.Option<Dragging>
  ) {}

  apply(tr: Transaction<any>): ResizeState {
    const action = tr.getMeta<ResizeAction>(columnResizingPluginKey)
    if (Option.isSome(action) && action.value.setHandle !== undefined) {
      return new ResizeState(action.value.setHandle, Option.none())
    }
    if (Option.isSome(action) && action.value.setDragging !== undefined) {
      return new ResizeState(this.activeHandle, action.value.setDragging)
    }
    if (this.activeHandle > -1 && tr.docChanged) {
      let handle = tr.mapping.map(this.activeHandle, -1)
      if (!pointsAtCell(tr.doc.resolveUnsafe(handle))) handle = -1
      return new ResizeState(handle, this.dragging)
    }
    return this
  }
}

interface ResizeAction {
  readonly setHandle?: number
  readonly setDragging?: Option.Option<Dragging>
}

/**
 * The key of the `columnResizing` plugin.
 *
 * @since 0.5.0
 * @category plugins
 */
export const columnResizingPluginKey = new PluginKey<ResizeState>("tableColumnResizing")

/**
 * The constructor of a table node view for `columnResizing`.
 *
 * @since 0.5.0
 * @category models
 */
export type TableViewConstructor = new (
  node: Node<any>,
  cellMinWidth: number,
  view: EditorView<any, any, any>
) => NodeView

/**
 * Options for `columnResizing`.
 *
 * @since 0.5.0
 * @category models
 */
export interface ColumnResizingOptions {
  /** The width of the handle at a column's right edge, in pixels. Defaults to 5. */
  readonly handleWidth?: number
  /** The minimum width of a column. Defaults to 25. */
  readonly cellMinWidth?: number
  /** The minimum width of a column without an explicit width. Defaults to 100. */
  readonly defaultCellMinWidth?: number
  /** Whether the last column can be resized. Defaults to true. */
  readonly lastColumnResizable?: boolean
  /**
   * The node view for tables. Defaults to `TableView`; `None` renders
   * tables with their `toDOM`.
   */
  readonly View?: Option.Option<TableViewConstructor>
}

/**
 * A plugin that lets the user drag column edges to set the cells'
 * `colwidth`s.
 *
 * @since 0.5.0
 * @category plugins
 */
export const columnResizing = (options: ColumnResizingOptions = {}): Plugin<ResizeState> => {
  const { handleWidth = 5, cellMinWidth = 25, defaultCellMinWidth = 100, lastColumnResizable = true } = options
  const View: Option.Option<TableViewConstructor> = options.View ?? Option.some(TableView)
  const nodeViews: Record<string, (node: Node<any>, view: EditorView<any, any, any>) => NodeView> = {}
  return new Plugin<ResizeState>({
    key: columnResizingPluginKey,
    state: {
      init(_, state) {
        if (Option.isSome(View)) {
          const Ctor = View.value
          nodeViews[tableNodeTypes(state.schema).table.name] = (node, view) => new Ctor(node, defaultCellMinWidth, view)
        }
        return new ResizeState(-1, Option.none())
      },
      apply: (tr, prev) => prev.apply(tr)
    },
    props: {
      attributes: (state): { readonly [name: string]: string } =>
        Option.exists(columnResizingPluginKey.getState(state), (resizeState) => resizeState.activeHandle > -1)
          ? { class: "resize-cursor" }
          : {},
      handleDOMEvents: {
        mousemove: (view, event) => handleMouseMove(view, event, handleWidth, lastColumnResizable),
        mouseleave: (view) => handleMouseLeave(view),
        mousedown: (view, event) => handleMouseDown(view, event, cellMinWidth, defaultCellMinWidth)
      },
      decorations: (state) =>
        Option.match(
          Option.filter(columnResizingPluginKey.getState(state), (resizeState) => resizeState.activeHandle > -1),
          {
            onNone: () => DecorationSet.empty,
            onSome: (resizeState) => handleDecorations(state, resizeState.activeHandle)
          }
        ),
      nodeViews
    }
  })
}

const domCellAround = (target: EventTarget | null): Option.Option<Element> => {
  let node = target instanceof Element ? target : null
  while (node && node.nodeName !== "TD" && node.nodeName !== "TH") {
    node = node.classList.contains("ProseMirror") ? null : node.parentElement
  }
  return Option.fromNullishOr(node)
}

const lastColumn = (state: EditorState<any, any, any>, cell: number): number => {
  const $cell = state.doc.resolveUnsafe(cell)
  const map = TableMap.get($cell.node(-1))
  return map.colCount($cell.pos - $cell.start(-1)) + cellAfter($cell).attrs.colspan - 1
}

function handleMouseMove(
  view: EditorView<any, any, any>,
  event: MouseEvent,
  handleWidth: number,
  lastColumnResizable: boolean
): void {
  if (!view.editable) return
  const pluginState = columnResizingPluginKey.getState(view.state)
  if (Option.isNone(pluginState) || Option.isSome(pluginState.value.dragging)) return
  const cell = Option.match(domCellAround(event.target), {
    onNone: () => -1,
    onSome: (target) => {
      const { left, right } = target.getBoundingClientRect()
      if (event.clientX - left <= handleWidth) return edgeCell(view, event, "left", handleWidth)
      if (right - event.clientX <= handleWidth) return edgeCell(view, event, "right", handleWidth)
      return -1
    }
  })
  if (cell === pluginState.value.activeHandle) return
  if (!lastColumnResizable && cell !== -1) {
    const map = TableMap.get(view.state.doc.resolveUnsafe(cell).node(-1))
    if (lastColumn(view.state, cell) === map.width - 1) return
  }
  updateHandle(view, cell)
}

function handleMouseLeave(view: EditorView<any, any, any>): void {
  if (!view.editable) return
  const pluginState = columnResizingPluginKey.getState(view.state)
  if (Option.exists(pluginState, (resizeState) => resizeState.activeHandle > -1 && Option.isNone(resizeState.dragging)))
    updateHandle(view, -1)
}

function handleMouseDown(
  view: EditorView<any, any, any>,
  event: MouseEvent,
  cellMinWidth: number,
  defaultCellMinWidth: number
): boolean {
  if (!view.editable) return false
  const win = view.dom.ownerDocument.defaultView ?? window
  const pluginState = columnResizingPluginKey.getState(view.state)
  if (
    Option.isNone(pluginState) ||
    pluginState.value.activeHandle === -1 ||
    Option.isSome(pluginState.value.dragging)
  ) {
    return false
  }
  const activeHandle = pluginState.value.activeHandle
  const cell = cellAt(view.state.doc, activeHandle)
  const width = currentColWidth(view, activeHandle, cell.attrs)
  view.dispatchUnsafe(
    view.state.tr.setMeta(columnResizingPluginKey, {
      setDragging: Option.some({ startX: event.clientX, startWidth: width })
    } satisfies ResizeAction)
  )

  const finish = (upEvent: MouseEvent) => {
    win.removeEventListener("mouseup", finish)
    win.removeEventListener("mousemove", move)
    const state = columnResizingPluginKey.getState(view.state)
    if (Option.isSome(state) && Option.isSome(state.value.dragging)) {
      updateColumnWidth(view, state.value.activeHandle, draggedWidth(state.value.dragging.value, upEvent, cellMinWidth))
      view.dispatchUnsafe(
        view.state.tr.setMeta(columnResizingPluginKey, { setDragging: Option.none() } satisfies ResizeAction)
      )
    }
  }

  const move = (moveEvent: MouseEvent): void => {
    if (!moveEvent.buttons) {
      finish(moveEvent)
      return
    }
    const state = columnResizingPluginKey.getState(view.state)
    if (Option.isSome(state) && Option.isSome(state.value.dragging)) {
      const dragged = draggedWidth(state.value.dragging.value, moveEvent, cellMinWidth)
      displayColumnWidth(view, state.value.activeHandle, dragged, defaultCellMinWidth)
    }
  }

  displayColumnWidth(view, activeHandle, width, defaultCellMinWidth)
  win.addEventListener("mouseup", finish)
  win.addEventListener("mousemove", move)
  event.preventDefault()
  return true
}

function currentColWidth(view: EditorView<any, any, any>, cellPos: number, { colspan, colwidth }: Attrs): number {
  const width = colwidth?.[colwidth.length - 1]
  if (width) return width
  const dom = view.domAtPos(cellPos)
  const node = dom.node.childNodes[dom.offset]
  let domWidth = node instanceof HTMLElement ? node.offsetWidth : 0
  let parts = colspan
  if (colwidth) {
    for (let index = 0; index < colspan; index++) {
      if (colwidth[index]) {
        domWidth -= colwidth[index]
        parts--
      }
    }
  }
  return domWidth / parts
}

function edgeCell(
  view: EditorView<any, any, any>,
  event: MouseEvent,
  side: "left" | "right",
  handleWidth: number
): number {
  // posAtCoords returns inconsistent positions when the cursor moves
  // across a collapsed table border: look a little away from it.
  const offset = side === "right" ? -handleWidth : handleWidth
  const $cell = Option.flatMap(view.posAtCoords({ left: event.clientX + offset, top: event.clientY }), ({ pos }) =>
    cellAround(view.state.doc.resolveUnsafe(pos))
  )
  if (Option.isNone($cell)) return -1
  if (side === "right") return $cell.value.pos
  const map = TableMap.get($cell.value.node(-1))
  const start = $cell.value.start(-1)
  const index = map.map.indexOf($cell.value.pos - start)
  return index % map.width === 0 ? -1 : start + map.map[index - 1]
}

const draggedWidth = (dragging: Dragging, event: MouseEvent, resizeMinWidth: number): number =>
  Math.max(resizeMinWidth, dragging.startWidth + event.clientX - dragging.startX)

const updateHandle = (view: EditorView<any, any, any>, value: number): void =>
  view.dispatchUnsafe(view.state.tr.setMeta(columnResizingPluginKey, { setHandle: value } satisfies ResizeAction))

// The table around the cell at `cell`, its map and start, and the cell's last column.
function cellColumn(state: EditorState<any, any, any>, cell: number) {
  const $cell = state.doc.resolveUnsafe(cell)
  const table = $cell.node(-1)
  return { table, map: TableMap.get(table), start: $cell.start(-1), col: lastColumn(state, cell) }
}

function updateColumnWidth(view: EditorView<any, any, any>, cell: number, width: number): void {
  const { table, map, start, col } = cellColumn(view.state, cell)
  const tr = view.state.tr
  for (let row = 0; row < map.height; row++) {
    const mapIndex = row * map.width + col
    // Rowspanning cell that has already been handled
    if (row && map.map[mapIndex] === map.map[mapIndex - map.width]) continue
    const pos = map.map[mapIndex]
    const attrs = cellAttrs(cellAt(table, pos))
    const index = attrs.colspan === 1 ? 0 : col - map.colCount(pos)
    if (attrs.colwidth?.[index] === width) continue
    const colwidth = attrs.colwidth ? attrs.colwidth.slice() : Array.from({ length: attrs.colspan }, () => 0)
    colwidth[index] = width
    tr.setNodeMarkupUnsafe(start + pos, undefined, { ...attrs, colwidth })
  }
  if (tr.docChanged) view.dispatchUnsafe(tr)
}

function displayColumnWidth(
  view: EditorView<any, any, any>,
  cell: number,
  width: number,
  defaultCellMinWidth: number
): void {
  const $cell = view.state.doc.resolveUnsafe(cell)
  const table = $cell.node(-1)
  const col = lastColumn(view.state, cell)
  let dom: globalThis.Node | null = view.domAtPos($cell.start(-1)).node
  while (dom && dom.nodeName !== "TABLE") dom = dom.parentNode
  if (!(dom instanceof HTMLTableElement) || !(dom.firstChild instanceof HTMLTableColElement)) return
  updateColumnsOnResize(table, dom.firstChild, dom, defaultCellMinWidth, col, width)
}

/**
 * The decorations that draw the resize handle.
 *
 * @internal
 */
export function handleDecorations(state: EditorState<any, any, any>, cell: number): DecorationSet {
  const decorations: Array<Decoration> = []
  const { table, map, start, col } = cellColumn(state, cell)
  const dragging = Option.exists(columnResizingPluginKey.getState(state), (resizeState) =>
    Option.isSome(resizeState.dragging)
  )
  for (let row = 0; row < map.height; row++) {
    const index = col + row * map.width
    // For positions that have either a different cell or the end of
    // the table to their right, and either the top of the table or a
    // different cell above them, add a decoration.
    if (
      (col === map.width - 1 || map.map[index] !== map.map[index + 1]) &&
      (row === 0 || map.map[index] !== map.map[index - map.width])
    ) {
      const cellPos = map.map[index]
      const cellNode = cellAt(table, cellPos)
      const pos = start + cellPos + cellNode.nodeSize - 1
      if (dragging) {
        decorations.push(
          Decoration.node(start + cellPos, start + cellPos + cellNode.nodeSize, { class: "column-resize-dragging" })
        )
      }
      decorations.push(
        Decoration.widget(pos, (view) => {
          const dom = view.dom.ownerDocument.createElement("div")
          dom.className = "column-resize-handle"
          return dom
        })
      )
    }
  }
  return DecorationSet.create(state.doc, decorations)
}
