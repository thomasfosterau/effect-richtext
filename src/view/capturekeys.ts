// Ported from prosemirror-view (MIT, Marijn Haverbeke and others)
/**
 * A backdrop key mapping that suppresses keys with dangerous default
 * effects and handles block-level cursor motion.
 *
 * @internal
 */
import type { Node, ResolvedPos } from "../Model.ts"
import { AllSelection, type EditorState, NodeSelection, Selection, TextSelection } from "../State.ts"
import * as browser from "./browser.ts"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { domIndex, type DOMNode, hasBlockDesc, isElt, isText, selectionCollapsed } from "./dom.ts"
import { selectionToDOM } from "./selection.ts"
import type { EditorView } from "./view.ts"

type AnyView = EditorView<any, any, any>

function moveSelectionBlock(state: EditorState<any, any, any>, dir: number): Option.Option<Selection<any>> {
  const { $anchor, $head } = state.selection
  const $side = dir > 0 ? $anchor.max($head) : $anchor.min($head)
  if (!$side.parent.inlineContent) return Selection.findFrom($side, dir)
  if (!$side.depth) return Option.none()
  return Selection.findFrom(state.doc.resolveUnsafe(dir > 0 ? $side.afterUnsafe() : $side.beforeUnsafe()), dir)
}

// The node directly before (`dir < 0`) or after the cursor, unless it is inside a text node.
const nodeBeside = ($head: ResolvedPos<any>, dir: number): Option.Option<Node<any>> =>
  $head.textOffset ? Option.none() : dir < 0 ? $head.nodeBefore : $head.nodeAfter

function apply(view: AnyView, sel: Selection<any>) {
  view.dispatchInternal(view.state.tr.setSelectionUnsafe(sel).scrollIntoView())
  return true
}

function selectHorizontally(view: AnyView, dir: number, mods: string) {
  const sel = view.state.selection
  if (sel instanceof TextSelection) {
    if (mods.indexOf("s") > -1) {
      const { $head } = sel,
        found = nodeBeside($head, dir)
      if (Option.isNone(found) || found.value.isText || !found.value.isLeaf) return false
      const node = found.value
      const $newHead = view.state.doc.resolveUnsafe($head.pos + node.nodeSize * (dir < 0 ? -1 : 1))
      return apply(view, new TextSelection(sel.$anchor, $newHead))
    } else if (!sel.empty) {
      return false
    } else if (view.endOfTextblock(dir > 0 ? "forward" : "backward")) {
      const next = moveSelectionBlock(view.state, dir)
      if (Option.isSome(next) && next.value instanceof NodeSelection) return apply(view, next.value)
      return false
    } else if (!(browser.mac && mods.indexOf("m") > -1)) {
      const $head = sel.$head,
        found = nodeBeside($head, dir)
      if (Option.isNone(found) || found.value.isText) return false
      const node = found.value
      const nodePos = dir < 0 ? $head.pos - node.nodeSize : $head.pos
      const opaque = Option.exists(view.docView.descAt(nodePos), (desc) => Option.isNone(desc.contentDOM))
      if (!(node.isAtom || opaque)) return false
      if (NodeSelection.isSelectable(node)) {
        return apply(view, new NodeSelection(dir < 0 ? view.state.doc.resolveUnsafe($head.pos - node.nodeSize) : $head))
      } else {
        // Chrome and Safari will introduce extra pointless cursor
        // positions around inline uneditable nodes, and
        // Firefox will sometimes just plain refuse to move across
        // them, so in this situation we move the cursor
        // ourselves (prosemirror-view 1.42.6).
        return apply(view, new TextSelection(view.state.doc.resolveUnsafe(dir < 0 ? nodePos : nodePos + node.nodeSize)))
      }
    }
    return false
  } else if (sel instanceof NodeSelection && sel.node.isInline) {
    return apply(view, new TextSelection(dir > 0 ? sel.$to : sel.$from))
  } else {
    const next = moveSelectionBlock(view.state, dir)
    return Option.isSome(next) && apply(view, next.value)
  }
}

function nodeLen(node: DOMNode) {
  return node.nodeType == 3 ? (node.nodeValue ?? "").length : node.childNodes.length
}

function isIgnorable(dom: DOMNode, dir: number) {
  const desc = dom.pmViewDesc
  // Uneditable elements that a node or mark view rendered without a desc
  // are skipped too (prosemirror-view 1.42.4).
  return desc
    ? desc.size == 0 && (dir < 0 || dom.nextSibling || dom.nodeName != "BR")
    : isElt(dom) && dom.contentEditable == "false"
}

