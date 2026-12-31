// Ported from prosemirror-view (MIT, Marijn Haverbeke and others)
/**
 * Reading DOM changes back into the document.
 *
 * @internal
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import {
  DOMParser,
  type DOMPosition,
  Fragment,
  type Mark,
  type Node,
  type ResolvedPos,
  type TagParseRule
} from "../Model.ts"
import { type Selection, TextSelection, type Transaction } from "../State.ts"
import * as browser from "./browser.ts"
import { type DOMNode, isElt, selectionCollapsed } from "./dom.ts"
import { dispatchKey } from "./input.ts"
import { selectionBetween, selectionFromDOM, selectionToDOM } from "./selection.ts"
import type { EditorView } from "./view.ts"

type AnyView = EditorView<any, any, any>

// A changed range: from `start` to `endA` in the old document and `endB` in the new one.
interface Change {
  start: number
  endA: number
  endB: number
}

// A single mark added to or removed from every node in a range.
interface MarkChange {
  readonly mark: Mark<any, any>
  readonly type: "add" | "remove"
}

// Note that all referencing and parsing is done with the
// start-of-operation selection and document, since that's the one
// that the DOM represents. If any changes came in in the meantime,
// the modification is mapped over those before it is applied, in
// readDOMChange.

function parseBetween(view: AnyView, from_: number, to_: number, addedNodes: ReadonlyArray<DOMNode>) {
  const range = view.docView.parseRange(from_, to_)
  const { from, fromOffset, node: parent, to } = range
  let toOffset = range.toOffset

  const domSel = view.domSelectionRange()
  const find: Array<DOMPosition> = []
  const anchor = domSel.anchorNode
  if (anchor && view.dom.contains(anchor.nodeType == 1 ? anchor : anchor.parentNode)) {
    find.push({ node: anchor, offset: domSel.anchorOffset })
    const focus = domSel.focusNode
    if (!selectionCollapsed(domSel) && focus) {
      find.push({ node: focus, offset: domSel.focusOffset })
    }
  }
  // Work around issue in Chrome where backspacing sometimes replaces
  // the deleted content with a random BR node
  if (browser.chrome && view.input.lastKeyCode === 8) {
    // Scan back over empty nodes; stop at the first one with content.
    const stop = globalThis.Array.from({ length: toOffset - fromOffset }, (_, index) => toOffset - index).find(
      (off) => {
        const desc = parent.childNodes[off - 1].pmViewDesc
        return !desc || desc.size
      }
    )
    if (stop !== undefined) {
      const node = parent.childNodes[stop - 1]
      if (node.nodeName == "BR" && !node.pmViewDesc) toOffset = stop
    }
  }
  const startDoc = view.state.doc
  const parser = Option.getOrElse(view.someProp("domParser"), () => DOMParser.fromSchema(view.state.schema))
  const $from = startDoc.resolveUnsafe(from)

  let sel: Option.Option<{ readonly anchor: number; readonly head: number }> = Option.none()
  const doc = parser.parseUnsafe(parent, {
    topNode: $from.parent,
    topMatch: $from.parent.contentMatchAtUnsafe($from.index()),
    topOpen: true,
    from: fromOffset,
    to: toOffset,
    preserveWhitespace: $from.parent.type.whitespace == "pre" ? "full" : true,
    ...(find.length && { findPositions: find }),
    ruleFromNode: ruleFromNode(addedNodes),
    context: $from
  })
  const anchorPos = find.length ? find[0].pos : undefined
  if (anchorPos !== undefined) {
    const head = (find.length > 1 ? find[1].pos : undefined) ?? anchorPos
    sel = Option.some({ anchor: anchorPos + from, head: head + from })
  }
  return { doc, sel, from, to }
}

// Node descs get the nodes added by the change, so they can find a
// content DOM the browser replaced (prosemirror-view 1.42.2).
const ruleFromNode =
  (added: ReadonlyArray<DOMNode>) =>
  (dom: DOMNode): Option.Option<Omit<TagParseRule, "tag">> => {
    const desc = dom.pmViewDesc
    if (desc) {
      return desc.parseRule(added)
    } else if (dom.nodeName == "BR" && dom.parentNode) {
      // Safari replaces the list item or table cell with a BR
      // directly in the list node (?!) if you delete the last
      // character in a list item or table cell
      if (browser.safari && /^(ul|ol)$/i.test(dom.parentNode.nodeName)) {
        const skip = document.createElement("div")
        skip.appendChild(document.createElement("li"))
        return Option.some({ skip })
      } else if (dom.parentNode.lastChild == dom || (browser.safari && /^(tr|table)$/i.test(dom.parentNode.nodeName))) {
        return Option.some({ ignore: true })
      }
    } else if (dom.nodeName == "IMG" && isElt(dom) && dom.getAttribute("mark-placeholder")) {
      return Option.some({ ignore: true })
    }
    return Option.none()
  }

const isInline =
  /^(a|abbr|acronym|b|bd[io]|big|br|button|cite|code|data(list)?|del|dfn|em|i|img|ins|kbd|label|map|mark|meter|output|q|ruby|s|samp|small|span|strong|su[bp]|time|u|tt|var)$/i

/** @internal */
export function readDOMChange(
  view: AnyView,
  from: number,
  to: number,
  typeOver: boolean,
  addedNodes: ReadonlyArray<DOMNode>
): void {
  const now = view.state.config.clock()
  const compositionID = view.input.compositionPendingChanges || (view.composing ? view.input.compositionID : 0)
  view.input.compositionPendingChanges = 0

  if (from < 0) {
    const origin =
      view.input.lastSelectionTime > now - 50 ? Option.getOrUndefined(view.input.lastSelectionOrigin) : undefined
    const found = selectionFromDOM(view, origin)
    if (Option.isSome(found) && !view.state.selection.eq(found.value)) {
      const newSel = found.value
      if (
        browser.chrome &&
        browser.android &&
        view.input.lastKeyCode === 13 &&
        now - 100 < view.input.lastKeyCodeTime &&
        dispatchKey(view, "Enter")
      ) {
        return
      }
      const tr = view.state.tr.setSelectionUnsafe(newSel)
      if (origin == "pointer") tr.setMeta("pointer", true)
      else if (origin == "key") tr.scrollIntoView()
      if (compositionID) tr.setMeta("composition", compositionID)
      view.dispatchInternal(tr)
    }
    return
  }

  const $before = view.state.doc.resolveUnsafe(from)
  const shared = $before.sharedDepth(to)
  from = $before.beforeUnsafe(shared + 1)
  to = view.state.doc.resolveUnsafe(to).afterUnsafe(shared + 1)

  const sel = view.state.selection
  const parse = parseBetween(view, from, to, addedNodes)

  const doc = view.state.doc,
    compare = doc.sliceUnsafe(parse.from, parse.to)
  let preferredPos, preferredSide: "start" | "end"
  // Prefer anchoring to end when Backspace is pressed
  if (view.input.lastKeyCode === 8 && now - 100 < view.input.lastKeyCodeTime) {
    preferredPos = view.state.selection.to
    preferredSide = "end"
  } else {
    preferredPos = view.state.selection.from
    preferredSide = "start"
  }
  view.input.lastKeyCode = -1

  const diff = findDiff(compare.content, parse.doc.content, parse.from, preferredPos, preferredSide)
  if (Option.isSome(diff)) view.input.domChangeCount++
  if (
    ((browser.ios && view.input.lastIOSEnter > now - 225) || browser.android) &&
    addedNodes.some((addedNode) => addedNode.nodeType == 1 && !isInline.test(addedNode.nodeName)) &&
    !Option.exists(diff, (data) => data.endA < data.endB) &&
    dispatchKey(view, "Enter")
  ) {
    view.input.lastIOSEnter = 0
    return
  }
  let change: Change
  if (Option.isSome(diff)) {
    change = diff.value
  } else if (
    typeOver &&
    sel instanceof TextSelection &&
    !sel.empty &&
    sel.$head.sameParent(sel.$anchor) &&
    !view.composing &&
    !Option.exists(parse.sel, (state) => state.anchor != state.head)
  ) {
    change = { start: sel.from, endA: sel.to, endB: sel.to }
  } else {
    const resolved = Option.flatMap(parse.sel, (state) => resolveSelection(view, view.state.doc, state))
    if (Option.isSome(resolved) && !resolved.value.eq(view.state.selection)) {
      const tr = view.state.tr.setSelectionUnsafe(resolved.value)
      if (compositionID) tr.setMeta("composition", compositionID)
      view.dispatchInternal(tr)
    }
    return
  }

  // Handle the case where overwriting a selection by typing matches
  // the start or end of the selected content, creating a change
  // that's smaller than what was actually overwritten.
  if (
    view.state.selection.from < view.state.selection.to &&
    change.start == change.endB &&
    view.state.selection instanceof TextSelection
  ) {
    if (
      change.start > view.state.selection.from &&
      change.start <= view.state.selection.from + 2 &&
      view.state.selection.from >= parse.from
    ) {
      change.start = view.state.selection.from
    } else if (
      change.endA < view.state.selection.to &&
      change.endA >= view.state.selection.to - 2 &&
      view.state.selection.to <= parse.to
    ) {
      change.endB += view.state.selection.to - change.endA
      change.endA = view.state.selection.to
    }
  }

  // IE11 will insert a non-breaking space _ahead_ of the space after
  // the cursor space when adding a space before another space. When
  // that happened, adjust the change to cover the space instead.
  if (
    browser.ie &&
    browser.ie_version <= 11 &&
    change.endB == change.start + 1 &&
    change.endA == change.start &&
    change.start > parse.from &&
    parse.doc.textBetween(change.start - parse.from - 1, change.start - parse.from + 1) == "  "
  ) {
    change.start--
    change.endA--
    change.endB--
  }

  const $from = parse.doc.resolveNoCache(change.start - parse.from)
  let $to = parse.doc.resolveNoCache(change.endB - parse.from)
  const $fromA = doc.resolveUnsafe(change.start)
  const inlineChange = $from.sameParent($to) && $from.parent.inlineContent && $fromA.end() >= change.endA
  // If this looks like the effect of pressing Enter (or was recorded
  // as being an iOS enter press), just dispatch an Enter key instead.
  if (
    ((browser.ios &&
      view.input.lastIOSEnter > now - 225 &&
      (!inlineChange || addedNodes.some((addedNode) => addedNode.nodeName == "DIV" || addedNode.nodeName == "P"))) ||
      (!inlineChange && looksLikeEnter(parse.doc, $from.pos, $to.pos))) &&
    dispatchKey(view, "Enter")
  ) {
    view.input.lastIOSEnter = 0
    return
  }
  // Same for backspace
  if (
    view.state.selection.anchor > change.start &&
    (inlineChange
      ? change.endA > change.start && change.endB == change.start
      : looksLikeBlockJoin(doc, change.start, change.endA, $from, $to)) &&
    dispatchKey(view, "Backspace")
  ) {
    if (browser.android && browser.chrome) view.domObserver.suppressSelectionUpdates()
    return
  }

  // Chrome will occasionally, during composition, delete the
  // entire composition and then immediately insert it again. This is
  // used to detect that situation.
  if (browser.chrome && change.endB == change.start) {
    view.input.lastChromeDelete = now
  }

  // This tries to detect Android virtual keyboard
  // enter-and-pick-suggestion action. That sometimes first fires a DOM mutation, before moving the selection to
  // the newly created block. And then, because ProseMirror cleans up
  // the DOM selection, it gives up moving the selection entirely,
  // leaving the cursor in the wrong place. When that happens, we drop
  // the new paragraph from the initial change, and fire a simulated
  // enter key afterwards.
  if (
    browser.android &&
    !inlineChange &&
    $from.start() != $to.start() &&
    $to.parentOffset == 0 &&
    $from.depth == $to.depth &&
    Option.exists(parse.sel, (state) => state.anchor == state.head && state.head == change.endA)
  ) {
    change.endB -= 2
    $to = parse.doc.resolveNoCache(change.endB - parse.from)
    setTimeout(() => dispatchKey(view, "Enter"), 20)
  }

  const chFrom = change.start,
    chTo = change.endA

  const mkTr = (base?: Transaction<any>) => {
    const tr =
      base ||
      view.state.tr.replaceUnsafe(
        chFrom,
        chTo,
        parse.doc.sliceUnsafe(change.start - parse.from, change.endB - parse.from)
      )
    const found = Option.flatMap(parse.sel, (state) => resolveSelection(view, tr.doc, state))
    if (Option.isSome(found)) {
      const resolved = found.value
      // Chrome will sometimes, during composition, report the
      // selection in the wrong place. If it looks like that is
      // happening, don't update the selection.
      // Edge just doesn't move the cursor forward when you start typing
      // in an empty block or between br nodes.
      if (!(
        (browser.chrome &&
          view.composing &&
          resolved.empty &&
          (change.start != change.endB || view.input.lastChromeDelete < now - 100) &&
          (resolved.head == chFrom || resolved.head == tr.mapping.map(chTo) - 1)) ||
        (browser.ie && resolved.empty && resolved.head == chFrom)
      )) {
        tr.setSelectionUnsafe(resolved)
      }
    }
    if (compositionID) tr.setMeta("composition", compositionID)
    return tr.scrollIntoView()
  }

  if (inlineChange) {
    const markChange =
      $from.pos != $to.pos && change.endA == change.endB
        ? isMarkChange(
            $from.parent.content.cut($from.parentOffset, $to.parentOffset),
            $fromA.parent.content.cut($fromA.parentOffset, change.endA - $fromA.start())
          )
        : Option.none()
    if ($from.pos == $to.pos) {
      // Deletion
      // IE11 sometimes weirdly moves the DOM selection around after
      // backspacing out the first element in a textblock
      if (browser.ie && browser.ie_version <= 11 && $from.parentOffset == 0) {
        view.domObserver.suppressSelectionUpdates()
        setTimeout(() => selectionToDOM(view), 20)
      }
      const tr = mkTr(view.state.tr.deleteUnsafe(chFrom, chTo))
      const marks = doc.resolveUnsafe(change.start).marksAcross(doc.resolveUnsafe(change.endA))
      if (Option.isSome(marks)) tr.ensureMarks(marks.value)
      view.dispatchInternal(tr)
    } else if (Option.isSome(markChange)) {
      // Adding or removing a mark
      const { mark, type } = markChange.value
      const tr = mkTr(view.state.tr)
      if (type == "add") tr.addMark(chFrom, chTo, mark)
      else tr.removeMark(chFrom, chTo, mark)
      view.dispatchInternal(tr)
    } else if (
      $from.parent.content.content[$from.index()].isText &&
      $from.index() == $to.index() - ($to.textOffset ? 0 : 1)
    ) {
      // Both positions in the same text node -- simply insert text
      const text = $from.parent.textBetween($from.parentOffset, $to.parentOffset)
      const deflt = () => mkTr(view.state.tr.insertTextUnsafe(text, chFrom, chTo))
      if (!view.someHandler("handleTextInput", (transform) => transform(view, chFrom, chTo, text, deflt))) {
        view.dispatchInternal(deflt())
      }
    } else {
      view.dispatchInternal(mkTr())
    }
  } else {
    view.dispatchInternal(mkTr())
  }
}

