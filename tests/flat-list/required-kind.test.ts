import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import {
  createDedentListCommand,
  createIndentListCommand,
  createSplitListCommand
} from "@thomasfosterau/effect-richtext/FlatList"
import type { Node, NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import { type Command, EditorState, NodeSelection, Selection } from "@thomasfosterau/effect-richtext/State"
import { markdown, requiredKindSchema, selectionFor } from "./setup.ts"

// Runs `command` on `doc` with `selection`, returning whether it applied
// and the document it leaves.
const resultOf = (
  command: Command,
  doc: Node<any>,
  selection: Selection<any>
): Effect.Effect<readonly [boolean, NodeJSON]> =>
  Effect.gen(function* () {
    let state = EditorState.createUnsafe({ doc, selection: Selection.fromJSONUnsafe(doc, selection.toJSON()) })
    const applied = yield* command(state, (tr) =>
      Effect.sync(() => {
        state = state.applyUnsafe(tr)
      })
    )

    return [applied, state.doc.toJSON()] as const
  })

// What `command` does to `doc` in `requiredKindSchema` and in the default
// schema, for a test to compare.
const results = (
  command: Command,
  doc: Node<any>,
  selection: Selection<any> = selectionFor(doc)
): Effect.Effect<readonly [readonly [boolean, NodeJSON], readonly [boolean, NodeJSON]]> =>
  Effect.all(
    [
      resultOf(command, requiredKindSchema.nodeFromJSONUnsafe(doc.toJSON()), selection),
      resultOf(command, doc, selection)
    ],
    { concurrency: 1 }
  )

const nested = markdown`
  1. A
     1. B<a>
        1. C
     2. D
`

describe("a list spec whose kind has no default", () => {
  it.effect.each([
    {
      name: "indents into the list node before",
      command: createIndentListCommand(),
      doc: markdown`
        1. A1
        2. A<a>2
      `
    },
    {
      name: "indents into the list node before in strict mode",
      command: createIndentListCommand({ strict: true }),
      doc: markdown`
        - A1
        - A<a>2
      `
    },
    {
      name: "indents into a new list node",
      command: createIndentListCommand(),
      doc: markdown`
        1. A<a>1
        2. A2
      `
    },
    {
      name: "dedents, appending the trailing siblings to the lifted item",
      command: createDedentListCommand(),
      doc: markdown`
        1. A1
           1. B<a>1
           2. B2
      `
    },
    {
      name: "dedents, wrapping the trailing siblings in a new list node",
      command: createDedentListCommand(),
      doc: markdown`
        1. A1
           1. B1

           2. B2<a>

           3. B3<b>

              B3

              B3
      `
    },
    {
      name: "dedents, keeping the trailing siblings in a hidden wrapper",
      command: createDedentListCommand(),
      doc: nested
    },
    { name: "dedents in strict mode", command: createDedentListCommand({ strict: true }), doc: nested }
  ])("$name", ({ command, doc }) =>
    Effect.gen(function* () {
      const [required, defaulted] = yield* results(command, doc)
      assert.deepStrictEqual(required, defaulted)
      assert.isTrue(required[0])
    })
  )

  it.effect("splits a list node for a block node selection", () =>
    Effect.gen(function* () {
      const doc = markdown`
1. ***
      `
      const [required, defaulted] = yield* results(createSplitListCommand(), doc, NodeSelection.createUnsafe(doc, 1))
      assert.deepStrictEqual(required, defaulted)
      assert.isTrue(required[0])
    })
  )
})
