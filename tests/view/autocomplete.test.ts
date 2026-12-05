import { describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { autocomplete, charTrigger, getQuery, type MenuKey } from "@thomasfosterau/effect-richtext/Autocomplete"
import { doc, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import type { EditorView } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { tempEditor } from "./helpers.ts"

const keyDown = (view: EditorView<any, any, any>, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
  view.dom.dispatchEvent(event)
  return event
}

describe("autocomplete view", () => {
  it("decorates the open query", () => {
    const view = tempEditor({
      doc: doc(p("hi @jo<a>")),
      plugins: [autocomplete({ triggers: [charTrigger("mention", "@")] })]
    })
    const found = view.dom.querySelectorAll(".autocomplete-query")
    ist(found.length, 1)
    ist(found[0].textContent, "@jo")
    ist(found[0].getAttribute("data-trigger"), "mention")
  })

  it("hands menu keys to the UI while a query is open", () => {
    const keys: Array<MenuKey> = []
    const view = tempEditor({
      doc: doc(p("@jo<a>")),
      plugins: [
        autocomplete({
          triggers: [charTrigger("mention", "@")],
          onKey: ({ key, query }) => {
            ist(query.text, "jo")
            keys.push(key)
            return key !== "Tab"
          }
        })
      ]
    })
    ist(keyDown(view, "ArrowDown").defaultPrevented)
    ist(keyDown(view, "Enter").defaultPrevented)
    ist(!keyDown(view, "Tab").defaultPrevented)
    ist(!keyDown(view, "a").defaultPrevented)
    ist(keys.join(","), "ArrowDown,Enter,Tab")
  })

  it("closes the query on an unhandled Escape", () => {
    const view = tempEditor({
      doc: doc(p("@jo<a>")),
      plugins: [autocomplete({ triggers: [charTrigger("mention", "@")] })]
    })
    ist(!keyDown(view, "Enter").defaultPrevented)
    ist(keyDown(view, "Escape").defaultPrevented)
    ist(Option.isNone(getQuery(view.state)))
    ist(view.dom.querySelectorAll(".autocomplete-query").length, 0)
    ist(!keyDown(view, "Escape").defaultPrevented)
  })
})