function resolveSelection(
  view: AnyView,
  doc: Node<any, any>,
  parsedSel: { anchor: number; head: number }
): Option.Option<Selection<any>> {
  if (Math.max(parsedSel.anchor, parsedSel.head) > doc.content.size) return Option.none()
  return Option.some(selectionBetween(view, doc.resolveUnsafe(parsedSel.anchor), doc.resolveUnsafe(parsedSel.head)))
}

// Given two same-length, non-empty fragments of inline content,
// determine whether the first could be created from the second by
// removing or adding a single mark type.
function isMarkChange(cur: Fragment<any, any>, prev: Fragment<any, any>): Option.Option<MarkChange> {
  const curMarks = cur.content[0].marks,
    prevMarks = prev.content[0].marks
  const added = prevMarks.reduce((set, prevMark) => prevMark.removeFromSet(set), curMarks),
    removed = curMarks.reduce((set, curMark) => curMark.removeFromSet(set), prevMarks)
  let change: MarkChange, update: (node: Node<any, any>) => Node<any, any>
  if (added.length == 1 && Array.isReadonlyArrayEmpty(removed)) {
    const addedMark = added[0]
    change = { mark: addedMark, type: "add" }
    update = (node) => node.mark(addedMark.addToSet(node.marks))
  } else if (Array.isReadonlyArrayEmpty(added) && removed.length == 1) {
    const removedMark = removed[0]
    change = { mark: removedMark, type: "remove" }
    update = (node) => node.mark(removedMark.removeFromSet(node.marks))
  } else {
    return Option.none()
  }
  return Fragment.from(prev.content.map(update)).eq(cur) ? Option.some(change) : Option.none()
}

