// Compile-time assertions for defineTable. Never executed: `vp run check`
// type-checks this file, and each `@ts-expect-error` asserts that the
// statement below it must not compile.
import type * as Effect from "effect/Effect"
import {
  createEditorUnsafe,
  defineBasicExtension,
  type ExtensionCommands,
  type ExtensionNodes,
  union
} from "@thomasfosterau/effect-richtext/Extensions"
import type { Role } from "@thomasfosterau/effect-richtext/Model"
import { defineTable, type InsertTableOptions } from "@thomasfosterau/effect-richtext/Tables"
import type { Equals, Expect } from "../utils/types.ts"

const table = defineTable()

type _nodes = Expect<Equals<keyof ExtensionNodes<typeof table>, "table" | "table_row" | "table_cell" | "table_header">>
type _insert = Expect<Equals<ExtensionCommands<typeof table>["insertTable"], [size: InsertTableOptions]>>
type _merge = Expect<Equals<ExtensionCommands<typeof table>["mergeCells"], []>>

const editor = createEditorUnsafe(union(defineBasicExtension(), table))
type _run = Expect<Equals<ReturnType<typeof editor.commands.addRowAfter>, Effect.Effect<boolean>>>
// @ts-expect-error insertTable needs a size
void editor.commands.insertTable()

// `tableRole` specs play the table roles at the type level too.
type _rows = Expect<Equals<Role.NodesPlaying<typeof editor.schema, typeof Role.tableRow>, "table_row">>
type _cells = Expect<Equals<Role.NodesPlaying<typeof editor.schema, typeof Role.tableCell>, "table_cell">>
