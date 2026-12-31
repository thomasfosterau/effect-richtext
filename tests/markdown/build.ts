// Ported from prosemirror-markdown/test/build.ts (MIT, Marijn Haverbeke and others)
import { schema } from "@thomasfosterau/effect-richtext/Markdown"
import { builders } from "@thomasfosterau/effect-richtext/TestBuilder"

const buildersResult = builders(schema, {
  p: { nodeType: "paragraph" },
  h1: { nodeType: "heading", level: 1 },
  h2: { nodeType: "heading", level: 2 },
  hr: { nodeType: "horizontal_rule" },
  li: { nodeType: "list_item" },
  ol: { nodeType: "ordered_list" },
  ol3: { nodeType: "ordered_list", order: 3 },
  ul: { nodeType: "bullet_list" },
  pre: { nodeType: "code_block" },
  a: { markType: "link", href: "foo" },
  br: { nodeType: "hard_break" },
  img: { nodeType: "image", src: "img.png", alt: "x" }
})

export const doc = buildersResult.doc
const paragraph = buildersResult.p
export { paragraph as p }
export const h1 = buildersResult.h1
export const h2 = buildersResult.h2
export const hr = buildersResult.hr
export const li = buildersResult.li
export const ol = buildersResult.ol
export const ol3 = buildersResult.ol3
export const ul = buildersResult.ul
export const pre = buildersResult.pre
export const blockquote = buildersResult.blockquote
export const br = buildersResult.br
export const img = buildersResult.img
const anchor = buildersResult.a
export { anchor as a }
export const link = buildersResult.link
export const em = buildersResult.em
export const strong = buildersResult.strong
export const code = buildersResult.code
