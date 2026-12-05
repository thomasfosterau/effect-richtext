// Compile-time assertions for `DocJSONSchema`'s types. Never executed:
// `vp run check` type-checks this file, and every `@ts-expect-error`
// directive asserts that the statement below it must NOT compile.
import * as Schema from "effect/Schema"
import {
  Content,
  DocJSONSchema,
  DocSchema,
  type NodeJSON,
  NodeJSONSchemaOf,
  type TypedDocJSON,
  type TypedNodeJSON
} from "@thomasfosterau/effect-richtext/Model"
import type { Equals, Expect } from "../utils/types.ts"

const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    paragraph: { content: Content.zeroOrMore("text"), group: "block" },
    figure: { group: "block", attrs: { src: Schema.String, width: { schema: Schema.Int, default: 100 } } },
    text: {}
  },
  marks: { em: {}, link: { attrs: { href: Schema.String } } }
})
type Sc = typeof schema

type Mark = { readonly type: "em" } | { readonly type: "link"; readonly attrs: { readonly href: string } }
type Text = { readonly type: "text"; readonly text: string; readonly marks?: ReadonlyArray<Mark> }

type _text = Expect<Equals<TypedNodeJSON<Sc, "text">, Text>>
type _paragraph = Expect<
  Equals<
    TypedNodeJSON<Sc, "paragraph">,
    { readonly type: "paragraph"; readonly content?: ReadonlyArray<Text>; readonly marks?: ReadonlyArray<Mark> }
  >
>
type _figureAttrs = Expect<
  Equals<TypedNodeJSON<Sc, "figure">["attrs"], { readonly src: string; readonly width?: number }>
>
type _docChildren = Expect<
  Equals<NonNullable<TypedDocJSON<Sc>["content"]>[number], TypedNodeJSON<Sc, "paragraph"> | TypedNodeJSON<Sc, "figure">>
>

const DocJSON = DocJSONSchema(schema)
type _codec = Expect<Equals<typeof DocJSON, Schema.Codec<TypedDocJSON<Sc>, NodeJSON>>>
type _node = Expect<
  Equals<ReturnType<typeof NodeJSONSchemaOf<Sc, "figure">>, Schema.Codec<TypedNodeJSON<Sc, "figure">, NodeJSON>>
>

// @ts-expect-error: `nope` is not a node type of the schema.
NodeJSONSchemaOf(schema, "nope")

// @ts-expect-error: a figure needs its `src`.
const _missingSrc: TypedNodeJSON<Sc, "figure"> = { type: "figure", attrs: {} }

// A schema with unknown names falls back to the untyped JSON.
type _untyped = Expect<Equals<TypedNodeJSON<DocSchema>, NodeJSON>>
