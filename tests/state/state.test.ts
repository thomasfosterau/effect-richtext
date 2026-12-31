// Ported from prosemirror-state/test/test-state.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import * as String from "effect/String"
import type { AnySchema } from "@thomasfosterau/effect-richtext/Model"
import {
  type Command,
  EditorState,
  Plugin,
  PluginKey,
  type StateError,
  TextSelection,
  type Transaction
} from "@thomasfosterau/effect-richtext/State"
import { doc, eq, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { TestState } from "./state.ts"
import { getSome } from "../utils/option.ts"
import { toJsonString } from "../utils/json.ts"

const messageCountKey = new PluginKey<number>("messageCount")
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
      return Number(count)
    }
  },
  // SAFETY: `testProp` is not a real editor prop, hence the cast
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  props: {
    testProp() {
      return this
    }
  } as any
})

const transactionPlugin = new Plugin({
  filterTransaction(tr) {
    return !Option.getOrUndefined(tr.getMeta("filtered"))
  },
  appendTransaction(trs, _, state) {
    const last = trs[trs.length - 1]
    if (last && Option.getOrUndefined(last.getMeta("append"))) return Option.some(state.tr.insertTextUnsafe("A"))
    return Option.none()
  }
})

const count = (plugin: Plugin<number, any, any, any>, state: EditorState<any, any, any>) =>
  getSome(plugin.getState(state))

describe("State", () => {
  it("creates a default doc", () => {
    const state = EditorState.createUnsafe({ schema })
    ist(state.doc, doc(p()), eq)
  })

  it("creates a default selection", () => {
    const state = EditorState.createUnsafe({ doc: doc(p("foo")) })
    ist(state.selection.from, 1)
    ist(state.selection.to, 1)
  })

  it("applies transform transactions", () => {
    const state = EditorState.createUnsafe({ schema })
    const newState = state.applyUnsafe(state.tr.insertTextUnsafe("hi"))
    ist(state.doc, doc(p()), eq)
    ist(newState.doc, doc(p("hi")), eq)
    ist(newState.selection.from, 3)
  })

  it("supports plugin fields", () => {
    const state = EditorState.createUnsafe({ plugins: [messageCountPlugin], schema })
    const newState = state.applyUnsafe(state.tr).applyUnsafe(state.tr)
    ist(count(messageCountPlugin, state), 0)
    ist(count(messageCountPlugin, newState), 2)
  })

  it("can be serialized to JSON", () => {
    let state = EditorState.createUnsafe({ plugins: [messageCountPlugin], doc: doc(p("ok")) })
    state = state.applyUnsafe(state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, 3)))
    const pluginProps = { count: messageCountPlugin }
    const expected = {
      doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "ok" }] }] },
      selection: { type: "text", anchor: 3, head: 3 },
      count: 1
    }
    const json = state.toJSON(pluginProps)
    ist(toJsonString(json), toJsonString(expected))
    const copy = EditorState.fromJSONUnsafe({ plugins: [messageCountPlugin], schema }, json, pluginProps)
    ist(copy.doc, state.doc, eq)
    ist(copy.selection.from, 3)
    ist(count(messageCountPlugin, copy), 1)

    const limitedJSON = state.toJSON()
    ist(limitedJSON.doc)
    ist(Predicate.hasProperty(limitedJSON, "messageCount$"), false)
    const deserialized = EditorState.fromJSONUnsafe({ plugins: [messageCountPlugin], schema }, limitedJSON)
    ist(count(messageCountPlugin, deserialized), 0)
  })

  it("supports specifying and persisting storedMarks", () => {
    const state = EditorState.createUnsafe({ doc: doc(p("ok")), storedMarks: [schema.markUnsafe("em")] })
    ist(getSome(state.storedMarks).length, 1)
    const copy = EditorState.fromJSONUnsafe({ schema }, state.toJSON())
    ist(getSome(copy.storedMarks).length, 1)
  })

  it("supports reconfiguration", () => {
    const state = EditorState.createUnsafe({ plugins: [messageCountPlugin], schema })
    ist(count(messageCountPlugin, state), 0)
    const without = state.reconfigureUnsafe({})
    ist(Option.isNone(messageCountPlugin.getState(without)))
    ist(without.plugins.length, 0)
    ist(without.doc, doc(p()), eq)
    const reAdd = without.reconfigureUnsafe({ plugins: [messageCountPlugin] })
    ist(count(messageCountPlugin, reAdd), 0)
    ist(reAdd.plugins.length, 1)
  })

  it("allows plugins to filter transactions", () => {
    const state = EditorState.createUnsafe({ plugins: [transactionPlugin], schema })
    let applied = state.applyTransactionUnsafe(state.tr.insertTextUnsafe("X"))
    ist(applied.state.doc, doc(p("X")), eq)
    ist(applied.transactions.length, 1)
    applied = state.applyTransactionUnsafe(state.tr.insertTextUnsafe("Y").setMeta("filtered", true))
    ist(applied.state, state)
    ist(applied.transactions.length, 0)
  })

  it("allows plugins to append transactions", () => {
    const state = EditorState.createUnsafe({ plugins: [transactionPlugin], schema })
    const applied = state.applyTransactionUnsafe(state.tr.insertTextUnsafe("X").setMeta("append", true))
    ist(applied.state.doc, doc(p("XA")), eq)
    ist(applied.transactions.length, 2)
  })

  it("stores a reference to a root transaction for appended transactions", () => {
    const state = EditorState.createUnsafe({
      schema,
      plugins: [
        new Plugin({
          appendTransaction: (_trs, _oldState, newState) => Option.some(newState.tr.insertTextUnsafe("Y"))
        })
      ]
    })
    const { transactions } = state.applyTransactionUnsafe(state.tr.insertTextUnsafe("X"))
    ist(transactions.length, 2)
    ist(getSome(transactions[1].getMeta("appendedTransaction")), transactions[0])
  })

  it("supports JSON.stringify toJSON arguments", () => {
    const someObject = { someKey: EditorState.createUnsafe({ schema }) }
    ist(String.isNonEmpty(JSON.stringify(someObject)))
  })
})

