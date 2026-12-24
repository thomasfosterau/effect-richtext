// Compile-time assertions for `/EffectMarkdown`: its documents are
// `effect/ui/html`'s. `vp run check` type-checks this file; it is never executed.
import type * as Markdown from "effect/ui/html/Markdown"
import * as EffectMarkdown from "@thomasfosterau/effect-richtext/EffectMarkdown"
import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"

declare const theirs: Markdown.DocumentEncoded
declare const ours: EffectMarkdown.DocumentEncoded

export const read: EffectMarkdown.DocumentEncoded = theirs
export const written: Markdown.DocumentEncoded = ours

export const known = EffectMarkdown.codec(gfmSchema, { islands: { Note: { node: "blockquote" } } })
// @ts-expect-error -- the schema has no such node
export const unknown = EffectMarkdown.codec(gfmSchema, { islands: { Note: { node: "note" } } })
