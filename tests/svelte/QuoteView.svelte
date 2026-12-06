<script lang="ts">
  import type { NodeViewProps } from "@thomasfosterau/effect-richtext/Svelte"

  const { node, content }: NodeViewProps = $props()
</script>

<figure>
  <figcaption contenteditable="false">{node.childCount}</figcaption>
  <div class="content" {@attach content}></div>
</figure>
