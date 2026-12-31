// Ported from prosemirror-collab/test/test-collab.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import {
  type ClientId,
  collab,
  getVersion,
  receiveTransaction,
  receiveTransactionUnsafe,
  sendableSteps
} from "@thomasfosterau/effect-richtext/Collab"
import { closeHistory, history, type HistoryCommand, redo, undo } from "@thomasfosterau/effect-richtext/History"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, Selection, TextSelection, type Transaction } from "@thomasfosterau/effect-richtext/State"
import { doc, eq, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import type { Step } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"

type State = EditorState<typeof schema, never, any>

const createState = (doc?: Node<any>): State =>
  EditorState.createUnsafe({ schema, plugins: [history(), collab()], ...(doc && { doc }) })

class DummyServer {
  readonly states: Array<State>
  steps: ReadonlyArray<Step<any>> = []
  clientIDs: ReadonlyArray<ClientId> = []
  readonly delayed: Array<number> = []

  constructor(doc?: Node<any>, count = 2) {
    this.states = Array.from({ length: count }, () => createState(doc))
  }

  sync(count: number) {
    const state = this.states[count],
      version = getVersion(state)
    if (version !== this.steps.length)
      this.states[count] = state.applyUnsafe(
        receiveTransactionUnsafe(state, this.steps.slice(version), this.clientIDs.slice(version))
      )
  }

  send(count: number) {
    Option.map(sendableSteps(this.states[count]), (sendable) => {
      if (sendable.version !== this.steps.length) return
      this.steps = this.steps.concat(sendable.steps)
      this.clientIDs = this.clientIDs.concat(sendable.steps.map(() => sendable.clientID))
    })
  }

  broadcast(count: number) {
    if (this.delayed.includes(count)) return
    this.sync(count)
    this.send(count)
    this.states.forEach((_, index) => index !== count && this.sync(index))
  }

  update(count: number, transform: (state: State) => Transaction<any>) {
    this.states[count] = this.states[count].applyUnsafe(transform(this.states[count]))
    this.broadcast(count)
  }

  type(count: number, text: string, pos?: number) {
    this.update(count, (state) => state.tr.insertTextUnsafe(text, pos ?? state.selection.head))
  }

  command(count: number, command: HistoryCommand) {
    Effect.runSync(command(this.states[count], (tr) => Effect.sync(() => this.update(count, () => tr))))
  }

  undo(count: number) {
    this.command(count, undo)
  }

  redo(count: number) {
    this.command(count, redo)
  }

  conv(data: Node<any> | string) {
    const expected = Predicate.isString(data) ? doc(p(data)) : data
    this.states.forEach((state) => ist(state.doc, expected, eq))
  }

  delay(count: number, transform: () => void) {
    this.delayed.push(count)
    transform()
    this.delayed.pop()
    this.broadcast(count)
  }
}

const sel = (near: number) => (state: State) =>
  state.tr.setSelectionUnsafe(Selection.near(state.doc.resolveUnsafe(near)))

describe("collab", () => {
  it("converges for simple changes", () => {
    const dummyServer = new DummyServer()
    dummyServer.type(0, "hi")
    dummyServer.type(1, "ok", 3)
    dummyServer.type(0, "!", 5)
    dummyServer.type(1, "...", 1)
    dummyServer.conv("...hiok!")
  })

  it("converges for multiple local changes", () => {
    const dummyServer = new DummyServer()
    dummyServer.type(0, "hi")
    dummyServer.delay(0, () => {
      dummyServer.type(0, "A")
      dummyServer.type(1, "X")
      dummyServer.type(0, "B")
      dummyServer.type(1, "Y")
    })
    dummyServer.conv("hiXYAB")
  })

  it("converges with three peers", () => {
    const dummyServer = new DummyServer(undefined, 3)
    dummyServer.type(0, "A")
    dummyServer.type(1, "U")
    dummyServer.type(2, "X")
    dummyServer.type(0, "B")
    dummyServer.type(1, "V")
    dummyServer.type(2, "C")
    dummyServer.conv("AUXBVC")
  })

  it("converges with three peers with multiple steps", () => {
    const dummyServer = new DummyServer(undefined, 3)
    dummyServer.type(0, "A")
    dummyServer.delay(1, () => {
      dummyServer.type(1, "U")
      dummyServer.type(2, "X")
      dummyServer.type(0, "B")
      dummyServer.type(1, "V")
      dummyServer.type(2, "C")
    })
    dummyServer.conv("AXBCUV")
  })

  it("supports undo", () => {
    const dummyServer = new DummyServer()
    dummyServer.type(0, "A")
    dummyServer.type(1, "B")
    dummyServer.type(0, "C")
    dummyServer.undo(1)
    dummyServer.conv("AC")
    dummyServer.type(1, "D")
    dummyServer.type(0, "E")
    dummyServer.conv("ACDE")
  })

  it("supports redo", () => {
    const dummyServer = new DummyServer()
    dummyServer.type(0, "A")
    dummyServer.type(1, "B")
    dummyServer.type(0, "C")
    dummyServer.undo(1)
    dummyServer.redo(1)
    dummyServer.type(1, "D")
    dummyServer.type(0, "E")
    // Upstream expects "ABCDE". Since prosemirror-history 1.5.2, a redo puts
    // the cursor beside the redone text, so "D" goes there.
    dummyServer.conv("ABDCE")
  })

  it("supports deep undo", () => {
    const dummyServer = new DummyServer(doc(p("hello"), p("bye")))
    dummyServer.update(0, sel(6))
    dummyServer.update(1, sel(11))
    dummyServer.type(0, "!")
    dummyServer.type(1, "!")
    dummyServer.update(0, (state) => closeHistory(state.tr))
    dummyServer.delay(0, () => {
      dummyServer.type(0, " ...")
      dummyServer.type(1, " ,,,")
    })
    dummyServer.update(0, (state) => closeHistory(state.tr))
    dummyServer.type(0, "*")
    dummyServer.type(1, "*")
    dummyServer.undo(0)
    dummyServer.conv(doc(p("hello! ..."), p("bye! ,,,*")))
    dummyServer.undo(0)
    dummyServer.undo(0)
    dummyServer.conv(doc(p("hello"), p("bye! ,,,*")))
    dummyServer.redo(0)
    dummyServer.redo(0)
    dummyServer.redo(0)
    dummyServer.conv(doc(p("hello! ...*"), p("bye! ,,,*")))
    dummyServer.undo(0)
    dummyServer.undo(0)
    dummyServer.conv(doc(p("hello!"), p("bye! ,,,*")))
    dummyServer.undo(1)
    dummyServer.conv(doc(p("hello!"), p("bye")))
  })

  it("support undo with clashing events", () => {
    const dummyServer = new DummyServer(doc(p("hello")))
    dummyServer.update(0, sel(6))
    dummyServer.type(0, "A")
    dummyServer.delay(0, () => {
      dummyServer.type(0, "B", 4)
      dummyServer.type(0, "C", 5)
      dummyServer.type(0, "D", 1)
      dummyServer.update(1, (state) => state.tr.deleteUnsafe(2, 5))
    })
    dummyServer.conv("DhoA")
    dummyServer.undo(0)
    dummyServer.undo(0)
    dummyServer.conv("ho")
    ist(dummyServer.states[0].selection.head, 3)
  })

  it("handles conflicting steps", () => {
    const dummyServer = new DummyServer(doc(p("abcde")))
    dummyServer.delay(0, () => {
      dummyServer.update(0, (state) => state.tr.deleteUnsafe(3, 4))
      dummyServer.type(0, "x")
      dummyServer.update(1, (state) => state.tr.deleteUnsafe(2, 5))
    })
    dummyServer.undo(0)
    dummyServer.undo(0)
    dummyServer.conv(doc(p("ae")))
  })

  it("can undo simultaneous typing", () => {
    const dummyServer = new DummyServer(doc(p("A"), p("B")))
    dummyServer.update(0, sel(2))
    dummyServer.update(1, sel(5))
    dummyServer.delay(0, () => {
      dummyServer.type(0, "1")
      dummyServer.type(0, "2")
      dummyServer.type(1, "x")
      dummyServer.type(1, "y")
    })
    dummyServer.conv(doc(p("A12"), p("Bxy")))
    dummyServer.undo(0)
    dummyServer.conv(doc(p("A"), p("Bxy")))
    dummyServer.undo(1)
    dummyServer.conv(doc(p("A"), p("B")))
  })
})

// Another client's "X" typed at the start of the paragraph.
const theirs = (state: State) => receiveTransactionUnsafe(state, state.tr.insertTextUnsafe("X", 1).steps, ["other"])

describe("receiving steps", () => {
  it("moves a cursor after an insertion at it, or keeps it before", () => {
    const start = createState(doc(p("ab")))
    const state = start.applyUnsafe(start.tr.setSelectionUnsafe(TextSelection.createUnsafe(start.doc, 1)))
    ist(state.applyUnsafe(theirs(state)).selection.head, 2)
    const steps = state.tr.insertTextUnsafe("X", 1).steps
    const kept = receiveTransactionUnsafe(state, steps, ["other"], { mapSelectionBackward: true })
    ist(kept.selection.head, 1)
    ist(kept.selectionSet, false)
  })

  it("reports the transactions the unconfirmed steps came from", () => {
    const start = createState(doc(p("ab")))
    const tr = start.tr.insertTextUnsafe("Y", 3)
    const state = start.applyUnsafe(tr)
    const rebased = state.applyUnsafe(theirs(state))
    ist(getVersion(rebased), 1)
    ist(getSome(sendableSteps(rebased)).origins[0], tr)
    ist(rebased.doc, doc(p("XabY")), eq)
  })

  it.effect("fails when the steps don't apply, or without the plugin", () =>
    Effect.gen(function* () {
      const long = createState(doc(p("a longer paragraph")))
      const { steps } = long.tr.deleteUnsafe(10, 15)
      const misapplied = yield* Effect.flip(receiveTransaction(createState(doc(p("a"))), steps, ["other"]))
      assert.strictEqual(misapplied._tag, "StepError")
      const bare = EditorState.createUnsafe({ schema })
      assert.strictEqual((yield* Effect.flip(receiveTransaction(bare, steps, ["other"])))._tag, "StateError")
    })
  )
})
