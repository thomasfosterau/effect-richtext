import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import {
  type Authority,
  collab,
  CollabMessage,
  connect,
  getVersion,
  InvalidSteps,
  makeMemory,
  sendableSteps,
  VersionConflict
} from "@thomasfosterau/effect-richtext/Collab"
import { history, undo } from "@thomasfosterau/effect-richtext/History"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, Plugin } from "@thomasfosterau/effect-richtext/State"
import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"

// Lets every forked fiber run until all of them wait on something.
const settle = Effect.replicateEffect(Effect.yieldNow, 400, { discard: true })

// Suspended, so that each view gets a plugin, and so a client id, of its own.
const editor = (start: Node<any>, version = 0, plugins: ReadonlyArray<Plugin<any, any, any>> = []) =>
  Effect.suspend(() =>
    EditorView.make(document.createElement("div"), {
      state: EditorState.createUnsafe({ schema, doc: start, plugins: [history(), collab({ version }), ...plugins] })
    })
  )

type View = Effect.Success<ReturnType<typeof editor>>

const type = (view: View, text: string, pos: number) => view.dispatchUnsafe(view.state.tr.insertTextUnsafe(text, pos))

// The steps of an insertion at the start of the document's first paragraph.
const inserting = (start: Node<any>, text: string) =>
  EditorState.createUnsafe({ schema, doc: start })
    .tr.insertTextUnsafe(text, 1)
    .steps.map((step) => step.toJSON())

// Every message crosses a wire of JSON text, in turns of the event loop.
const codec = Schema.fromJsonString(Schema.toCodecJson(CollabMessage))
const cross = <A extends CollabMessage>(message: A): Effect.Effect<A> =>
  Schema.encodeEffect(codec)(message).pipe(
    Effect.tap(Effect.yieldNow),
    Effect.flatMap(Schema.decodeUnknownEffect(codec)),
    // SAFETY: a message is read back as the kind it was sent as.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    Effect.map((received) => received as A),
    Effect.orDie
  )

const overWire = (authority: Authority, onConflict: () => void): Authority => ({
  submit: (version, steps, clientID) =>
    cross({ _tag: "Submit", version, steps, clientID }).pipe(
      Effect.flatMap((sent) => authority.submit(sent.version, sent.steps, sent.clientID)),
      Effect.catchTags({
        VersionConflict: (error) => Effect.flatMap(Effect.tap(cross(error), Effect.sync(onConflict)), Effect.fail),
        InvalidSteps: (error) => Effect.flatMap(cross(error), Effect.fail)
      }),
      Effect.andThen(cross({ _tag: "Submitted" })),
      Effect.asVoid
    ),
  changesSince: (version) =>
    authority.changesSince(version).pipe(Stream.mapEffect((changes) => cross({ _tag: "Changes", ...changes })))
})

describe("makeMemory", () => {
  const start = doc(p("ab"))

  it.effect("orders submissions, and refuses one made at another version", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      yield* authority.submit(0, inserting(start, "X"), "one")
      const late = yield* Effect.flip(authority.submit(0, inserting(start, "Y"), "two"))
      assert.instanceOf(late, VersionConflict)
      assert.strictEqual(late.version, 1)
      yield* authority.submit(1, inserting(start, "Y"), "two")
      const [changes] = yield* authority.changesSince(0).pipe(Stream.take(1), Stream.runCollect)
      assert.deepStrictEqual(changes.clientIDs, ["one", "two"])
      const [later] = yield* authority.changesSince(1).pipe(Stream.take(1), Stream.runCollect)
      assert.deepStrictEqual(later.clientIDs, ["two"])
    })
  )

  it.effect("accepts none of a submission with an invalid step", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      const [insert] = inserting(start, "X")
      const outside = { stepType: "replace", from: 90, to: 95 }
      const invalid = [[{ stepType: "nonsense" }], [insert, outside]]
      const errors = yield* Effect.forEach(invalid, (steps) => Effect.flip(authority.submit(0, steps, "one")), {
        concurrency: 1
      })
      errors.forEach((error) => assert.instanceOf(error, InvalidSteps))
      yield* authority.submit(0, [insert], "one")
    })
  )

  it.effect("refuses changes since a version it hasn't reached", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      const result = yield* Effect.result(Stream.runDrain(authority.changesSince(3)))
      assert.isTrue(Result.isFailure(result))
    })
  )
})