function looksLikeBlockJoin(
  old: Node<any, any>,
  start: number,
  end: number,
  $newStart: ResolvedPos<any>,
  $newEnd: ResolvedPos<any>
) {
  if (
    // The content must have shrunk
    end - start <= $newEnd.pos - $newStart.pos ||
    // newEnd must point directly at or after the end of the block that newStart points into
    skipClosingAndOpening($newStart, true, false) < $newEnd.pos
  ) {
    return false
  }

  const $start = old.resolveUnsafe(start)

  // Handle the case where, rather than joining blocks, the change just removed an entire block
  if (!$newStart.parent.inlineContent) {
    return Option.exists($start.nodeAfter, (after) => end == start + after.nodeSize)
  }

  // Start must be at the end of a block
  if ($start.parentOffset < $start.parent.content.size || !$start.parent.isTextblock) {
    return false
  }
  const $next = old.resolveUnsafe(skipClosingAndOpening($start, true, true))
  // The next textblock must start before end and end near it
  if (!$next.parent.isTextblock || $next.pos > end || skipClosingAndOpening($next, true, false) < end) {
    return false
  }

  // The fragments after the join point must match
  return $newStart.parent.content.cut($newStart.parentOffset).eq($next.parent.content)
}

// A change that adds exactly one textblock and no other content (only
// whitespace text) looks like the effect of pressing Enter
// (prosemirror-view 1.42.5).
function looksLikeEnter(content: Node<any, any>, from: number, to: number): boolean {
  let newTextlines = 0,
    newLeaves = 0
  content.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && pos >= from && pos < to) newTextlines++
    else if (
      node.isText
        ? /\S/.test(node.textContent.slice(Math.max(0, from - pos), Math.min(node.nodeSize, to - pos)))
        : node.isLeaf
    )
      newLeaves++
  })
  return newLeaves == 0 && newTextlines == 1
}

