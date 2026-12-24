<script lang="ts">
  import * as Effect from "effect/Effect"
  import * as Option from "effect/Option"
  import type { Editor } from "@thomasfosterau/effect-richtext/Svelte"
  import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

  const { editor, shared }: { editor: Editor<any>; shared: Yjs.SharedDocument } = $props()
  const view = $derived(editor.view)

  $effect(() => {
    if (Option.isNone(view)) return
    // Runs until the view goes, or another document comes.
    const disconnect = Effect.runCallback(
      Effect.scoped(Effect.andThen(Yjs.connect(view.value, shared), Effect.never))
    )
    return () => disconnect()
  })
</script>

<span class="undo">{Yjs.undoDepth(editor.state)}</span>
<div class="host" {@attach editor.attach}></div>
