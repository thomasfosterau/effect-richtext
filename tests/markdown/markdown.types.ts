// Compile-time assertions for the Markdown parser and serializer's
// `x` / `xUnsafe` pairs. `vp run check` type-checks this file; it is never
// executed.
import type * as Effect from "effect/Effect"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  type MarkdownError,
  MarkdownParser,
  schema
} from "@thomasfosterau/effect-richtext/Markdown"
import type { ModelError, Node } from "@thomasfosterau/effect-richtext/Model"

declare const doc: Node

export const parsed: Effect.Effect<Node, MarkdownError | ModelError> = defaultMarkdownParser.parse("x")
export const serialized: Effect.Effect<string, MarkdownError> = defaultMarkdownSerializer.serialize(doc)
export const serializedUnsafe: string = defaultMarkdownSerializer.serializeUnsafe(doc)

// @ts-expect-error serialize returns an Effect, not a string
export const notAString: string = defaultMarkdownSerializer.serialize(doc)

// A rule is given the syntax tree node of its type, and names the schema's types.
export const withRule = new MarkdownParser(schema, {
  heading: { block: "heading", getAttrs: ({ depth }) => ({ level: depth }) }
})
// @ts-expect-error the schema has no such node
export const unknownNode = new MarkdownParser(schema, { heading: { block: "headline" } })
export const unknownAttr = new MarkdownParser(schema, {
  // @ts-expect-error a paragraph has no depth
  paragraph: { block: "paragraph", getAttrs: ({ depth }) => ({ level: depth }) }
})