describe("Plugin", () => {
  it("calls prop functions bound to the plugin", () => {
    // SAFETY: `testProp` isn't a real editor prop, so the props' type doesn't declare it.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    ist((messageCountPlugin.props as any).testProp(), messageCountPlugin)
  })

  it("can be found by key", () => {
    const state = EditorState.createUnsafe({ plugins: [messageCountPlugin], schema })
    ist(getSome(messageCountKey.get(state)), messageCountPlugin)
    ist(getSome(messageCountKey.getState(state)), 0)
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

// -----------------------------------------------------------------------------
// Effect-specific behaviour
// -----------------------------------------------------------------------------

class Counter extends Context.Service<Counter, { readonly step: number }>()("test/Counter") {}

class Rejected extends Schema.TaggedError<Rejected, { readonly brand: unique symbol }>()("Rejected", {
  reason: Schema.String
}) {}

// A plugin whose state hooks require a service.
const stepCountPlugin = new Plugin({
  state: {
    init: () =>
      Effect.gen(function* () {
        yield* Counter

        return 0
      }),
    apply: (_tr: Transaction, value: number) =>
      Effect.gen(function* () {
        const counter = yield* Counter

        return value + counter.step
      })
  }
})

// A plugin whose state `apply` returns an Effect but needs no services.
const docSizePlugin = new Plugin({
  state: {
    init: (_config, instance) => instance.doc.content.size,
    apply: (tr: Transaction) => Effect.succeed(tr.doc.content.size)
  }
})

// A plugin whose filter can fail with a typed error.
const strictPlugin = new Plugin({
  filterTransaction: (tr: Transaction) =>
    Option.isSome(tr.getMeta("reject")) ? Effect.fail(new Rejected({ reason: "rejected" })) : true
})

// applyUnsafe / apply run the hooks synchronously until one returns an
// Effect, then continue from that hook: none runs twice.
const onceHooks = (calls: Array<string>) => {
  const sync = new Plugin({
    state: { init: () => 0, apply: (_tr, value: number) => (calls.push("sync"), value + 1) },
    filterTransaction: () => (calls.push("filter"), true)
  })
  const lazy = new Plugin({
    state: { init: () => 0, apply: (_tr, value: number) => (calls.push("lazy"), Effect.succeed(value + 1)) }
  })
  const append = new Plugin({
    appendTransaction: (trs, _old, state) => {
      calls.push("append")
      return trs.length === 1 ? Option.some(state.tr.insertTextUnsafe("!")) : Option.none()
    }
  })
  return [sync, lazy, append] as const
}
const onceOrder = "filter,sync,lazy,append,filter,sync,lazy"

describe("EditorState (Effect API)", () => {
  it.effect("runs plugins that require services", () =>
    Effect.gen(function* () {
      const state = yield* EditorState.create({ schema, plugins: [stepCountPlugin, messageCountPlugin] })
      const next = yield* state.apply(state.tr.insertTextUnsafe("a"))
      const last = yield* next.apply(next.tr.insertTextUnsafe("b"))
      ist(last.doc, doc(p("ab")), eq)
      ist(count(stepCountPlugin, last), 6)
      ist(count(messageCountPlugin, last), 2)
    }).pipe(Effect.provideService(Counter, { step: 3 }))
  )

  it("infers requirements and errors from plugins", () => {
    const program = EditorState.create({ schema, plugins: [stepCountPlugin, strictPlugin] })
    // The program requires `Counter` and may fail with `Rejected`.
    const _check: Effect.Effect<EditorState<any, Counter, Rejected>, Rejected | StateError, Counter> = program
    ist(stepCountPlugin.spec.state !== undefined)
  })

  // createUnsafe / create run init hooks synchronously until one returns an
  // Effect, then continue from that hook: none runs twice.
  it("runs each init hook once when a later one returns an Effect", () => {
    const calls: Array<string> = []
    const sync = new Plugin({ state: { init: () => (calls.push("sync"), 1), apply: (_tr, value: number) => value } })
    const lazy = new Plugin({
      state: { init: () => (calls.push("lazy"), Effect.succeed(2)), apply: (_tr, value: number) => value }
    })
    const after = new Plugin({ state: { init: () => (calls.push("after"), 3), apply: (_tr, value: number) => value } })
    const state = EditorState.createUnsafe({ schema, plugins: [sync, lazy, after] })
    ist(calls.join(), "sync,lazy,after")
    ist([sync, lazy, after].map((pl) => getSome(pl.getState(state))).join(), "1,2,3")
  })

  it.effect("runs each init hook once through the Effect API too", () =>
    Effect.gen(function* () {
      const calls: Array<string> = []
      const sync = new Plugin({ state: { init: () => (calls.push("sync"), 1), apply: (_tr, value: number) => value } })
      const lazy = new Plugin({
        state: { init: () => (calls.push("lazy"), Effect.succeed(2)), apply: (_tr, value: number) => value }
      })
      const after = new Plugin({
        state: { init: () => (calls.push("after"), 3), apply: (_tr, value: number) => value }
      })
      const state = yield* EditorState.create({ schema, plugins: [sync, lazy, after] })
      ist(calls.join(), "sync,lazy,after")
      ist(getSome(lazy.getState(state)), 2)
    })
  )

  it.effect("fails create with a StateError for an invalid configuration", () =>
    Effect.gen(function* () {
      const err = yield* Effect.flip(EditorState.create({}))
      assert.strictEqual(err._tag, "StateError")
    })
  )

  it("supports state fields whose apply returns an Effect", () => {
    const state = EditorState.createUnsafe({ doc: doc(p("ab")), plugins: [docSizePlugin] })
    ist(count(docSizePlugin, state), 4)
    const next = state.applyUnsafe(state.tr.insertTextUnsafe("cd"))
    ist(count(docSizePlugin, next), 6)
  })

  it("runs each apply hook once when a later one returns an Effect", () => {
    const calls: Array<string> = []
    const plugins = onceHooks(calls)
    const state = EditorState.createUnsafe({ schema, plugins })
    const { state: next, transactions } = state.applyTransactionUnsafe(state.tr.insertTextUnsafe("a"))
    ist(calls.join(), onceOrder)
    ist(transactions.length, 2)
    ist(next.doc, doc(p("a!")), eq)
    ist(getSome(plugins[0].getState(next)), 2)
    ist(getSome(plugins[1].getState(next)), 2)
  })

  it.effect("runs each apply hook once through the Effect API, on every run", () =>
    Effect.gen(function* () {
      const calls: Array<string> = []
      const state = yield* EditorState.create({ schema, plugins: onceHooks(calls) })
      const apply = state.apply(state.tr.insertTextUnsafe("a"))
      const first = yield* apply
      ist(calls.join(), onceOrder)
      // The Effect is a description: running it again re-runs the hooks.
      const second = yield* apply
      ist(calls.join(), onceOrder + "," + onceOrder)
      ist(first.doc, doc(p("a!")), eq)
      ist(second.doc, first.doc, eq)
    })
  )

  it.effect("propagates typed plugin errors", () =>
    Effect.gen(function* () {
      const state = yield* EditorState.create({ schema, plugins: [strictPlugin] })
      const ok = yield* state.apply(state.tr.insertTextUnsafe("x"))
      ist(ok.doc, doc(p("x")), eq)
      const err = yield* Effect.flip(state.apply(state.tr.insertTextUnsafe("y").setMeta("reject", true)))
      assert.strictEqual(err._tag, "Rejected")
      ist.throws(
        () => state.applyUnsafe(state.tr.setMeta("reject", true)),
        (entry) => entry instanceof Rejected
      )
    })
  )

  it.effect("fails with StateError for mismatched transactions and duplicate keyed plugins", () =>
    Effect.gen(function* () {
      const state = yield* EditorState.create({ schema })
      const other = yield* EditorState.create({ doc: doc(p("other")) })
      const err = yield* Effect.flip(state.apply(other.tr.insertTextUnsafe("x")))
      assert.strictEqual(err._tag, "StateError")
      const dup = new Plugin({ key: messageCountKey })
      const dupErr = yield* Effect.flip(EditorState.create({ schema, plugins: [messageCountPlugin, dup] }))
      assert.strictEqual(dupErr._tag, "StateError")
      const noSchema = yield* Effect.flip(EditorState.create({}))
      assert.strictEqual(noSchema._tag, "StateError")
    })
  )

  it.effect("fails setSelection with a SelectionError for foreign documents", () =>
    Effect.gen(function* () {
      const state = yield* EditorState.create({ doc: doc(p("abc")) })
      const tr = state.tr.insertTextUnsafe("x", 1)
      const err = yield* Effect.flip(tr.setSelection(TextSelection.createUnsafe(state.doc, 2)))
      assert.strictEqual(err._tag, "SelectionError")
      yield* tr.setSelection(TextSelection.createUnsafe(tr.doc, 2))
      ist(tr.selectionSet)
    })
  )

  it.effect("round-trips states through JSON as effects", () =>
    Effect.gen(function* () {
      const state = yield* EditorState.create({ doc: doc(p("ok")), plugins: [messageCountPlugin] })
      const json = state.toJSON({ count: messageCountPlugin })
      const copy = yield* EditorState.fromJSON({ schema, plugins: [messageCountPlugin] }, json, {
        count: messageCountPlugin
      })
      ist(copy.doc, state.doc, eq)
      const bad = yield* Effect.flip(EditorState.fromJSON({ schema }, { doc: { type: "nope" }, selection: {} }))
      assert.strictEqual(bad._tag, "JSONError")
      ist.throws(() => state.toJSON({ doc: messageCountPlugin }), /reserved/)
    })
  )

  it("tracks metadata and stored marks", () => {
    const state = EditorState.createUnsafe({ doc: doc(p("ab")) })
    const tr = state.tr
    ist(tr.isGeneric)
    ist(Option.isNone(tr.getMeta("x")))
    tr.setMeta("x", undefined)
    ist(Option.isSome(tr.getMeta("x")))
    ist(!tr.isGeneric)
    tr.addStoredMark(schema.markUnsafe("em"))
    ist(tr.storedMarksSet)
    ist(getSome(tr.storedMarks).length, 1)
    tr.removeStoredMark(schema.marks.em)
    ist(getSome(tr.storedMarks).length, 0)
    ist(!tr.scrolledIntoView)
    ist(state.applyUnsafe(tr.scrollIntoView()).doc, state.doc)
  })
})

const insertX: Command = (state, dispatch) =>
  Effect.gen(function* () {
    if (!state.selection.empty) return false
    if (dispatch) yield* dispatch(state.tr.insertTextUnsafe("x"))

    return true
  })

describe("Command", () => {
  it.effect("runs commands with a dispatch function", () =>
    Effect.gen(function* () {
      const state = new TestState({ doc: doc(p("a<a>b")) })
      ist(state.command(insertX), true)
      ist(state.doc, doc(p("axb")), eq)
      ist(yield* insertX(state.state), true)
      ist(state.doc, doc(p("axb")), eq)
      state.textSel(1, 3)
      ist(state.command(insertX), false)
    })
  )

  it.effect("supports commands that require services", () => {
    const insertStep: Command<AnySchema, never, Counter> = (state, dispatch) =>
      Effect.gen(function* () {
        const { step } = yield* Counter
        if (dispatch) yield* dispatch(state.tr.insertTextUnsafe(globalThis.String(step)))

        return true
      })
    return Effect.gen(function* () {
      let state = yield* EditorState.create({ doc: doc(p("<a>")) })
      const ok = yield* insertStep(state, (tr) => Effect.sync(() => (state = state.applyUnsafe(tr))))
      ist(ok)
      ist(state.doc, doc(p("7")), eq)
    }).pipe(Effect.provideService(Counter, { step: 7 }))
  })
})
