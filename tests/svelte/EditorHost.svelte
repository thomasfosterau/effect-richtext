<script lang="ts">
  import { isMarkActive } from "@thomasfosterau/effect-richtext/Reactive"
  import type { Editor } from "@thomasfosterau/effect-richtext/Svelte"

  const { editor }: { editor: Editor<any> } = $props()
  const bold = $derived(isMarkActive(editor.state, "strong"))
</script>

<span class="bold">{bold}</span>
<span class="size">{editor.state.doc.content.size}</span>
<span class="mounted">{editor.view._tag}</span>
<div class="host" {@attach editor.attach}></div>
