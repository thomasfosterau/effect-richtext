// Ported from prosemirror-state/test/state.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../../utils/ist.ts, mocha describe/it -> @effect/vitest; type-only imports
// marked as such) and dprint formatting.
import type { Node, Schema } from "@thomasfosterau/effect-richtext/compat/model"
import type { Transaction } from "@thomasfosterau/effect-richtext/compat/state"
import { tagsOf } from "../../utils/tags.ts"
import {
  type Command,
  EditorState,
  NodeSelection,
  Selection,
  TextSelection
} from "@thomasfosterau/effect-richtext/compat/state"

// Wrapper object to make writing state tests easier.

function selFor(doc: Node) {
  const amount = tagsOf(doc).a
  if (amount != null) {
    const $a = doc.resolve(amount)
    if ($a.parent.inlineContent) {
      return new TextSelection($a, tagsOf(doc).b != null ? doc.resolve(tagsOf(doc).b) : undefined)
    } else return new NodeSelection($a)
  }
  return Selection.atStart(doc)
}

export class TestState {
  state: EditorState
  constructor(config: { selection?: Selection; doc?: Node; schema?: Schema }) {
    if (!config.selection && config.doc) config.selection = selFor(config.doc)
    this.state = EditorState.create(config)
  }

  apply(tr: Transaction) {
    this.state = this.state.apply(tr)
  }

  command(cmd: Command) {
    cmd(this.state, (tr) => this.apply(tr))
  }

  type(text: string) {
    this.apply(this.tr.insertText(text))
  }

  deleteSelection() {
    this.apply(this.state.tr.deleteSelection())
  }

  textSel(anchor: number, head?: number) {
    const sel = TextSelection.create(this.state.doc, anchor, head)
    this.state = this.state.apply(this.state.tr.setSelection(sel))
  }

  nodeSel(pos: number) {
    const sel = NodeSelection.create(this.state.doc, pos)
    this.state = this.state.apply(this.state.tr.setSelection(sel))
  }

  get doc() {
    return this.state.doc
  }
  get selection() {
    return this.state.selection
  }
  get tr() {
    return this.state.tr
  }
}