function skipIgnoredNodes(view: AnyView, dir: number): boolean {
  if (dir < 0) skipIgnoredNodesBefore(view)
  else skipIgnoredNodesAfter(view)
  return false
}

// Make sure the cursor isn't directly after one or more ignored
// nodes, which will confuse the browser's cursor motion logic.
function skipIgnoredNodesBefore(view: AnyView) {
  const sel = view.domSelectionRange()
  const focus = sel.focusNode
  if (!focus) return
  let move: Option.Option<DOMPoint> = Option.none()
  // Gecko will do odd things when the selection is directly in front
  // of a non-editable node, so in that case, move it into the next
  // node if possible.
  const force =
    browser.gecko &&
    focus.nodeType == 1 &&
    sel.focusOffset < nodeLen(focus) &&
    isIgnorable(focus.childNodes[sel.focusOffset], -1)
  // Walk backwards over ignorable nodes, noting the last place to move
  // the cursor to, and return where the walk stopped.
  const walk = (node: DOMNode, offset: number): DOMPoint => {
    if (offset <= 0) return walkOut(node, offset)
    if (node.nodeType != 1) return [node, offset]
    const before = node.childNodes[offset - 1]
    if (isIgnorable(before, -1)) {
      move = Option.some(point(node, offset - 1))
      return walk(node, offset - 1)
    }
    return before.nodeType == 3 ? walk(before, nodeLen(before)) : [node, offset]
  }
  // At the start of `node`: skip the ignorable nodes before it, or leave it.
  const walkOut = (node: DOMNode, offset: number): DOMPoint => {
    if (isBlockNode(node)) return [node, offset]
    const skip = (prev: Option.Option<ChildNode>): Option.Option<ChildNode> => {
      if (Option.isNone(prev) || !isIgnorable(prev.value, -1)) return prev
      move = Option.map(Option.fromNullOr(node.parentNode), (parent) => point(parent, domIndex(prev.value)))
      return skip(Option.fromNullOr(prev.value.previousSibling))
    }
    const prev = skip(Option.fromNullOr(node.previousSibling))
    return Option.isSome(prev) ? walk(prev.value, nodeLen(prev.value)) : climb(node, offset)
  }
  const climb = (node: DOMNode, offset: number): DOMPoint => {
    const up = node.parentNode
    if (!up) return [node, offset]
    return up == view.dom ? [up, offset] : walk(up, 0)
  }
  const [node, offset] = walk(focus, sel.focusOffset)
  if (force) setSelFocus(view, node, offset)
  else if (Option.isSome(move)) setSelFocus(view, ...move.value)
}

// Make sure the cursor isn't directly before one or more ignored
// nodes.
function skipIgnoredNodesAfter(view: AnyView) {
  const sel = view.domSelectionRange()
  const focus = sel.focusNode
  if (!focus) return
  let move: Option.Option<DOMPoint> = Option.none()
  // Walk forwards over ignorable nodes, noting the last place to move
  // the cursor to.
  const walk = (node: DOMNode, offset: number, len: number): void => {
    if (offset < len) {
      if (node.nodeType != 1) return
      if (!isIgnorable(node.childNodes[offset], 1)) return
      move = Option.some(point(node, offset + 1))
      walk(node, offset + 1, len)
      return
    }
    if (isBlockNode(node)) return
    const skip = (next: Option.Option<ChildNode>): Option.Option<ChildNode> => {
      if (Option.isNone(next) || !isIgnorable(next.value, 1)) return next
      move = Option.map(Option.fromNullOr(next.value.parentNode), (parent) => point(parent, domIndex(next.value) + 1))
      return skip(Option.fromNullOr(next.value.nextSibling))
    }
    const next = skip(Option.fromNullOr(node.nextSibling))
    if (Option.isSome(next)) {
      walk(next.value, 0, nodeLen(next.value))
      return
    }
    const up = node.parentNode
    if (up && up != view.dom) walk(up, 0, 0)
  }
  walk(focus, sel.focusOffset, nodeLen(focus))
  if (Option.isSome(move)) setSelFocus(view, ...move.value)
}

type DOMPoint = readonly [node: DOMNode, offset: number]

const point = (node: DOMNode, offset: number): DOMPoint => [node, offset]

function isBlockNode(dom: DOMNode) {
  const desc = dom.pmViewDesc
  return !!desc && desc.isNode() && desc.node.isBlock
}

function textNodeAfter(node: DOMNode, offset: number): Option.Option<Text> {
  // Climb out of the nodes that `offset` is at the end of, then descend.
  if (offset == node.childNodes.length && !hasBlockDesc(node)) {
    const parent = node.parentNode
    return parent ? textNodeAfter(parent, domIndex(node) + 1) : Option.none()
  }
  return firstTextAfter(node, offset)
}

