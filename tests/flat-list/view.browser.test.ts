// Ported from prosemirror-flat-list's node-view and clipboard specs (MIT,
// © 2022 ocavue), plus the marker click handler, in a live view.
import { afterEach, describe, expect, it } from "@effect/vitest"
import * as Option from "effect/Option"
import {
  createListPlugins,
  createSafariInputMethodWorkaroundPlugin,
  flatListCSS
} from "@thomasfosterau/effect-richtext/FlatList"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, type Plugin } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import { injectCSSUnsafe } from "@thomasfosterau/effect-richtext/ViewCss"
import { getSome } from "../utils/option.ts"
import { createImeSpanPlugin } from "../../src/flat-list/safari.ts"
import { safari } from "../../src/view/browser.ts"
import { findTextNode, flush, workspace } from "../view/helpers.ts"
import { expectStateToEqual, schema, selectionFor, setupTestingEditor } from "./setup.ts"

const testingEditor = setupTestingEditor()

let current = Option.none<EditorView<any, any, any>>()

afterEach(() => {
  Option.map(current, (view) => view.destroy())
  current = Option.none()
})

const mount = (
  doc: Node<any>,
  plugins: ReadonlyArray<Plugin> = createListPlugins({ schema })
): EditorView<any, any, any> => {
  Option.map(current, (view) => view.destroy())
  injectCSSUnsafe(document, flatListCSS)
  const state = EditorState.createUnsafe({
    schema,
    doc,
    selection: selectionFor(doc),
    plugins
  })
  const view = EditorView.makeUnsafe(workspace(), { state })
  current = Option.some(view)
  return view
}

const copy = (view: EditorView<any, any, any>): string =>
  view.serializeForClipboard(view.state.selection.content()).dom.innerHTML

describe("createListNodeView", () => {
  it("keeps the list DOM when an attribute inside the marker changes", async () => {
    const view = mount(testingEditor.doc(testingEditor.uncheckedTaskList(testingEditor.p("A1<a>"))))
    const list = view.dom.querySelector(".prosemirror-flat-list")
    const checkbox = getSome(Option.fromNullishOr(list?.querySelector<HTMLElement>(".list-marker input")))

    checkbox.style.setProperty("caret-color", "transparent")
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(list?.isConnected).toBe(true)
  })

  it("redraws the list when its attributes change", () => {
    const view = mount(testingEditor.doc(testingEditor.uncheckedTaskList(testingEditor.p("A1<a>"))))
    const list = view.dom.querySelector(".prosemirror-flat-list")

    view.dispatchUnsafe(view.state.tr.setNodeAttributeUnsafe(0, "checked", true))

    expect(list?.isConnected).toBe(false)
    expect(view.dom.querySelector(".list-marker input")?.hasAttribute("checked")).toBe(true)
  })
})

describe("createListEventPlugin", () => {
  it("toggles a task when its checkbox is clicked", () => {
    const view = mount(testingEditor.doc(testingEditor.uncheckedTaskList(testingEditor.p("A1<a>"))))
    const checkbox = getSome(Option.fromNullishOr(view.dom.querySelector<HTMLElement>(".list-marker input")))
    checkbox.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view.state.doc.toJSON()).toEqual(
      testingEditor.doc(testingEditor.checkedTaskList(testingEditor.p("A1"))).toJSON()
    )
  })

  it("expands and collapses a toggle list when its marker is clicked", () => {
    const view = mount(
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A2")))
    )
    const marker = getSome(Option.fromNullishOr(view.dom.querySelector<HTMLElement>(".list-marker")))
    marker.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view.state.doc.toJSON()).toEqual(
      testingEditor.doc(testingEditor.expandedToggleList(testingEditor.p("A1"), testingEditor.p("A2"))).toJSON()
    )
  })
})

