// native/fixtures: the golden files every native package is tested against.
// The manifests and documents are written by this file (`vp run
// native:fixtures` runs it with `-u`); the step cases are recorded from the
// transform suites, and replayed here against the core.
import { NodeServices } from "@effect/platform-node"
import { assert, it as effectIt } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import type * as JsonSchema from "effect/JsonSchema"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type * as Types from "effect/Types"
import { describe, it } from "vite-plus/test"
import type { NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import { manifest, renderJSON, type RenderNodeJSON, SchemaManifest } from "@thomasfosterau/effect-richtext/Native"
import { schema as testSchema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { applyStep, Step } from "@thomasfosterau/effect-richtext/Transform"
import { documents, invalid, schema } from "./kitchen-sink.ts"
import { outcomeOf, type StepCase, stepCase } from "./steps.ts"

// Relative to this file for snapshots, and to the root for the file system.
const fixtures = "../../native/fixtures"
const stepsDir = "native/fixtures/steps"

const pretty = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown, { space: 2 }))
type Fixture =
  | SchemaManifest
  | NodeJSON
  | RenderNodeJSON
  | JsonSchema.Document<"draft-2020-12">
  | { readonly reason: string; readonly doc: NodeJSON }
const file = (value: Fixture): string => `${pretty(value)}\n`
const parseCases = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.Unknown)))

const schemas = { "kitchen-sink": schema, "test-builder": testSchema }

// Render JSON with every `roles` key dropped: the stored JSON.
const stripRoles = ({ roles: _roles, content, marks, ...rest }: RenderNodeJSON): NodeJSON => {
  const out: Types.Mutable<NodeJSON> = rest
  if (content) out.content = content.map(stripRoles)
  if (marks) out.marks = marks.map(({ roles: _markRoles, ...mark }) => mark)
  return out
}

describe("native fixtures", () => {
  it.for(Record.toEntries(schemas))("describes the %s schema", async ([name, described], { expect }) => {
    const json = manifest(described)
    expect(Schema.decodeSync(SchemaManifest)(json)).toEqual(json)
    await expect(file(json)).toMatchFileSnapshot(`${fixtures}/schemas/${name}.manifest.json`)
  })

  it("publishes the manifest format as JSON Schema", async ({ expect }) => {
    await expect(file(Schema.toJsonSchemaDocument(SchemaManifest))).toMatchFileSnapshot(
      `${fixtures}/format/manifest.schema.json`
    )
  })

  it.for(Record.toEntries(documents))(
    "writes the %s document and its render JSON",
    async ([name, json], { expect }) => {
      const doc = schema.nodeFromJSONUnsafe(json)
      doc.checkUnsafe()
      // The stored JSON as `toJSON` writes it, with every attribute.
      const stored = doc.toJSON()
      const render = renderJSON(doc)
      expect(stripRoles(render)).toEqual(stored)
      await expect(file(stored)).toMatchFileSnapshot(`${fixtures}/docs/${name}.json`)
      await expect(file(render)).toMatchFileSnapshot(`${fixtures}/docs/${name}.render.json`)
    }
  )

  it.for(Record.toEntries(invalid))("writes the invalid %s document", async ([name, { doc, reason }], { expect }) => {
    expect(() => schema.nodeFromJSONUnsafe(doc).checkUnsafe()).toThrow()
    await expect(file({ reason, doc })).toMatchFileSnapshot(`${fixtures}/docs/invalid/${name}.json`)
  })

  effectIt.effect("replays every recorded step against the core", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const names = (yield* fs.readDirectory(stepsDir)).filter((name) => name.endsWith(".json"))
      assert.includeMembers(names, ["random.json", "trans.json"])
      yield* Effect.forEach(
        names,
        (name) =>
          Effect.map(fs.readFileString(`${stepsDir}/${name}`), (text) =>
            parseCases(text).forEach((entry) => {
              // SAFETY: the recorder writes `StepCase`s; a malformed one fails the comparison.
              // oxlint-disable-next-line typescript/no-unsafe-type-assertion
              const recorded = entry as StepCase
              const doc = testSchema.nodeFromJSONUnsafe(recorded.doc)
              const step = Step.fromJSONUnsafe(testSchema, recorded.step)
              assert.deepStrictEqual(stepCase(step, doc, outcomeOf(applyStep(step, doc))), recorded, name)
            })
          ),
        { concurrency: 1 }
      )
      // The test is the entry point that provides the platform.
      // oxlint-disable-next-line effecttsgo/strict-effect-provide
    }).pipe(Effect.provide(NodeServices.layer))
  )
})
