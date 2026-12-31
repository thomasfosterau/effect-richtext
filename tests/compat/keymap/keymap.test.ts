// Ported from prosemirror-keymap/test/test-keymap.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../../utils/ist.ts, mocha describe/it -> @effect/vitest; type-only imports
// marked as such) and dprint formatting.
import { describe, it } from "@effect/vitest"
import { keymap } from "@thomasfosterau/effect-richtext/compat/keymap"
import type { Plugin } from "@thomasfosterau/effect-richtext/compat/state"
import { type Command } from "@thomasfosterau/effect-richtext/compat/state"
import ist from "../../utils/ist.ts"

const fakeView = { state: {}, dispatch: () => {} }

function dispatch(map: Plugin, key: string, props?: { [name: string]: any }) {
  const event: any = {}
  if (props) Object.assign(event, props)
  event.key = key
  // SAFETY: a keymap's key handler; the keymaps under test only dispatch, which `fakeView` provides.
  const handleKeyDown = map.props.handleKeyDown as any
  handleKeyDown(fakeView, event)
}

function counter() {
  const result = Object.assign(
    () => {
      result.count++
      return true
    },
    { count: 0 }
  )
  // SAFETY: a function that returns `true` is a command.
  return result as Command & { count: number }
}

describe("keymap", () => {
  it("calls the correct handler", () => {
    const firstCallback = counter(),
      secondCallback = counter()
    dispatch(keymap({ KeyA: firstCallback, KeyB: secondCallback }), "KeyA")
    ist(firstCallback.count, 1)
    ist(secondCallback.count, 0)
  })

  it("distinguishes between modifiers", () => {
    const callback = counter(),
      c_s = counter(),
      s_c_s = counter(),
      a_s = counter()
    const map = keymap({ Space: callback, "Control-Space": c_s, "s-c-Space": s_c_s, "alt-Space": a_s })
    dispatch(map, " ", { ctrlKey: true })
    dispatch(map, " ", { ctrlKey: true, shiftKey: true })
    ist(callback.count, 0)
    ist(c_s.count, 1)
    ist(s_c_s.count, 1)
    ist(a_s.count, 0)
  })

  it("passes the state, dispatch, and view", () => {
    dispatch(
      keymap({
        X: (state, dispatch, view) => {
          ist(state, fakeView.state)
          ist(dispatch, fakeView.dispatch)
          ist(view, fakeView)
          return true
        }
      }),
      "X"
    )
  })

  it("tries both shifted key and base with shift modifier", () => {
    const percent = counter(),
      shift5 = counter()
    dispatch(keymap({ "Ctrl-%": percent }), "%", { shiftKey: true, ctrlKey: true, keyCode: 53 })
    ist(percent.count, 1)
    dispatch(keymap({ "Ctrl-Shift-5": shift5 }), "%", { shiftKey: true, ctrlKey: true, keyCode: 53 })
    ist(shift5.count, 1)
  })

  it("tries keyCode when modifier active", () => {
    const count = counter()
    dispatch(keymap({ "Shift-Alt-3": count }), "×", { shiftKey: true, altKey: true, keyCode: 51 })
    ist(count.count, 1)
  })

  it("tries keyCode for non-ASCII characters", () => {
    const count = counter()
    dispatch(keymap({ "Mod-s": count }), "ы", { ctrlKey: true, keyCode: 83 })
    ist(count.count, 1)
  })
})
