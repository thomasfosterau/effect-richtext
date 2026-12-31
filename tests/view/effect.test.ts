// Tests for the Effect-specific API of the view: scoped creation,
// context capture, Effect-returning handlers and error reporting.
import { assert, describe, it } from "@effect/vitest"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { baseKeymap } from "@thomasfosterau/effect-richtext/Commands"
import { history } from "@thomasfosterau/effect-richtext/History"
import { keymap } from "@thomasfosterau/effect-richtext/Keymap"
import type { AnySchema } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, Plugin, type Transaction } from "@thomasfosterau/effect-richtext/State"
import { doc, eq, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { instanceOf } from "../utils/present.ts"
import { selFor, workspace } from "./helpers.ts"

class Counter extends Context.Service<Counter, { readonly step: number }>()("test/Counter") {}

class Boom extends Schema.TaggedError<Boom, { readonly brand: unique symbol }>()("Boom", { reason: Schema.String }) {}

// A plugin whose state hook requires a service.
const stepCountPlugin = new Plugin({
  state: {
    init: () => 0,
    apply: (_tr: Transaction, value: number) => Effect.map(Effect.service(Counter), (counter) => value + counter.step)
  }
})

const count = (state: EditorState<any, any, any>) => getSome(stepCountPlugin.getState(state))

const keyDown = (view: EditorView<any, any, any>, key: string, keyCode: number) => {
  const event = new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true })
  view.dom.dispatchEvent(event)
  return event
}

const startDoc = () => doc(p("foo<a>"))

/** What `transform` throws, if anything. */
const thrownBy = (transform: () => void): Option.Option<unknown> => Result.getFailure(Result.try(transform))

