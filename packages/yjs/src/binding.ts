import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { Fragment, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import {
  type EditorState,
  NodeSelection,
  PluginKey,
  type Selection,
  TextSelection,
  type Transaction
} from "@thomasfosterau/effect-richtext/State"
import type { EditorView } from "@thomasfosterau/effect-richtext/View"
import * as Y from "yjs"
import { contentStep } from "./change.ts"
import { type Mapping, type Reader, readContent } from "./codec.ts"
import { YjsError } from "./errors.ts"
import { toAbsolute, toRelative } from "./positions.ts"
import { updateContent } from "./update.ts"

/** A text or node selection as positions that survive others' changes. */
export interface RelativeSelection {
  readonly isNode: boolean
  readonly anchor: Y.RelativePosition
  readonly head: Y.RelativePosition
}

export interface SyncState {
  readonly binding: Binding
  /** Whether the last transaction came from the shared document. */
  readonly remote: boolean
  /** Whether the last change to the document may be undone. */
  readonly addToHistory: boolean
}

export const syncKey = new PluginKey<SyncState>("yjsSync")

/** The key, in a Yjs transaction's `meta`, of whether it may be undone. */
export const addToHistoryMeta = "addToHistory"

const syncStateOf = (state: EditorState<any, any, any>): SyncState =>
  Option.getOrThrowWith(syncKey.getState(state), () => new YjsError({ message: "The state has no sync plugin" }))

export const bindingOf = (state: EditorState<any, any, any>): Binding => syncStateOf(state).binding

type AnyView = EditorView<any, any, any>

/**
 * Keeps one editor view and one shared fragment the same. It is the origin
 * of the Yjs transactions it makes, which tells them from everyone else's.
 */
export class Binding {
  readonly doc: Y.Doc
  /** The nodes the shared elements were last read as, or written from. */
  mapping: Mapping = new WeakMap()
  /** The selection just before the current Yjs transaction. */
  selectionBefore = Option.none<RelativeSelection>()
  /** Set by `undo`: the selection to go back to when a transaction is an undo or redo. */
  selectionToRestore: (transaction: Y.Transaction) => Option.Option<RelativeSelection> = () => Option.none()

  private view = Option.none<AnyView>()
  // The editor's document when it last matched the shared one.
  private synced = Option.none<Node<any>>()
  private writing = false

  constructor(readonly fragment: Y.XmlFragment) {
    if (!fragment.doc) throw new YjsError({ message: "The fragment must belong to a Y.Doc" })
    this.doc = fragment.doc
  }

  attach(view: AnyView): void {
    this.detach()
    this.view = Option.some(view)
    this.mapping = new WeakMap()
    this.doc.on("beforeAllTransactions", this.onBefore)
    this.fragment.observeDeep(this.onChange)
    this.render(view, Option.none(), Option.none())
  }

  detach(): void {
    if (Option.isNone(this.view)) return
    this.view = Option.none()
    this.doc.off("beforeAllTransactions", this.onBefore)
    this.fragment.unobserveDeep(this.onChange)
  }

  /** Follow an update of the view, writing the changes that were made in it. */
  update(view: AnyView, prev: EditorState<any, any, any>): void {
    const { addToHistory, remote } = syncStateOf(view.state)
    // What other plugins append to a remote change stays local until the next
    // local change: every client would append it, and all of them would write it.
    if (remote) this.synced = Option.some(view.state.doc)
    else if (!Option.contains(this.synced, view.state.doc)) this.write(view.state.doc, prev.selection, addToHistory)
  }

  relativeSelection(selection: Selection<any>): Option.Option<RelativeSelection> {
    const isNode = selection instanceof NodeSelection
    if (!isNode && !(selection instanceof TextSelection)) return Option.none()
    return Option.some({
      isNode,
      anchor: toRelative(this.fragment, selection.anchor, this.mapping),
      head: toRelative(this.fragment, selection.head, this.mapping)
    })
  }

  private readonly onBefore = (): void => {
    if (this.writing || Option.isNone(this.view)) return
    this.selectionBefore = this.relativeSelection(this.view.value.state.selection)
  }

  private readonly onChange = (_: ReadonlyArray<Y.YEvent<any>>, transaction: Y.Transaction): void => {
    if (transaction.origin === this || Option.isNone(this.view)) return
    // Holds every changed type and those around it.
    transaction.changedParentTypes.forEach((_events, type) => this.mapping.delete(type))
    this.render(this.view.value, this.selectionBefore, this.selectionToRestore(transaction))
  }

  private transact(addToHistory: boolean, transform: () => void): void {
    this.doc.transact((transaction) => {
      transaction.meta.set(addToHistoryMeta, addToHistory)
      transform()
    }, this)
  }

  private write(doc: Node<any>, selection: Selection<any>, addToHistory: boolean): void {
    this.selectionBefore = this.relativeSelection(selection)
    this.writing = true
    this.transact(addToHistory, () => updateContent(this.fragment, doc, this.mapping))
    this.writing = false
    this.synced = Option.some(doc)
  }

  private render(
    view: AnyView,
    current: Option.Option<RelativeSelection>,
    restored: Option.Option<RelativeSelection>
  ): void {
    const { state } = view
    const invalid: Array<Y.AbstractType<any>> = []
    const reader: Reader = {
      schema: state.schema,
      mapping: this.mapping,
      onInvalid: (type) => invalid.push(type),
      onInvalidMark: () => {}
    }
    const { tr } = state
    replaceContent(tr, readContent(reader, this.fragment))
    this.select(
      tr,
      Option.orElse(restored, () => current)
    )
    // A step or a selection clears these.
    if (Option.isSome(state.storedMarks)) tr.setStoredMarks(state.storedMarks.value)
    if (Option.isSome(restored)) tr.scrollIntoView()
    this.synced = Option.some(state.doc)
    if (tr.docChanged || tr.selectionSet) {
      view.dispatchUnsafe(tr.setMeta(syncKey, true).setMeta("addToHistory", false))
    }
    if (Array.isArrayNonEmpty(invalid)) this.transact(false, () => invalid.forEach(remove))
  }

  private select(tr: Transaction<any>, relative: Option.Option<RelativeSelection>): void {
    if (Option.isNone(relative)) return
    const { isNode } = relative.value
    const anchor = toAbsolute(this.fragment, relative.value.anchor, this.mapping)
    const head = toAbsolute(this.fragment, relative.value.head, this.mapping)
    if (Option.isNone(anchor) || Option.isNone(head)) return
    const { size } = tr.doc.content
    if (anchor.value > size || head.value > size) return
    if (isNode && !Option.exists(tr.doc.nodeAt(anchor.value), (node) => NodeSelection.isSelectable(node))) return
    const selection = isNode
      ? NodeSelection.createUnsafe(tr.doc, anchor.value)
      : TextSelection.between(tr.doc.resolveUnsafe(anchor.value), tr.doc.resolveUnsafe(head.value))
    if (!selection.eq(tr.selection)) tr.setSelectionUnsafe(selection)
  }
}

const remove = (type: Y.AbstractType<any>): void => {
  const { parent } = type
  if (parent instanceof Y.XmlFragment) {
    parent.delete(parent.toArray().findIndex((child) => child === type))
  }
}

const replaceContent = (tr: Transaction<any>, content: Fragment<any>): void => {
  const { doc } = tr
  // An empty shared document shows as an empty paragraph, or whatever the schema requires.
  const filled = Option.flatMap(doc.type.contentMatch.fillBefore(content), (before) => {
    const start = before.append(content)
    return Option.flatMap(doc.type.contentMatch.matchFragment(start), (match) =>
      Option.map(match.fillBefore(Fragment.empty, true), (after) => start.append(after))
    )
  })
  if (Option.isNone(filled)) tr.replaceUnsafe(0, doc.content.size, new Slice(content, 0, 0))
  else Option.map(contentStep(doc.content, filled.value), (step) => tr.stepUnsafe(step))
}
