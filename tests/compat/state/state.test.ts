// Ported from prosemirror-state/test/test-state.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../../utils/ist.ts, mocha describe/it -> @effect/vitest; type-only imports
// marked as such) and dprint formatting.
import { describe, it } from "@effect/vitest"
import * as String from "effect/String"
import { EditorState, Plugin, PluginKey, TextSelection } from "@thomasfosterau/effect-richtext/compat/state"
import { doc, eq, p, schema } from "@thomasfosterau/effect-richtext/compat/test-builder"
import ist from "../../utils/ist.ts"
import { present } from "../../utils/present.ts"
import { toJsonString } from "../../utils/json.ts"

const messageCountKey = new PluginKey("messageCount")
const messageCountPlugin = new Plugin({
  key: messageCountKey,
  state: {
    init() {
      return 0
    },
    apply(_, count) {
      return count + 1
    },
    toJSON(count) {
      return count
    },
    fromJSON(_, count) {
      return count
    }
  },
  // SAFETY: `testProp` is not a real editor prop, hence the cast
  props: {
    testProp() {
      return this
    }
  } as any
})

const transactionPlugin = new Plugin({
  filterTransaction(tr) {
    return !tr.getMeta("filtered")
  },
  appendTransaction(trs, _, state) {
    const last = trs[trs.length - 1]
    if (last && last.getMeta("append")) return state.tr.insertText("A")
    return null
  }
})

describe("State", () => {
  it("creates a default doc", () => {
    const state = EditorState.create({ schema })
    ist(state.doc, doc(p()), eq)
  })

  it("creates a default selection", () => {
    const state = EditorState.create({ doc: doc(p("foo")) })
    ist(state.selection.from, 1)
    ist(state.selection.to, 1)
  })

  it("applies transform transactions", () => {
    const state = EditorState.create({ schema })
    const newState = state.apply(state.tr.insertText("hi"))
    ist(state.doc, doc(p()), eq)
    ist(newState.doc, doc(p("hi")), eq)
    ist(newState.selection.from, 3)
  })

  it("supports plugin fields", () => {
    const state = EditorState.create({ plugins: [messageCountPlugin], schema })
    const newState = state.apply(state.tr).apply(state.tr)
    ist(messageCountPlugin.getState(state), 0)
    ist(messageCountPlugin.getState(newState), 2)
  })

  it("can be serialized to JSON", () => {
    let state = EditorState.create({ plugins: [messageCountPlugin], doc: doc(p("ok")) })
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 3)))
    const pluginProps = { count: messageCountPlugin }
    const expected = {
      doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "ok" }] }] },
      selection: { type: "text", anchor: 3, head: 3 },
      count: 1
    }
    const json = state.toJSON(pluginProps)
    ist(toJsonString(json), toJsonString(expected))
    const copy = EditorState.fromJSON({ plugins: [messageCountPlugin], schema }, json, pluginProps)
    ist(copy.doc, state.doc, eq)
    ist(copy.selection.from, 3)
    ist(messageCountPlugin.getState(copy), 1)

    const limitedJSON = state.toJSON()
    ist(limitedJSON.doc)
    ist(limitedJSON.messageCount$, undefined)
    const deserialized = EditorState.fromJSON({ plugins: [messageCountPlugin], schema }, limitedJSON)
    ist(messageCountPlugin.getState(deserialized), 0)
  })

  it("supports specifying and persisting storedMarks", () => {
    const state = EditorState.create({ doc: doc(p("ok")), storedMarks: [schema.mark("em")] })
    ist(present(state.storedMarks).length, 1)
    const copy = EditorState.fromJSON({ schema }, state.toJSON())
    ist(present(copy.storedMarks).length, 1)
  })

  it("supports reconfiguration", () => {
    const state = EditorState.create({ plugins: [messageCountPlugin], schema })
    ist(messageCountPlugin.getState(state), 0)
    const without = state.reconfigure({})
    ist(messageCountPlugin.getState(without), undefined)
    ist(without.plugins.length, 0)
    ist(without.doc, doc(p()), eq)
    const reAdd = without.reconfigure({ plugins: [messageCountPlugin] })
    ist(messageCountPlugin.getState(reAdd), 0)
    ist(reAdd.plugins.length, 1)
  })

  it("allows plugins to filter transactions", () => {
    const state = EditorState.create({ plugins: [transactionPlugin], schema })
    let applied = state.applyTransaction(state.tr.insertText("X"))
    ist(applied.state.doc, doc(p("X")), eq)
    ist(applied.transactions.length, 1)
    applied = state.applyTransaction(state.tr.insertText("Y").setMeta("filtered", true))
    ist(applied.state, state)
    ist(applied.transactions.length, 0)
  })

  it("allows plugins to append transactions", () => {
    const state = EditorState.create({ plugins: [transactionPlugin], schema })
    const applied = state.applyTransaction(state.tr.insertText("X").setMeta("append", true))
    ist(applied.state.doc, doc(p("XA")), eq)
    ist(applied.transactions.length, 2)
  })

  it("stores a reference to a root transaction for appended transactions", () => {
    const state = EditorState.create({
      schema,
      plugins: [
        new Plugin({
          appendTransaction: (_trs, _oldState, newState) => newState.tr.insertText("Y")
        })
      ]
    })
    const { transactions } = state.applyTransaction(state.tr.insertText("X"))
    ist(transactions.length, 2)
    ist(transactions[1].getMeta("appendedTransaction"), transactions[0])
  })

  it("supports JSON.stringify toJSON arguments", () => {
    const someObject = { someKey: EditorState.create({ schema }) }
    ist(String.isNonEmpty(JSON.stringify(someObject)))
  })
})

describe("Plugin", () => {
  it("calls prop functions bound to the plugin", () => {
    // SAFETY: `testProp` isn't a real editor prop, so the props' type doesn't declare it.
    ist((messageCountPlugin.props as any).testProp(), messageCountPlugin)
  })

  it("can be found by key", () => {
    const state = EditorState.create({ plugins: [messageCountPlugin], schema })
    ist(messageCountKey.get(state), messageCountPlugin)
    ist(messageCountKey.getState(state), 0)
  })

  it("generates new keys", () => {
    const p1 = new Plugin({}),
      p2 = new Plugin({})
    ist(p1.key != p2.key)
    const k1 = new PluginKey("foo"),
      k2 = new PluginKey("foo")
    ist(k1.key != k2.key)
  })
})
