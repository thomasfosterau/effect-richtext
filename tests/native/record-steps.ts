// A setup file for the `native-steps` project (NATIVE_FIXTURES=record): it
// records every step the suites apply to a test-builder document, and writes
// them to native/fixtures/steps/<suite>.json after each file.
import { NodeServices } from "@effect/platform-node"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { afterAll, expect } from "vite-plus/test"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import * as Transform from "@thomasfosterau/effect-richtext/Transform"
import { type Outcome, outcomeOf, type StepCase, stepCase } from "./steps.ts"

const toJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown))
const hasMessage = Schema.is(Schema.Struct({ message: Schema.String }))

// By document and step, in the order the suite first applies them.
const cases: Record<string, StepCase> = {}

const record = (step: Transform.Step, doc: Node, outcome: Outcome) => {
  if (doc.type.schema !== schema) return
  const entry = stepCase(step, doc, outcome)
  const key = toJson([entry.doc, entry.step])
  if (!Record.has(cases, key)) cases[key] = entry
}

const stepClasses = Record.values(Transform).filter(
  (value): value is typeof Transform.ReplaceStep =>
    Predicate.isFunction(value) &&
    Predicate.hasProperty(value, "prototype") &&
    value.prototype instanceof Transform.Step
)

// Wraps each step class's `apply`, recording what it returns or throws.
stepClasses.forEach((stepClass) => {
  // Called below with the step it belongs to as `this`.
  // oxlint-disable-next-line typescript/unbound-method
  const apply = stepClass.prototype.apply
  stepClass.prototype.apply = function (this: Transform.ReplaceStep, doc: Node) {
    const result = Result.try(() => apply.call(this, doc))
    if (Result.isFailure(result)) {
      record(this, doc, { failed: hasMessage(result.failure) ? result.failure.message : "" })
      throw result.failure
    }
    record(this, doc, outcomeOf(result.success))
    return result.success
  }
})

// Setup files run once per test file, before it.
const file = expect.getState().testPath ?? ""
const name = file.slice(file.lastIndexOf("/") + 1).replace(/\.(test|steps)\.ts$/, "")

const write = Effect.gen(function* () {
  const lines = Record.values(cases).map((entry) => toJson(entry))
  if (!lines.length) return
  const fs = yield* FileSystem.FileSystem
  yield* fs.writeFileString(`native/fixtures/steps/${name}.json`, `[\n${lines.join(",\n")}\n]\n`)
  // The setup file is the entry point that provides the platform.
  // oxlint-disable-next-line effecttsgo/strict-effect-provide
}).pipe(Effect.provide(NodeServices.layer))

// This setup file is the harness's boundary, where the write runs.
// oxlint-disable-next-line effect/effect-run-in-body
afterAll(() => Effect.runPromise(write))
