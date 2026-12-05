/**
 * Svelte 5 bindings (needs the optional `svelte` peer, 5.29 or later):
 * an `Editor` that mounts a view with an attachment and reads its
 * state reactively, and node views rendered by Svelte components.
 *
 * ```svelte
 * <script lang="ts">
 *   import { Editor } from "@thomasfosterau/effect-richtext/Svelte"
 *   import { isMarkActive } from "@thomasfosterau/effect-richtext/Reactive"
 *   const editor = Editor.make({ state })
 *   const bold = $derived(isMarkActive(editor.state, "strong"))
 * </script>
 *
 * <div {@attach editor.attach}></div>
 * ```
 *
 * @since 0.5.0
 */
export {
  /** @since 0.5.0 */
  Editor,
  /** @since 0.5.0 */
  type EditorOptions,
  /** @since 0.5.0 */
  type EditorProps
} from "./svelte/editor.ts"
export {
  /** @since 0.5.0 */
  nodeView,
  /** @since 0.5.0 */
  type NodeViewOptions,
  /** @since 0.5.0 */
  type NodeViewProps
} from "./svelte/nodeview.ts"
