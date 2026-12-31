// Ported from prosemirror-view/test/webtest-endOfTextblock.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../utils/ist.ts, ./view.js -> ./compat-view.ts, mocha describe/it ->
// @effect/vitest; type-only imports marked as such) and dprint formatting
import { describe, it } from "@effect/vitest"
import { TextSelection } from "@thomasfosterau/effect-richtext/compat/state"
import { a, doc, p, schema } from "@thomasfosterau/effect-richtext/compat/test-builder"
import { Decoration, DecorationSet } from "@thomasfosterau/effect-richtext/compat/view"
import ist from "../utils/ist.ts"
import { tagsOf } from "../utils/tags.ts"
import { tempEditor } from "./compat-view.ts"

describe("EditorView.endOfTextblock", () => {
  it("works at the left side of a textblock", () => {
    const view = tempEditor({ doc: doc(p("a"), p("<a>bcd")) })
    ist(view.endOfTextblock("left"))
    ist(view.endOfTextblock("backward"))
    ist(!view.endOfTextblock("right"))
    ist(!view.endOfTextblock("forward"))
  })

  it("works at the right side of a textblock", () => {
    const view = tempEditor({ doc: doc(p("abc<a>"), p("d")) })
    ist(!view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(view.endOfTextblock("right"))
    ist(view.endOfTextblock("forward"))
  })

  it("works in the middle of a textblock", () => {
    const view = tempEditor({ doc: doc(p("a<a>b")) })
    ist(!view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(!view.endOfTextblock("right"))
    ist(!view.endOfTextblock("forward"))
  })

  it("works at the start of the document", () => {
    const view = tempEditor({ doc: doc(p("<a>bcd")) })
    ist(view.endOfTextblock("left"))
    ist(view.endOfTextblock("backward"))
    ist(!view.endOfTextblock("right"))
    ist(!view.endOfTextblock("forward"))
  })

  it("works at the end of the document", () => {
    const view = tempEditor({ doc: doc(p("abc<a>")) })
    ist(!view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(view.endOfTextblock("right"))
    ist(view.endOfTextblock("forward"))
  })

  it("works for vertical motion in a one-line block", () => {
    const view = tempEditor({ doc: doc(p("abc<a>")) })
    ist(view.endOfTextblock("up"))
    ist(view.endOfTextblock("down"))
  })

  it("works for vertical motion at the end of a wrapped block", () => {
    const view = tempEditor({ doc: doc(p("foo ".repeat(99) + "<a>foo")) })
    ist(!view.endOfTextblock("up"))
    ist(view.endOfTextblock("down"))
  })

  it("works for vertical motion at the start of a wrapped block", () => {
    const view = tempEditor({ doc: doc(p("foo <a>" + "foo ".repeat(99))) })
    ist(view.endOfTextblock("up"))
    ist(!view.endOfTextblock("down"))
  })

  it("works for virtual motion when in a mark", () => {
    const view = tempEditor({
      doc: doc(p(a("fo<a>o "), "foo ".repeat(49), a("fo<b>o "), "foo ".repeat(49), a("fo<c>o")))
    })
    ist(view.endOfTextblock("up"))
    ist(!view.endOfTextblock("down"))
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, tagsOf(view.state.doc).b)))
    ist(!view.endOfTextblock("up"))
    ist(!view.endOfTextblock("down"))
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, tagsOf(view.state.doc).c)))
    ist(!view.endOfTextblock("up"))
    ist(view.endOfTextblock("down"))
  })

  // Bidi functionality only works when the browser has Selection.modify
  // SAFETY: `modify` is missing from some browsers' selections, though the DOM types declare it.
  if (!(getSelection() as any).modify) return

  it("works at the start of an RTL block", () => {
    const view = tempEditor({ doc: doc(p("<a>مرآة")) })
    view.dom.style.direction = "rtl"
    ist(!view.endOfTextblock("left"))
    ist(view.endOfTextblock("backward"))
    ist(view.endOfTextblock("right"))
    ist(!view.endOfTextblock("forward"))
  })

  it("works at the end of an RTL block", () => {
    const view = tempEditor({ doc: doc(p("مرآة<a>")) })
    view.dom.style.direction = "rtl"
    ist(view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(!view.endOfTextblock("right"))
    ist(view.endOfTextblock("forward"))
  })

  it("works inside an RTL block", () => {
    const view = tempEditor({ doc: doc(p("مر<a>آة")) })
    view.dom.style.direction = "rtl"
    ist(!view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(!view.endOfTextblock("right"))
    ist(!view.endOfTextblock("forward"))
  })

  it("works in a bidirectional block", () => {
    const view = tempEditor({ doc: doc(p("proseمرآة<a>")) })
    ist(!view.endOfTextblock("left"))
    ist(!view.endOfTextblock("backward"))
    ist(view.endOfTextblock("forward"))
  })

  it("works in a cursor wrapper", () => {
    const view = tempEditor({ doc: doc(p("foo<a>")) })
    view.dispatch(view.state.tr.setStoredMarks([schema.marks.em.create()]))
    ist(!view.endOfTextblock("backward"))
  })

  it("works after a widget", () => {
    const docResult = doc(p("fo<a>o")),
      element = document.createElement("span")
    element.textContent = "!"
    const view = tempEditor({
      doc: docResult,
      decorations() {
        return DecorationSet.create(docResult, [Decoration.widget(3, element)])
      }
    })
    ist(!view.endOfTextblock("backward"))
  })
})