function skipClosingAndOpening($pos: ResolvedPos<any>, fromEnd: boolean, mayOpen: boolean) {
  const depth = closedDepth($pos, $pos.depth, fromEnd)
  const end = (fromEnd ? $pos.end() : $pos.pos) + $pos.depth - depth
  return mayOpen ? end + openDepth($pos.node(depth).content.content[$pos.indexAfter(depth)]) : end
}

// The depth reached by leaving every node that `$pos` is at the end of.
function closedDepth($pos: ResolvedPos<any>, depth: number, fromEnd: boolean): number {
  return depth > 0 && (fromEnd || $pos.indexAfter(depth) == $pos.node(depth).childCount)
    ? closedDepth($pos, depth - 1, false)
    : depth
}

// The number of nodes opened by entering `node` and its first descendants.
function openDepth(node: Node<any, any>): number {
  return node && !node.isLeaf ? 1 + openDepth(node.content.content[0]) : 0
}

function findDiff(
  firstFragment: Fragment<any, any>,
  secondFragment: Fragment<any, any>,
  pos: number,
  preferredPos: number,
  preferredSide: "start" | "end"
): Option.Option<Change> {
  const diffStart = firstFragment.findDiffStart(secondFragment, pos)
  const lenA = pos + firstFragment.size,
    lenB = pos + secondFragment.size
  if (Option.isNone(diffStart)) return Option.none()
  // findDiffEnd is None exactly when findDiffStart is (identical fragments)
  const diffEnd = firstFragment.findDiffEnd(secondFragment, lenA, lenB)
  if (Option.isNone(diffEnd)) return Option.none()
  let start = diffStart.value
  let { a: endA, b: endB } = diffEnd.value
  if (preferredSide == "end") {
    const adjust = Math.max(0, start - Math.min(endA, endB))
    preferredPos -= endA + adjust - start
  }
  // Fragment.findDiffStart/End keep surrogate pairs intact, so no
  // adjustment is needed here (prosemirror-model 1.25.8, -view 1.42.x).
  if (endA < start && lenA < lenB) {
    const move = preferredPos <= start && preferredPos >= endA ? start - preferredPos : 0
    start -= move
    endB = start + (endB - endA)
    endA = start
  } else if (endB < start) {
    const move = preferredPos <= start && preferredPos >= endB ? start - preferredPos : 0
    start -= move
    endA = start + (endA - endB)
    endB = start
  }
  return Option.some({ start, endA, endB })
}
