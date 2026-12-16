// Ported from prosemirror-flat-list's node-view and clipboard specs (MIT,
// © 2022 ocavue), plus the marker click handler, in a live view.
import { afterEach, describe, expect, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { createListPlugins, flatListCSS } from "@thomasfosterau/effect-richtext/FlatList"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"
import { injectCSSUnsafe } from "@thomasfosterau/effect-richtext/ViewCss"
import { getSome } from "../utils/option.ts"
import { workspace } from "../view/helpers.ts"
import { expectStateToEqual, schema, selectionFor, setupTestingEditor } from "./setup.ts"

const t = setupTestingEditor()

let current = Option.none<EditorView<any, any, any>>()

afterEach(() => {
  Option.map(current, (view) => view.destroy())
  current = Option.none()
})

const mount = (doc: Node<any>): EditorView<any, any, any> => {
  Option.map(current, (view) => view.destroy())
  injectCSSUnsafe(document, flatListCSS)
  const state = EditorState.createUnsafe({
    schema,
    doc,
    selection: selectionFor(doc),
    plugins: createListPlugins({ schema })
  })
  const view = EditorView.makeUnsafe(workspace(), { state })
  current = Option.some(view)
  return view
}

const copy = (view: EditorView<any, any, any>): string =>
  view.serializeForClipboard(view.state.selection.content()).dom.innerHTML

describe("createListNodeView", () => {
  it("keeps the list DOM when an attribute inside the marker changes", async () => {
    const view = mount(t.doc(t.uncheckedTaskList(t.p("A1<a>"))))
    const list = view.dom.querySelector(".prosemirror-flat-list")
    const checkbox = getSome(Option.fromNullishOr(list?.querySelector<HTMLElement>(".list-marker input")))

    checkbox.style.setProperty("caret-color", "transparent")
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(list?.isConnected).toBe(true)
  })

  it("redraws the list when its attributes change", () => {
    const view = mount(t.doc(t.uncheckedTaskList(t.p("A1<a>"))))
    const list = view.dom.querySelector(".prosemirror-flat-list")

    view.dispatchUnsafe(view.state.tr.setNodeAttributeUnsafe(0, "checked", true))

    expect(list?.isConnected).toBe(false)
    expect(view.dom.querySelector(".list-marker input")?.hasAttribute("checked")).toBe(true)
  })
})

describe("createListEventPlugin", () => {
  it("toggles a task when its checkbox is clicked", () => {
    const view = mount(t.doc(t.uncheckedTaskList(t.p("A1<a>"))))
    const checkbox = getSome(Option.fromNullishOr(view.dom.querySelector<HTMLElement>(".list-marker input")))
    checkbox.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view.state.doc.toJSON()).toEqual(t.doc(t.checkedTaskList(t.p("A1"))).toJSON())
  })

  it("expands and collapses a toggle list when its marker is clicked", () => {
    const view = mount(t.doc(t.collapsedToggleList(t.p("A1<a>"), t.p("A2"))))
    const marker = getSome(Option.fromNullishOr(view.dom.querySelector<HTMLElement>(".list-marker")))
    marker.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
    expect(view.state.doc.toJSON()).toEqual(t.doc(t.expandedToggleList(t.p("A1"), t.p("A2"))).toJSON())
  })
})

describe("Clipboard", () => {
  it("can paste some deeply nested list nodes", () => {
    let view = mount(
      t.doc(
        t.bulletList(
          t.p("A1"),
          t.bulletList(t.p("B1"), t.bulletList(t.p("C1"), t.bulletList(t.p("<a>D1")), t.bulletList(t.p("D2<b>"))))
        )
      )
    )

    const html = copy(view)
    expect(html).toBe(
      `<ul data-pm-slice="2 2 []"><li class="prosemirror-flat-list" data-list-kind="bullet"><p>D1</p></li><li class="prosemirror-flat-list" data-list-kind="bullet"><p>D2</p></li></ul>`
    )

    view = mount(t.doc(t.p("<a>")))
    view.pasteHTML(html)
    expectStateToEqual(view.state, t.doc(t.bulletList(t.p("D1")), t.bulletList(t.p("D2"))))
  })

  it("can paste the text from a deeply nested list", () => {
    let view = mount(
      t.doc(
        t.bulletList(
          t.p("A1"),
          t.bulletList(t.p("B1"), t.bulletList(t.p("C1"), t.bulletList(t.p("<a>D1<b>")), t.bulletList(t.p("D2"))))
        )
      )
    )

    const html = copy(view)
    expect(html).toBe(`<p data-pm-slice="1 1 []">D1</p>`)

    view = mount(t.doc(t.p("<a>")))
    view.pasteHTML(html)
    expectStateToEqual(view.state, t.doc(t.p("D1")))
  })

  it("can keep the checkbox state when pasting into a bullet list", () => {
    let view = mount(
      t.doc(
        t.bulletList(t.p("Bullet 1")),
        t.checkedTaskList(t.p("<a>Task 1")),
        t.uncheckedTaskList(t.p("Task 2<b>")),
        t.bulletList(t.p("Bullet 2"))
      )
    )
    const html = copy(view)

    view = mount(t.doc(t.bulletList(t.p("Bullet 1")), t.bulletList(t.p("Bullet 2")), t.bulletList(t.p("<a>"))))
    view.pasteHTML(html)
    expectStateToEqual(
      view.state,
      t.doc(
        t.bulletList(t.p("Bullet 1")),
        t.bulletList(t.p("Bullet 2")),
        t.checkedTaskList(t.p("Task 1")),
        t.uncheckedTaskList(t.p("Task 2"))
      )
    )
  })

  it("can keep the checkbox state when pasting into a sub bullet list", () => {
    let view = mount(
      t.doc(
        t.bulletList(t.p("Bullet 1")),
        t.checkedTaskList(t.p("<a>Task 1")),
        t.uncheckedTaskList(t.p("Task 2<b>")),
        t.bulletList(t.p("Bullet 2"))
      )
    )
    const html = copy(view)

    view = mount(t.doc(t.bulletList(t.p("Bullet 1"), t.bulletList(t.p("Sub Bullet 1")), t.bulletList(t.p("<a>")))))
    view.pasteHTML(html)
    expectStateToEqual(
      view.state,
      t.doc(
        t.bulletList(
          t.p("Bullet 1"),
          t.bulletList(t.p("Sub Bullet 1")),
          t.checkedTaskList(t.p("Task 1")),
          t.uncheckedTaskList(t.p("Task 2"))
        )
      )
    )
  })
})