describe("Clipboard", () => {
  it("can paste some deeply nested list nodes", () => {
    let view = mount(
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A1"),
          testingEditor.bulletList(
            testingEditor.p("B1"),
            testingEditor.bulletList(
              testingEditor.p("C1"),
              testingEditor.bulletList(testingEditor.p("<a>D1")),
              testingEditor.bulletList(testingEditor.p("D2<b>"))
            )
          )
        )
      )
    )

    const html = copy(view)
    expect(html).toBe(
      `<ul data-pm-slice="2 2 []"><li class="prosemirror-flat-list" data-list-kind="bullet"><p>D1</p></li><li class="prosemirror-flat-list" data-list-kind="bullet"><p>D2</p></li></ul>`
    )

    view = mount(testingEditor.doc(testingEditor.p("<a>")))
    view.pasteHTML(html)
    expectStateToEqual(
      view.state,
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("D1")),
        testingEditor.bulletList(testingEditor.p("D2"))
      )
    )
  })

  it("can paste the text from a deeply nested list", () => {
    let view = mount(
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A1"),
          testingEditor.bulletList(
            testingEditor.p("B1"),
            testingEditor.bulletList(
              testingEditor.p("C1"),
              testingEditor.bulletList(testingEditor.p("<a>D1<b>")),
              testingEditor.bulletList(testingEditor.p("D2"))
            )
          )
        )
      )
    )

    const html = copy(view)
    expect(html).toBe(`<p data-pm-slice="1 1 []">D1</p>`)

    view = mount(testingEditor.doc(testingEditor.p("<a>")))
    view.pasteHTML(html)
    expectStateToEqual(view.state, testingEditor.doc(testingEditor.p("D1")))
  })

  it("can keep the checkbox state when pasting into a bullet list", () => {
    let view = mount(
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("Bullet 1")),
        testingEditor.checkedTaskList(testingEditor.p("<a>Task 1")),
        testingEditor.uncheckedTaskList(testingEditor.p("Task 2<b>")),
        testingEditor.bulletList(testingEditor.p("Bullet 2"))
      )
    )
    const html = copy(view)

    view = mount(
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("Bullet 1")),
        testingEditor.bulletList(testingEditor.p("Bullet 2")),
        testingEditor.bulletList(testingEditor.p("<a>"))
      )
    )
    view.pasteHTML(html)
    expectStateToEqual(
      view.state,
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("Bullet 1")),
        testingEditor.bulletList(testingEditor.p("Bullet 2")),
        testingEditor.checkedTaskList(testingEditor.p("Task 1")),
        testingEditor.uncheckedTaskList(testingEditor.p("Task 2"))
      )
    )
  })

  it("can keep the checkbox state when pasting into a sub bullet list", () => {
    let view = mount(
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("Bullet 1")),
        testingEditor.checkedTaskList(testingEditor.p("<a>Task 1")),
        testingEditor.uncheckedTaskList(testingEditor.p("Task 2<b>")),
        testingEditor.bulletList(testingEditor.p("Bullet 2"))
      )
    )
    const html = copy(view)

    view = mount(
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("Bullet 1"),
          testingEditor.bulletList(testingEditor.p("Sub Bullet 1")),
          testingEditor.bulletList(testingEditor.p("<a>"))
        )
      )
    )
    view.pasteHTML(html)
    expectStateToEqual(
      view.state,
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("Bullet 1"),
          testingEditor.bulletList(testingEditor.p("Sub Bullet 1")),
          testingEditor.checkedTaskList(testingEditor.p("Task 1")),
          testingEditor.uncheckedTaskList(testingEditor.p("Task 2"))
        )
      )
    )
  })
})

describe("createListRenderingPlugin", () => {
  it("keeps a selection read from the DOM out of a collapsed list's hidden content", () => {
    const view = mount(
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A2")))
    )
    view.focus()
    const hidden = getSome(findTextNode(view.dom, "A2"))
    const range = document.createRange()
    range.setStart(hidden, 1)
    range.setEnd(hidden, 1)
    const selection = getSome(Option.fromNullishOr(window.getSelection()))
    selection.removeAllRanges()
    selection.addRange(range)
    flush(view)

    expectStateToEqual(
      view.state,
      testingEditor.doc(testingEditor.collapsedToggleList(testingEditor.p("A1<a>"), testingEditor.p("A2")))
    )
  })
})

const imeSpans = (view: EditorView<any, any, any>) => view.dom.querySelectorAll(".ProseMirror-safari-ime-span").length

const compose = (view: EditorView<any, any, any>, type: "compositionstart" | "compositionend") => {
  view.dom.dispatchEvent(new CompositionEvent(type, { bubbles: true }))
  view.dispatchUnsafe(view.state.tr)
}

describe("createSafariInputMethodWorkaroundPlugin", () => {
  it("puts a span at the cursor while a composition is in progress", () => {
    const view = mount(testingEditor.doc(testingEditor.bulletList(testingEditor.p("<a>"))), [createImeSpanPlugin(true)])
    expect(imeSpans(view)).toBe(0)

    compose(view, "compositionstart")
    expect(imeSpans(view)).toBe(1)

    compose(view, "compositionend")
    expect(imeSpans(view)).toBe(0)
  })

  it("is active only in Safari", () => {
    const view = mount(testingEditor.doc(testingEditor.bulletList(testingEditor.p("<a>"))), [
      createSafariInputMethodWorkaroundPlugin()
    ])
    compose(view, "compositionstart")
    expect(imeSpans(view)).toBe(safari ? 1 : 0)
  })
})
