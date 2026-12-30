// Ported from prosemirror-safari-ime-span (MIT, ocavue).
import { type EditorState, Plugin, PluginKey } from "../State.ts"
import { Decoration, DecorationSet, type EditorView } from "../View.ts"

const imeSpanKey = new PluginKey("safari-ime-span")

const createSpan = (view: EditorView<any, any, any>) => {
  const span = view.dom.ownerDocument.createElement("span")
  span.className = "ProseMirror-safari-ime-span"
  return span
}

/**
 * The Safari workaround plugin, active when `enabled`: while an IME
 * composition is in progress, a widget at the end of a selection within one
 * textblock.
 *
 * @internal
 */
export const createImeSpanPlugin = (enabled: boolean): Plugin => {
  if (!enabled) return new Plugin({ key: imeSpanKey })
  let isComposing = false
  return new Plugin({
    key: imeSpanKey,
    props: {
      decorations: (state: EditorState<any>) => {
        const { $from, $to, to } = state.selection
        if (!isComposing || !$from.sameParent($to)) return DecorationSet.empty
        const widget = Decoration.widget(to, createSpan, { ignoreSelection: true, key: "safari-ime-span" })
        return DecorationSet.create(state.doc, [widget])
      },
      handleDOMEvents: {
        compositionstart: () => {
          isComposing = true
          return false
        },
        compositionend: () => {
          isComposing = false
          return false
        }
      }
    },
    view: () => ({
      update: (view) => {
        // Reading the layout makes Safari lay the span out before the IME acts.
        // oxlint-disable-next-line typescript/no-meaningless-void-operator -- the getter is the side effect
        if (isComposing) void view.dom.offsetHeight
      }
    })
  })
}
