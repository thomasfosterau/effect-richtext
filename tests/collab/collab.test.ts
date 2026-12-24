// Ported from prosemirror-collab/test/test-collab.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as P from "effect/Predicate"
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

  constructor(doc?: Node<any>, n = 2) {
    this.states = Array.from({ length: n }, () => createState(doc))
  }

  sync(n: number) {
    const state = this.states[n],
      version = getVersion(state)
    if (version !== this.steps.length)
      this.states[n] = state.applyUnsafe(
        receiveTransactionUnsafe(state, this.steps.slice(version), this.clientIDs.slice(version))
      )
  }

  send(n: number) {
    Option.map(sendableSteps(this.states[n]), (sendable) => {
      if (sendable.version !== this.steps.length) return
      this.steps = this.steps.concat(sendable.steps)
      this.clientIDs = this.clientIDs.concat(sendable.steps.map(() => sendable.clientID))
    })
  }

  broadcast(n: number) {
    if (this.delayed.includes(n)) return
    this.sync(n)
    this.send(n)
    this.states.forEach((_, i) => i !== n && this.sync(i))
  }

  update(n: number, f: (state: State) => Transaction<any>) {
    this.states[n] = this.states[n].applyUnsafe(f(this.states[n]))
    this.broadcast(n)
  }

  type(n: number, text: string, pos?: number) {
    this.update(n, (s) => s.tr.insertTextUnsafe(text, pos ?? s.selection.head))
  }

  command(n: number, command: HistoryCommand) {
    Effect.runSync(command(this.states[n], (tr) => Effect.sync(() => this.update(n, () => tr))))
  }

  undo(n: number) {
    this.command(n, undo)
  }

  redo(n: number) {
    this.command(n, redo)
  }

  conv(d: Node<any> | string) {
    const expected = P.isString(d) ? doc(p(d)) : d
    this.states.forEach((state) => ist(state.doc, expected, eq))
  }

  delay(n: number, f: () => void) {
    this.delayed.push(n)
    f()
    this.delayed.pop()
    this.broadcast(n)
  }
}

const sel = (near: number) => (s: State) => s.tr.setSelectionUnsafe(Selection.near(s.doc.resolveUnsafe(near)))

describe("collab", () => {
  it("converges for simple changes", () => {
    const s = new DummyServer()
    s.type(0, "hi")
    s.type(1, "ok", 3)
    s.type(0, "!", 5)
    s.type(1, "...", 1)
    s.conv("...hiok!")
  })

  it("converges for multiple local changes", () => {
    const s = new DummyServer()
    s.type(0, "hi")
    s.delay(0, () => {
      s.type(0, "A")
      s.type(1, "X")
      s.type(0, "B")
      s.type(1, "Y")
    })
    s.conv("hiXYAB")
  })

  it("converges with three peers", () => {
    const s = new DummyServer(undefined, 3)
    s.type(0, "A")
    s.type(1, "U")
    s.type(2, "X")
    s.type(0, "B")
    s.type(1, "V")
    s.type(2, "C")
    s.conv("AUXBVC")
  })

  it("converges with three peers with multiple steps", () => {
    const s = new DummyServer(undefined, 3)
    s.type(0, "A")
    s.delay(1, () => {
      s.type(1, "U")
      s.type(2, "X")
      s.type(0, "B")
      s.type(1, "V")
      s.type(2, "C")
    })
    s.conv("AXBCUV")
  })

  it("supports undo", () => {
    const s = new DummyServer()
    s.type(0, "A")
    s.type(1, "B")
    s.type(0, "C")
    s.undo(1)
    s.conv("AC")
    s.type(1, "D")
    s.type(0, "E")
    s.conv("ACDE")
  })

  it("supports redo", () => {
    const s = new DummyServer()
    s.type(0, "A")
    s.type(1, "B")
    s.type(0, "C")
    s.undo(1)
    s.redo(1)
    s.type(1, "D")
    s.type(0, "E")
    // Upstream expects "ABCDE". Since prosemirror-history 1.5.2, a redo puts
    // the cursor beside the redone text, so "D" goes there.
    s.conv("ABDCE")
  })

  it("supports deep undo", () => {
    const s = new DummyServer(doc(p("hello"), p("bye")))
    s.update(0, sel(6))
    s.update(1, sel(11))
    s.type(0, "!")
    s.type(1, "!")
    s.update(0, (state) => closeHistory(state.tr))
    s.delay(0, () => {
      s.type(0, " ...")
      s.type(1, " ,,,")
    })
    s.update(0, (state) => closeHistory(state.tr))
    s.type(0, "*")
    s.type(1, "*")
    s.undo(0)
    s.conv(doc(p("hello! ..."), p("bye! ,,,*")))
    s.undo(0)
    s.undo(0)
    s.conv(doc(p("hello"), p("bye! ,,,*")))
    s.redo(0)
    s.redo(0)
    s.redo(0)
    s.conv(doc(p("hello! ...*"), p("bye! ,,,*")))
    s.undo(0)
    s.undo(0)
    s.conv(doc(p("hello!"), p("bye! ,,,*")))
    s.undo(1)
    s.conv(doc(p("hello!"), p("bye")))
  })

  it("support undo with clashing events", () => {
    const s = new DummyServer(doc(p("hello")))
    s.update(0, sel(6))
    s.type(0, "A")
    s.delay(0, () => {
      s.type(0, "B", 4)
      s.type(0, "C", 5)
      s.type(0, "D", 1)
      s.update(1, (state) => state.tr.deleteUnsafe(2, 5))
    })
    s.conv("DhoA")
    s.undo(0)
    s.undo(0)
    s.conv("ho")
    ist(s.states[0].selection.head, 3)
  })

  it("handles conflicting steps", () => {
    const s = new DummyServer(doc(p("abcde")))
    s.delay(0, () => {
      s.update(0, (state) => state.tr.deleteUnsafe(3, 4))
      s.type(0, "x")
      s.update(1, (state) => state.tr.deleteUnsafe(2, 5))
    })
    s.undo(0)
    s.undo(0)
    s.conv(doc(p("ae")))
  })

  it("can undo simultaneous typing", () => {
    const s = new DummyServer(doc(p("A"), p("B")))
    s.update(0, sel(2))
    s.update(1, sel(5))
    s.delay(0, () => {
      s.type(0, "1")
      s.type(0, "2")
      s.type(1, "x")
      s.type(1, "y")
    })
    s.conv(doc(p("A12"), p("Bxy")))
    s.undo(0)
    s.conv(doc(p("A"), p("Bxy")))
    s.undo(1)
    s.conv(doc(p("A"), p("B")))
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
