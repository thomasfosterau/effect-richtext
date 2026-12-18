---
"@thomasfosterau/effect-richtext": minor
---

Add `/Embed`: transclusion nodes (another document, or one block of it by its block id) and link card nodes (a URL as a preview card). The host resolves them through the `EmbedResolver` service. `resolveEmbeds` resolves a document's embeds and those of the content they show, refusing transclusions that would show a document inside itself (`TransclusionCycle`) or nest too deep, and `checkTransclusion` refuses such a reference before it is saved. `embedSerializer`, `embedsToHTML` and `resolveToHTML` render the resolved content and previews, or a fallback link that parses back to the node. `EmbedView` shows a placeholder while it resolves. `embedToMarkdown` writes embeds as links, and `defineEmbeds` adds the nodes and view to an editor. Link card URLs and preview images follow the URL policy.
