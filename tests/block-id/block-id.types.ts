// Compile-time assertions for the attribute `withBlockIds` adds. `vp run check`
// type-checks this file; it is never executed.
import type * as Schema from "effect/Schema"
import { expectTypeOf } from "vite-plus/test"
import * as BlockId from "@thomasfosterau/effect-richtext/BlockId"
import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"

type MaybeId = Schema.NullOr<typeof Schema.String>["Type"]

const schema = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }))
expectTypeOf(schema.nodes.paragraph.createUnsafe().attrs.id).toEqualTypeOf<MaybeId>()
expectTypeOf(schema.nodes.heading.createUnsafe().attrs.id).toEqualTypeOf<MaybeId>()
expectTypeOf(schema.nodes.heading.createUnsafe().attrs.level).toEqualTypeOf<number>()
// @ts-expect-error inline nodes get no id
void schema.nodes.image.createUnsafe({ src: "a" }).attrs.id

const named = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }, { attribute: "blockId", types: ["heading"] }))
expectTypeOf(named.nodes.heading.createUnsafe().attrs.blockId).toEqualTypeOf<MaybeId>()
// @ts-expect-error only the listed types get an id
void named.nodes.paragraph.createUnsafe().attrs.blockId
