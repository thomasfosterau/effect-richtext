// Tests for @thomasfosterau/effect-richtext/DropCursor (prosemirror-dropcursor has no
// test suite of its own).
import { afterEach, describe, it } from "@effect/vitest"
import { vi } from "vite-plus/test"
import { dropCursor } from "@thomasfosterau/effect-richtext/DropCursor"
import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { doc, hr, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { instanceOf, present } from "../utils/present.ts"
import { tempEditor, workspace } from "./helpers.ts"

const cursors = () => document.querySelectorAll(".test-dropcursor")

const drag = (view: EditorView<any, any, any>, type: string, pos: number, relatedTarget?: EventTarget) => {
  const coords = view.coordsAtPos(pos)
  const event = new DragEvent(type, {
    clientX: coords.left,
    clientY: (coords.top + coords.bottom) / 2,
    bubbles: true,
    cancelable: true,
    relatedTarget: relatedTarget ?? null
  })
  view.dom.dispatchEvent(event)
  return event
}

describe("dropCursor", () => {
  afterEach(() => {
    cursors().forEach((cursor) => cursor.remove())
  })

  it("draws an inline cursor on dragover", () => {
    const view = tempEditor({
      doc: doc(p("hello world")),
      plugins: [dropCursor({ class: "test-dropcursor", color: "red", width: 2 })]
    })
    ist(cursors().length, 0)
    drag(view, "dragover", 3)
    ist(cursors().length, 1)
    const cursor = instanceOf(HTMLElement, cursors()[0])
    ist(cursor.classList.contains("prosemirror-dropcursor-inline"))
    ist(cursor.style.backgroundColor, "red")
    ist(cursor.style.width, "2px")
    const rect = cursor.getBoundingClientRect(),
      coords = view.coordsAtPos(3)
    ist(Math.abs((rect.left + rect.right) / 2 - coords.left) < 1.5)
  })

  it("draws a block cursor between block nodes", () => {
    const view = tempEditor({ doc: doc(p("a"), hr(), hr()), plugins: [dropCursor({ class: "test-dropcursor" })] })
    // The middle of the first horizontal rule resolves to a position between blocks.
    const hrDOM = instanceOf(HTMLElement, view.dom.children[1])
    const rect = hrDOM.getBoundingClientRect()
    view.dom.dispatchEvent(
      new DragEvent("dragover", { clientX: rect.left + 5, clientY: rect.bottom - 1, bubbles: true, cancelable: true })
    )
    const cursor = instanceOf(HTMLElement, cursors()[0])
    ist(cursor)
    ist(cursor.classList.contains("prosemirror-dropcursor-block"))
  })

  it("removes the cursor on dragleave", () => {
    const view = tempEditor({ doc: doc(p("hello")), plugins: [dropCursor({ class: "test-dropcursor" })] })
    drag(view, "dragover", 2)
    ist(cursors().length, 1)
    // Leaving to an element inside the editor keeps the cursor.
    drag(view, "dragleave", 2, present(view.dom.firstChild))
    ist(cursors().length, 1)
    drag(view, "dragleave", 2, document.body)
    ist(cursors().length, 0)
  })

  it("removes the cursor shortly after a drop", () => {
    vi.useFakeTimers()
    try {
      const view = tempEditor({ doc: doc(p("hello")), plugins: [dropCursor({ class: "test-dropcursor" })] })
      drag(view, "dragover", 2)
      ist(cursors().length, 1)
      view.dom.dispatchEvent(new DragEvent("dragend", { bubbles: true }))
      vi.advanceTimersByTime(19)
      ist(cursors().length, 1)
      vi.advanceTimersByTime(1)
      ist(cursors().length, 0)
    } finally {
      vi.useRealTimers()
    }
  })

  it("respects disableDropCursor in node specs", () => {
    const schema = DocSchema.makeUnsafe({
      nodes: { ...nodes, paragraph: { ...nodes.paragraph, disableDropCursor: true } },
      marks
    })
    const node = schema.nodeUnsafe("doc", undefined, [
      schema.nodeUnsafe("paragraph", undefined, [schema.textUnsafe("hello")])
    ])
    const view = EditorView.makeUnsafe(workspace(), {
      state: EditorState.createUnsafe({ doc: node, plugins: [dropCursor({ class: "test-dropcursor" })] })
    })
    try {
      drag(view, "dragover", 2)
      ist(cursors().length, 0)
    } finally {
      view.destroy()
    }
  })

  it("stops listening when the view is destroyed", () => {
    const view = tempEditor({ doc: doc(p("hello")), plugins: [dropCursor({ class: "test-dropcursor" })] })
    drag(view, "dragover", 2)
    ist(cursors().length, 1)
    const coords = view.coordsAtPos(3),
      dom = view.dom
    view.destroy()
    ist(cursors().length, 0)
    dom.dispatchEvent(new DragEvent("dragover", { clientX: coords.left, clientY: coords.top + 1, bubbles: true }))
    ist(cursors().length, 0)
  })
})