function firstTextAfter(node: DOMNode, offset: number): Option.Option<Text> {
  if (offset >= node.childNodes.length) return Option.none()
  const next = node.childNodes[offset]
  if (isText(next)) return Option.some(next)
  return isElt(next) && next.contentEditable == "false" ? Option.none() : firstTextAfter(next, 0)
}

function textNodeBefore(node: DOMNode, offset: number): Option.Option<Text> {
  // Climb out of the nodes that `offset` is at the start of, then descend.
  if (!offset && !hasBlockDesc(node)) {
    const parent = node.parentNode
    return parent ? textNodeBefore(parent, domIndex(node)) : Option.none()
  }
  return lastTextBefore(node, offset)
}

function lastTextBefore(node: DOMNode, offset: number): Option.Option<Text> {
  if (!offset) return Option.none()
  const next = node.childNodes[offset - 1]
  if (isText(next)) return Option.some(next)
  return isElt(next) && next.contentEditable == "false" ? Option.none() : lastTextBefore(next, next.childNodes.length)
}

function setSelFocus(view: AnyView, node: DOMNode, offset: number) {
  if (node.nodeType != 3) {
    const after = textNodeAfter(node, offset)
    if (Option.isSome(after)) {
      node = after.value
      offset = 0
    } else {
      const before = textNodeBefore(node, offset)
      if (Option.isSome(before)) {
        node = before.value
        offset = before.value.data.length
      }
    }
  }

  const found = view.domSelection(),
    range = view.domSelectionRange()
  if (Option.isNone(found)) return
  const sel = found.value
  if (selectionCollapsed(range)) {
    sel.collapse(node, offset)
  } else if (sel.extend) {
    sel.collapse(range.anchorNode, range.anchorOffset)
    sel.extend(node, offset)
  }
  view.domObserver.setCurSelection()
  const { state } = view
  // If no state update ends up happening, reset the selection.
  setTimeout(() => {
    if (view.state == state) selectionToDOM(view)
  }, 50)
}

function findDirection(view: AnyView, pos: number): "rtl" | "ltr" {
  const $pos = view.state.doc.resolveUnsafe(pos)
  if (!(browser.chrome || browser.windows) && $pos.parent.inlineContent) {
    const coords = view.coordsAtPos(pos)
    if (pos > $pos.start()) {
      const before = view.coordsAtPos(pos - 1)
      const mid = (before.top + before.bottom) / 2
      if (mid > coords.top && mid < coords.bottom && Math.abs(before.left - coords.left) > 1) {
        return before.left < coords.left ? "ltr" : "rtl"
      }
    }
    if (pos < $pos.end()) {
      const after = view.coordsAtPos(pos + 1)
      const mid = (after.top + after.bottom) / 2
      if (mid > coords.top && mid < coords.bottom && Math.abs(after.left - coords.left) > 1) {
        return after.left > coords.left ? "ltr" : "rtl"
      }
    }
  }
  // Use the direction of the enclosing block, which may differ from the
  // editor's (prosemirror-view 1.42.6).
  // (Arr.range(1, 0) is [1], so a top-level position has no block to ask.)
  const depths = $pos.depth > 0 ? Array.range(1, $pos.depth).reverse() : []
  const blockDOM = Array.findFirst(depths, (depth) => $pos.node(depth).isBlock).pipe(
    Option.flatMap((delta) => view.nodeDOM($pos.beforeUnsafe(delta))),
    Option.filter(isElt)
  )
  const computed = getComputedStyle(Option.getOrElse(blockDOM, () => view.dom)).direction
  return computed == "rtl" ? "rtl" : "ltr"
}

// Check whether vertical selection motion would involve node
// selections. If so, apply it (if not, the result is left to the
// browser)
function selectVertically(view: AnyView, dir: number, mods: string) {
  const sel = view.state.selection
  if ((sel instanceof TextSelection && !sel.empty) || mods.indexOf("s") > -1) return false
  if (browser.mac && mods.indexOf("m") > -1) return false
  const { $from, $to } = sel

  if (!$from.parent.inlineContent || view.endOfTextblock(dir < 0 ? "up" : "down")) {
    const next = moveSelectionBlock(view.state, dir)
    if (Option.isSome(next) && next.value instanceof NodeSelection) {
      return apply(view, next.value)
    }
  }
  if (!$from.parent.inlineContent) {
    const side = dir < 0 ? $from : $to
    const beyond = sel instanceof AllSelection ? Option.some(Selection.near(side, dir)) : Selection.findFrom(side, dir)
    return Option.isSome(beyond) ? apply(view, beyond.value) : false
  }
  return false
}

