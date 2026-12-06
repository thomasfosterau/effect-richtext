<script lang="ts">
  import type { NodeViewProps } from "@thomasfosterau/effect-richtext/Svelte"

  const { node, selected }: NodeViewProps = $props()
</script>

<img src={node.attrs.src} alt="" class:chosen={selected} />
