// The step fixtures' format (native/fixtures/steps), shared by the recorder
// and the test that replays the fixtures.
import * as Option from "effect/Option"
import type * as Types from "effect/Types"
import type { Node, NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import type { Step, StepJSON, StepResult } from "@thomasfosterau/effect-richtext/Transform"

/** A position mapped through a step's map, with the flags that are set. */
export interface MappedPosition {
  readonly pos: number
  readonly assoc: -1 | 1
  readonly to: number
  readonly deleted?: true
  readonly deletedBefore?: true
  readonly deletedAfter?: true
  readonly deletedAcross?: true
}

/** How applying a step ended: the new document, or the failure's message. */
export type Outcome = { readonly doc: Node } | { readonly failed: string }

/**
 * One step applied to one document. `map` is the step map as flat
 * `[start, oldSize, newSize]` triples; `positions` maps every position
 * of the document, both ways, when the step applies.
 */
export interface StepCase {
  readonly doc: NodeJSON
  readonly step: StepJSON
  readonly map: ReadonlyArray<number>
  readonly result: { readonly doc: NodeJSON } | { readonly failed: string }
  readonly positions?: ReadonlyArray<MappedPosition>
}

const flags = ["deleted", "deletedBefore", "deletedAfter", "deletedAcross"] as const

const mapped = (step: Step, pos: number, assoc: -1 | 1): MappedPosition => {
  const result = step.getMap().mapResult(pos, assoc)
  const out: Types.Mutable<MappedPosition> = { pos, assoc, to: result.pos }
  flags.forEach((flag) => {
    if (result[flag]) out[flag] = true
  })
  return out
}

/** The fixture case for applying `step` to `doc`. */
export const stepCase = (step: Step, doc: Node, outcome: Outcome): StepCase => {
  const map: Array<number> = []
  step
    .getMap()
    .forEach((oldStart, oldEnd, newStart, newEnd) => map.push(oldStart, oldEnd - oldStart, newEnd - newStart))
  const base = { doc: doc.toJSON(), step: step.toJSON(), map }
  if ("failed" in outcome) return { ...base, result: { failed: outcome.failed } }
  const positions = Array.from({ length: doc.content.size + 1 }, (_, pos) => [
    mapped(step, pos, -1),
    mapped(step, pos, 1)
  ])
  return { ...base, result: { doc: outcome.doc.toJSON() }, positions: positions.flat() }
}

/** How a `StepResult` ended. */
export const outcomeOf = (result: StepResult): Outcome =>
  Option.match(result.doc, {
    onSome: (doc): Outcome => ({ doc }),
    onNone: () => ({ failed: Option.getOrElse(result.failed, () => "") })
  })