describe("EditorView (Effect API)", () => {
  it.effect("destroys the view when its scope closes", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode) })
      const place = workspace()
      const view = yield* Effect.scoped(
        Effect.gen(function* () {
          const view = yield* EditorView.make(place, { state })

          ist(!view.isDestroyed)
          ist(view.dom.parentNode, place)
          return view
        })
      )
      ist(view.isDestroyed)
      ist(view.dom.parentNode, null)
    })
  )

  it.effect("runs plugins requiring services with the captured context", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = yield* EditorState.create({
        doc: taggedNode,
        selection: selFor(taggedNode),
        plugins: [stepCountPlugin]
      })
      const view = yield* EditorView.make(workspace(), { state })
      // Typed dispatch: runs with the captured context, requires nothing.
      yield* view.dispatch(view.state.tr.insertTextUnsafe("a"))
      ist(view.state.doc, doc(p("fooa")), eq)
      ist(count(view.state), 5)
      // DOM-triggered changes go through the captured context too.
      view.dispatchUnsafe(view.state.tr.insertTextUnsafe("b"))
      ist(count(view.state), 10)
      yield* view.tryDispatch(view.state.tr.insertTextUnsafe("c"))
      ist(view.state.doc, doc(p("fooabc")), eq)
      ist(count(view.state), 15)
    }).pipe(Effect.scoped, Effect.provideService(Counter, { step: 5 }))
  )

  it.effect("runs Effect-returning handleKeyDown props", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode) })
      const seen: Array<string> = []
      const view = yield* EditorView.make<AnySchema, Counter>(workspace(), {
        state,
        handleKeyDown: (view, event) =>
          Effect.gen(function* () {
            const counter = yield* Counter
            seen.push(event.key + counter.step)
            if (event.key !== "x") return false
            yield* view.dispatch(view.state.tr.insertTextUnsafe("x"))

            return true
          })
      })
      const handled = keyDown(view, "x", 88)
      ist(handled.defaultPrevented)
      ist(view.state.doc, doc(p("foox")), eq)
      const unhandled = keyDown(view, "y", 89)
      ist(!unhandled.defaultPrevented)
      assert.deepStrictEqual(seen, ["x2", "y2"])
    }).pipe(Effect.scoped, Effect.provideService(Counter, { step: 2 }))
  )

  it.live("treats asynchronous handler effects as handled and lets them finish", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode) })
      const done = yield* Deferred.make<void>()
      const view = yield* EditorView.make(workspace(), {
        state,
        handleKeyDown: (view) =>
          Effect.gen(function* () {
            yield* Effect.sleep("5 millis")
            yield* view.dispatch(view.state.tr.insertTextUnsafe("!"))
            yield* Deferred.succeed(done, undefined)

            return true
          })
      })
      const event = keyDown(view, "a", 65)
      ist(event.defaultPrevented)
      ist(view.state.doc, doc(p("foo")), eq)
      yield* Deferred.await(done)
      ist(view.state.doc, doc(p("foo!")), eq)
    }).pipe(Effect.scoped)
  )

  it.live("interrupts background handler effects when the view is destroyed", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode) })
      const started = yield* Deferred.make<void>()
      const interrupted = yield* Deferred.make<void>()
      const errors: Array<unknown> = []
      const view = EditorView.makeUnsafe(workspace(), {
        state,
        onError: (cause) => errors.push(cause),
        handleKeyDown: () =>
          Effect.gen(function* () {
            yield* Deferred.succeed(started, undefined)
            return yield* Effect.never
          }).pipe(Effect.onInterrupt(() => Deferred.succeed(interrupted, undefined)))
      })
      keyDown(view, "a", 65)
      yield* Deferred.await(started)
      view.destroy()
      yield* Deferred.await(interrupted)
      // The interruption is the view's own doing, not a handler failure.
      ist(errors.length, 0)
    })
  )

  it.effect("reports failing handlers and dispatches to onError", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const failing = new Plugin({
        filterTransaction: (tr: Transaction) =>
          Option.isSome(tr.getMeta("boom")) ? Effect.fail(new Boom({ reason: "filter" })) : true
      })
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode), plugins: [failing] })
      const errors: Array<unknown> = []
      const view = yield* EditorView.make(workspace(), {
        state,
        onError: (cause) => errors.push(Cause.squash(cause)),
        handleKeyDown: (_view, event) => (event.key === "q" ? Effect.fail(new Boom({ reason: "handler" })) : false)
      })
      // A failing handler is reported and treated as not handled.
      const event = keyDown(view, "q", 81)
      ist(!event.defaultPrevented)
      ist(errors.length, 1)
      ist(instanceOf(Boom, errors[0]).reason, "handler")
      // `dispatch` reports plugin failures instead of failing.
      yield* view.dispatch(view.state.tr.insertTextUnsafe("x").setMeta("boom", true))
      ist(errors.length, 2)
      ist(instanceOf(Boom, errors[1]).reason, "filter")
      ist(view.state.doc, doc(p("foo")), eq)
      // `tryDispatch` fails with the typed error.
      const exit = yield* Effect.exit(view.tryDispatch(view.state.tr.setMeta("boom", true)))
      ist(Exit.isFailure(exit))
      ist(errors.length, 2)
      // `dispatchUnsafe` throws it.
      const thrown = thrownBy(() => view.dispatchUnsafe(view.state.tr.setMeta("boom", true)))
      ist(instanceOf(Boom, Option.getOrUndefined(thrown)).reason, "filter")
    }).pipe(Effect.scoped)
  )

  it.effect("works with keymap plugins and commands", () =>
    Effect.gen(function* () {
      const taggedNode = doc(p("foo<a>bar"))
      const state = EditorState.createUnsafe({
        doc: taggedNode,
        selection: selFor(taggedNode),
        plugins: [keymap(baseKeymap)]
      })
      const view = yield* EditorView.make(workspace(), { state })
      const event = keyDown(view, "Enter", 13)
      ist(event.defaultPrevented)
      ist(view.state.doc, doc(p("foo"), p("bar")), eq)
    }).pipe(Effect.scoped)
  )

  it.effect("runs the history plugin's beforeinput handler", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = EditorState.createUnsafe({ doc: taggedNode, selection: selFor(taggedNode), plugins: [history()] })
      const view = yield* EditorView.make(workspace(), { state })
      yield* view.dispatch(view.state.tr.insertTextUnsafe("!"))
      ist(view.state.doc, doc(p("foo!")), eq)
      const event = new InputEvent("beforeinput", { inputType: "historyUndo", bubbles: true, cancelable: true })
      view.dom.dispatchEvent(event)
      ist(event.defaultPrevented)
      ist(view.state.doc, doc(p("foo")), eq)
    }).pipe(Effect.scoped)
  )

  it.effect("supports makeUnsafe with an explicit context", () =>
    Effect.gen(function* () {
      const taggedNode = startDoc()
      const state = yield* EditorState.create({
        doc: taggedNode,
        selection: selFor(taggedNode),
        plugins: [stepCountPlugin]
      }).pipe(Effect.provideService(Counter, { step: 3 }))
      const view = EditorView.makeUnsafe(workspace(), { state }, Context.make(Counter, { step: 3 }))
      yield* Effect.sync(() => {
        view.dispatchUnsafe(view.state.tr.insertTextUnsafe("a"))
        ist(count(view.state), 3)
      }).pipe(Effect.ensuring(Effect.sync(() => view.destroy())))
    })
  )

  it("rejects direct plugins with state", () => {
    const taggedNode = startDoc()
    const state = EditorState.createUnsafe({ doc: taggedNode, schema })
    const thrown = thrownBy(() =>
      EditorView.makeUnsafe(workspace(), {
        state,
        plugins: [new Plugin({ state: { init: () => 0, apply: (_tr: Transaction, value: number) => value } })]
      })
    )
    ist(Predicate.isError(Option.getOrUndefined(thrown)))
  })
})
