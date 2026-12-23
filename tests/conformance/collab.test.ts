// prosemirror-collab's own suite (MIT, Marijn Haverbeke and others), run on the
// unmodified package and, where the facade stands in for ProseMirror, on
// compat/collab. Then y-prosemirror, unmodified.
import { afterEach, describe, expect, it } from "@effect/vitest"
import * as compatCollab from "@thomasfosterau/effect-richtext/compat/collab"
import { EditorState as CompatEditorState } from "@thomasfosterau/effect-richtext/compat/state"
import * as P from "effect/Predicate"
import { closeHistory, history, redo, undo } from "@tiptap/pm/history"
import * as collabPackage from "prosemirror-collab"
import type { Node } from "prosemirror-model"
import { EditorState, Selection, type Transaction } from "prosemirror-state"
import { doc, eq, p, schema } from "prosemirror-test-builder"
import type { Step } from "prosemirror-transform"
import { EditorView } from "prosemirror-view"
import {
  redo as yRedo,
  undo as yUndo,
  yCursorPlugin,
  ySyncPlugin,
  yUndoPlugin,
  yXmlFragmentToProseMirrorRootNode
} from "y-prosemirror"
import { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"
import ist from "../utils/ist.ts"
import { defined } from "./input.ts"

const onFacade = Object.is(EditorState, CompatEditorState)

// The facade's classes are the ones `prosemirror-*` resolves to on the facade,
// but the compiler sees ProseMirror's, so what the two modules share is untyped.
interface CollabModule {
  readonly collab: () => any
  readonly receiveTransaction: (state: any, steps: ReadonlyArray<any>, clientIDs: ReadonlyArray<number | string>) => any
  readonly sendableSteps: (state: any) => any
  readonly getVersion: (state: any) => number
}

const sel = (near: number) => (s: EditorState) => s.tr.setSelection(Selection.near(s.doc.resolve(near)))

const suite = ({ collab, getVersion, receiveTransaction, sendableSteps }: CollabModule) => {
  class DummyServer {
    readonly states: Array<EditorState>
    steps: ReadonlyArray<Step> = []
    clientIDs: ReadonlyArray<number | string> = []
    readonly delayed: Array<number> = []

    constructor(doc?: Node, n = 2) {
      this.states = Array.from({ length: n }, () =>
        EditorState.create({ schema, plugins: [history(), collab()], ...(doc && { doc }) })
      )
    }

    sync(n: number) {
      const state = defined(this.states[n]),
        version = getVersion(state)
      if (version !== this.steps.length)
        this.states[n] = state.apply(
          receiveTransaction(state, this.steps.slice(version), this.clientIDs.slice(version))
        )
    }

    send(n: number) {
      const sendable = sendableSteps(defined(this.states[n]))
      if (sendable?.version !== this.steps.length) return
      this.steps = this.steps.concat(sendable.steps)
      this.clientIDs = this.clientIDs.concat(sendable.steps.map(() => sendable.clientID))
    }

    broadcast(n: number) {
      if (this.delayed.includes(n)) return
      this.sync(n)
      this.send(n)
      this.states.forEach((_, i) => i !== n && this.sync(i))
    }

    update(n: number, f: (state: EditorState) => Transaction) {
      this.states[n] = defined(this.states[n]).apply(f(defined(this.states[n])))
      this.broadcast(n)
    }

    type(n: number, text: string, pos?: number) {
      this.update(n, (s) => s.tr.insertText(text, pos ?? s.selection.head))
    }

    undo(n: number) {
      undo(defined(this.states[n]), (tr) => this.update(n, () => tr))
    }

    redo(n: number) {
      redo(defined(this.states[n]), (tr) => this.update(n, () => tr))
    }

    conv(d: Node | string) {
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
    s.update(0, (s) => closeHistory(s.tr))
    s.delay(0, () => {
      s.type(0, " ...")
      s.type(1, " ,,,")
    })
    s.update(0, (s) => closeHistory(s.tr))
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
      s.update(1, (s) => s.tr.delete(2, 5))
    })
    s.conv("DhoA")
    s.undo(0)
    s.undo(0)
    s.conv("ho")
    ist(defined(s.states[0]).selection.head, 3)
  })

  it("handles conflicting steps", () => {
    const s = new DummyServer(doc(p("abcde")))
    s.delay(0, () => {
      s.update(0, (s) => s.tr.delete(3, 4))
      s.type(0, "x")
      s.update(1, (s) => s.tr.delete(2, 5))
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
}

describe("prosemirror-collab", () => {
  suite(collabPackage)
})
describe.runIf(onFacade)("compat/collab", () => {
  suite(compatCollab)
})

// The binding renders the shared fragment in a timeout after the view is made.
const ready = () => new Promise((resolve) => setTimeout(resolve, 20))

describe("y-prosemirror", () => {
  const cleanups: Array<() => void> = []
  afterEach(() => cleanups.splice(0).forEach((clean) => clean()))

  // Editors of one shared fragment, each with its own `Y.Doc`, relaying updates as they happen.
  const editors = (n: number) => {
    const docs = Array.from({ length: n }, () => new Y.Doc())
    docs.forEach((ydoc) =>
      ydoc.on("update", (update: Uint8Array, origin: Y.Doc | string) => {
        if (origin !== "relay") docs.forEach((other) => other !== ydoc && Y.applyUpdate(other, update, "relay"))
      })
    )
    return docs.map((ydoc) => {
      const fragment = ydoc.getXmlFragment("prosemirror")
      const awareness = new Awareness(ydoc)
      const place = document.createElement("div")
      document.body.append(place)
      const view = new EditorView(place, {
        state: EditorState.create({
          schema,
          plugins: [ySyncPlugin(fragment), yCursorPlugin(awareness), yUndoPlugin()]
        })
      })
      cleanups.push(() => {
        view.destroy()
        awareness.destroy()
        ydoc.destroy()
        place.remove()
      })
      return { view, fragment }
    })
  }

  it("converges, and undoes only local changes", async () => {
    const [one, two] = editors(2)
    await ready()
    const a = defined(one).view
    const b = defined(two).view
    a.dispatch(a.state.tr.insertText("hello", 1))
    b.dispatch(b.state.tr.insertText(" world", 6))
    b.dispatch(b.state.tr.addMark(1, 6, defined(schema.marks.strong).create()))
    expect(a.state.doc.toString()).toBe('doc(paragraph(strong("hello"), " world"))')
    expect(b.state.doc.eq(a.state.doc)).toBe(true)
    expect(yUndo(a.state)).toBe(true)
    expect(a.state.doc.textContent).toBe(" world")
    expect(b.state.doc.textContent).toBe(" world")
    expect(yRedo(a.state)).toBe(true)
    expect(b.state.doc.textContent).toBe("hello world")
  })

  it("reads the shared fragment back as the document", async () => {
    const [one] = editors(1)
    await ready()
    const { view, fragment } = defined(one)
    view.dispatch(view.state.tr.insertText("text", 1).split(3))
    expect(yXmlFragmentToProseMirrorRootNode(fragment, schema).eq(view.state.doc)).toBe(true)
  })
})
