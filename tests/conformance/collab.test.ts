// prosemirror-collab's own suite (MIT, Marijn Haverbeke and others), run on the
// unmodified package and, where the facade stands in for ProseMirror, on
// compat/collab. Then y-prosemirror, unmodified.
import { afterEach, describe, expect, it } from "@effect/vitest"
import * as compatCollab from "@thomasfosterau/effect-richtext/compat/collab"
import { EditorState as CompatEditorState } from "@thomasfosterau/effect-richtext/compat/state"
import * as Predicate from "effect/Predicate"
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

const sel = (near: number) => (editorState: EditorState) =>
  editorState.tr.setSelection(Selection.near(editorState.doc.resolve(near)))

const suite = ({ collab, getVersion, receiveTransaction, sendableSteps }: CollabModule) => {
  class DummyServer {
    readonly states: Array<EditorState>
    steps: ReadonlyArray<Step> = []
    clientIDs: ReadonlyArray<number | string> = []
    readonly delayed: Array<number> = []

    constructor(doc?: Node, count = 2) {
      this.states = Array.from({ length: count }, () =>
        EditorState.create({ schema, plugins: [history(), collab()], ...(doc && { doc }) })
      )
    }

    sync(count: number) {
      const state = defined(this.states[count]),
        version = getVersion(state)
      if (version !== this.steps.length)
        this.states[count] = state.apply(
          receiveTransaction(state, this.steps.slice(version), this.clientIDs.slice(version))
        )
    }

    send(count: number) {
      const sendable = sendableSteps(defined(this.states[count]))
      if (sendable?.version !== this.steps.length) return
      this.steps = this.steps.concat(sendable.steps)
      this.clientIDs = this.clientIDs.concat(sendable.steps.map(() => sendable.clientID))
    }

    broadcast(count: number) {
      if (this.delayed.includes(count)) return
      this.sync(count)
      this.send(count)
      this.states.forEach((_, index) => index !== count && this.sync(index))
    }

    update(count: number, transform: (state: EditorState) => Transaction) {
      this.states[count] = defined(this.states[count]).apply(transform(defined(this.states[count])))
      this.broadcast(count)
    }

    type(count: number, text: string, pos?: number) {
      this.update(count, (editorState) => editorState.tr.insertText(text, pos ?? editorState.selection.head))
    }

    undo(count: number) {
      undo(defined(this.states[count]), (tr) => this.update(count, () => tr))
    }

    redo(count: number) {
      redo(defined(this.states[count]), (tr) => this.update(count, () => tr))
    }

    conv(data: Node | string) {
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
    dummyServer.update(0, (editorState) => closeHistory(editorState.tr))
    dummyServer.delay(0, () => {
      dummyServer.type(0, " ...")
      dummyServer.type(1, " ,,,")
    })
    dummyServer.update(0, (editorState) => closeHistory(editorState.tr))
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
      dummyServer.update(1, (editorState) => editorState.tr.delete(2, 5))
    })
    dummyServer.conv("DhoA")
    dummyServer.undo(0)
    dummyServer.undo(0)
    dummyServer.conv("ho")
    ist(defined(dummyServer.states[0]).selection.head, 3)
  })

  it("handles conflicting steps", () => {
    const dummyServer = new DummyServer(doc(p("abcde")))
    dummyServer.delay(0, () => {
      dummyServer.update(0, (editorState) => editorState.tr.delete(3, 4))
      dummyServer.type(0, "x")
      dummyServer.update(1, (editorState) => editorState.tr.delete(2, 5))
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
  const editors = (count: number) => {
    const docs = Array.from({ length: count }, () => new Y.Doc())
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
    const firstView = defined(one).view
    const secondView = defined(two).view
    firstView.dispatch(firstView.state.tr.insertText("hello", 1))
    secondView.dispatch(secondView.state.tr.insertText(" world", 6))
    secondView.dispatch(secondView.state.tr.addMark(1, 6, defined(schema.marks.strong).create()))
    expect(firstView.state.doc.toString()).toBe('doc(paragraph(strong("hello"), " world"))')
    expect(secondView.state.doc.eq(firstView.state.doc)).toBe(true)
    expect(yUndo(firstView.state)).toBe(true)
    expect(firstView.state.doc.textContent).toBe(" world")
    expect(secondView.state.doc.textContent).toBe(" world")
    expect(yRedo(firstView.state)).toBe(true)
    expect(secondView.state.doc.textContent).toBe("hello world")
  })

  it("reads the shared fragment back as the document", async () => {
    const [one] = editors(1)
    await ready()
    const { view, fragment } = defined(one)
    view.dispatch(view.state.tr.insertText("text", 1).split(3))
    expect(yXmlFragmentToProseMirrorRootNode(fragment, schema).eq(view.state.doc)).toBe(true)
  })
})