describe("connect", () => {
  const start = doc(p("ab"))

  it.effect("converges three clients that edit at once, over a wire", () =>
    Effect.gen(function* () {
      let conflicts = 0
      const authority = overWire(yield* makeMemory(start), () => conflicts++)
      const views = yield* Effect.replicateEffect(editor(start), 3)
      yield* Effect.forEach(views, (view) => connect(view, { authority }), { concurrency: 1, discard: true })
      // Different numbers of turns between edits, so submissions interleave and conflict.
      yield* Effect.forEach(
        views,
        (view, client) =>
          Effect.forEach(
            Array.from({ length: 12 }, (_, index) => index),
            (index) =>
              Effect.gen(function* () {
                yield* Effect.replicateEffect(Effect.yieldNow, (index * (client + 2)) % 7, { discard: true })
                const { size } = view.state.doc.content
                if (index % 4 === 3) view.dispatchUnsafe(view.state.tr.deleteUnsafe(1, 3))
                else if (index % 6 === 4) view.dispatchUnsafe(view.state.tr.splitUnsafe(2))
                else type(view, `${client}`, index % 2 ? 1 : size - 1)
              }),
            { concurrency: 1, discard: true }
          ),
        { concurrency: "unbounded", discard: true }
      )
      yield* settle
      assert.isAbove(conflicts, 0)
      const [first, ...others] = views
      others.forEach((view) => assert.isTrue(view.state.doc.eq(first.state.doc), view.state.doc.toString()))
      views.forEach((view) => {
        assert.isTrue(Option.isNone(sendableSteps(view.state)))
        assert.strictEqual(getVersion(view.state), getVersion(first.state))
      })
      ;["0", "1", "2"].forEach((client) => assert.include(first.state.doc.textContent, client))
    })
  )

  it.effect("undoes only this client's changes", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      const [one, two] = yield* Effect.replicateEffect(editor(start), 2)
      yield* connect(one, { authority })
      yield* connect(two, { authority })
      type(one, "1", 1)
      yield* settle
      type(two, "2", 4)
      yield* settle
      assert.strictEqual(one.state.doc.textContent, "1ab2")
      yield* undo(one.state, one.dispatch)
      yield* settle
      assert.strictEqual(two.state.doc.textContent, "ab2")
    })
  )

  it.effect("catches a late client up, and sends what it wrote before connecting", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      yield* authority.submit(0, inserting(start, "X"), "other")
      const view = yield* editor(start)
      type(view, "!", 3)
      yield* connect(view, { authority })
      yield* settle
      assert.strictEqual(view.state.doc.textContent, "Xab!")
      assert.isTrue(Option.isNone(sendableSteps(view.state)))
    })
  )

  it.effect("stops when its scope closes", () =>
    Effect.gen(function* () {
      const authority = yield* makeMemory(start)
      const view = yield* editor(start)
      yield* Effect.scoped(Effect.andThen(connect(view, { authority }), settle))
      type(view, "!", 3)
      yield* authority.submit(0, inserting(start, "X"), "other")
      yield* settle
      assert.strictEqual(view.state.doc.textContent, "ab!")
      assert.isTrue(Option.isSome(sendableSteps(view.state)))
    })
  )

  it.effect("reports why syncing stopped", () =>
    Effect.gen(function* () {
      const errors: Array<string> = []
      const onError = (error: { readonly _tag: string }) => Effect.sync(() => void errors.push(error._tag))
      const authority = yield* makeMemory(start)

      // An editor from before the authority lost its log.
      yield* connect(yield* editor(start, 5), { authority, onError })
      yield* settle
      assert.deepStrictEqual(errors, ["VersionConflict"])

      // An editor with a different document: its steps don't apply.
      const other = yield* editor(doc(p("a much longer paragraph")))
      type(other, "!", 20)
      yield* connect(other, { authority, onError })
      yield* settle
      assert.deepStrictEqual(errors, ["VersionConflict", "InvalidSteps"])

      // An editor whose plugin refuses the authority's changes.
      const refuses = new Plugin({ filterTransaction: (tr) => !tr.docChanged })
      yield* authority.submit(0, inserting(start, "X"), "other")
      yield* connect(yield* editor(start, 0, [refuses]), { authority, onError })
      yield* settle
      assert.deepStrictEqual(errors, ["VersionConflict", "InvalidSteps", "StateError"])
    })
  )
})