function stopNativeHorizontalDelete(view: AnyView, dir: number) {
  if (!(view.state.selection instanceof TextSelection)) return true
  const { $anchor, $head, empty } = view.state.selection
  if (!$head.sameParent($anchor)) return true
  if (!empty) return false
  if (view.endOfTextblock(dir > 0 ? "forward" : "backward")) return true
  const found = Option.filter(nodeBeside($head, dir), (node) => !node.isText)
  if (Option.isSome(found)) {
    const nextNode = found.value
    const tr = view.state.tr
    if (dir < 0) tr.deleteUnsafe($head.pos - nextNode.nodeSize, $head.pos)
    else tr.deleteUnsafe($head.pos, $head.pos + nextNode.nodeSize)
    view.dispatchInternal(tr)
    return true
  }
  return false
}

function switchEditable(view: AnyView, node: HTMLElement, state: string) {
  view.domObserver.stop()
  node.contentEditable = state
  view.domObserver.start()
}

// https://bugs.chromium.org/p/chromium/issues/detail?id=903821
// In which Safari (and at some point in the past, Chrome) does really
// wrong things when the down arrow is pressed when the cursor is
// directly at the start of a textblock and has an uneditable node
// after it
function safariDownArrowBug(view: AnyView) {
  if (!browser.safari || view.state.selection.$head.parentOffset > 0) return false
  const { focusNode, focusOffset } = view.domSelectionRange()
  if (
    focusNode &&
    focusNode.nodeType == 1 &&
    focusOffset == 0 &&
    focusNode.firstChild &&
    isElt(focusNode.firstChild) &&
    focusNode.firstChild.contentEditable == "false"
  ) {
    const child = focusNode.firstChild
    switchEditable(view, child, "true")
    setTimeout(() => switchEditable(view, child, "false"), 20)
  }
  return false
}

// A backdrop key mapping used to make sure we always suppress keys
// that have a dangerous default effect, even if the commands they are
// bound to return false, and to make sure that cursor-motion keys
// find a cursor (as opposed to a node selection) when pressed. For
// cursor-motion keys, the code in the handlers also takes care of
// block selections.

function getMods(event: KeyboardEvent) {
  let result = ""
  if (event.ctrlKey) result += "c"
  if (event.metaKey) result += "m"
  if (event.altKey) result += "a"
  if (event.shiftKey) result += "s"
  return result
}

/** @internal */
export function captureKeyDown(view: AnyView, event: KeyboardEvent): boolean {
  const code = event.keyCode,
    mods = getMods(event)
  if (code == 8 || (browser.mac && code == 72 && mods == "c")) {
    // Backspace, Ctrl-h on Mac
    return stopNativeHorizontalDelete(view, -1) || skipIgnoredNodes(view, -1)
  } else if ((code == 46 && !event.shiftKey) || (browser.mac && code == 68 && mods == "c")) {
    // Delete, Ctrl-d on Mac
    return stopNativeHorizontalDelete(view, 1) || skipIgnoredNodes(view, 1)
  } else if (code == 13 || code == 27) {
    // Enter, Esc
    return true
  } else if (code == 37 || (browser.mac && code == 66 && mods == "c")) {
    // Left arrow, Ctrl-b on Mac
    const dir = code == 37 ? (findDirection(view, view.state.selection.from) == "ltr" ? -1 : 1) : -1
    return selectHorizontally(view, dir, mods) || skipIgnoredNodes(view, dir)
  } else if (code == 39 || (browser.mac && code == 70 && mods == "c")) {
    // Right arrow, Ctrl-f on Mac
    const dir = code == 39 ? (findDirection(view, view.state.selection.from) == "ltr" ? 1 : -1) : 1
    return selectHorizontally(view, dir, mods) || skipIgnoredNodes(view, dir)
  } else if (code == 38 || (browser.mac && code == 80 && mods == "c")) {
    // Up arrow, Ctrl-p on Mac
    return selectVertically(view, -1, mods) || skipIgnoredNodes(view, -1)
  } else if (code == 40 || (browser.mac && code == 78 && mods == "c")) {
    // Down arrow, Ctrl-n on Mac
    return safariDownArrowBug(view) || selectVertically(view, 1, mods) || skipIgnoredNodes(view, 1)
  } else if (mods == (browser.mac ? "m" : "c") && (code == 66 || code == 73 || code == 89 || code == 90)) {
    // Mod-[biyz]
    return true
  }
  return false
}
