// Step cases recorded from the TypeScript core, for native ports to replay:
// each holds a document, a step, the result (document or failure), the
// step's map and the mapping of every position with both associations.
import type { AnySchema, Node, NodeJSON } from "../../../src/Model.ts"
import { Slice } from "../../../src/Model.ts"
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  canJoin,
  canSplit,
  findWrapping,
  liftTarget,
  RemoveMarkStep,
  ReplaceStep,
  type Step,
  StepResult,
  Transform
} from "../../../src/Transform.ts"
import * as Option from "effect/Option"

export interface StepCase {
  readonly name: string
  readonly doc: NodeJSON
  readonly step: unknown
  /** The document after the step, or why it failed. */
  readonly result: { readonly doc: NodeJSON } | { readonly failed: string }
  /** The step map's ranges: `[start, oldSize, newSize]` triples. */
  readonly map: ReadonlyArray<number>
  /** For every position `p` of `doc`: `[p mapped with assoc -1, its delInfo, p mapped with assoc 1, its delInfo]`. */
  readonly mappings: ReadonlyArray<readonly [number, number, number, number]>
  /** The inverted step, for steps that apply and whose inversion is a plain step. */
  readonly inverted?: unknown
}

// A small deterministic generator (mulberry32), so fixtures are stable.
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

type Rand = () => number
const int = (rand: Rand, n: number) => Math.floor(rand() * n)
const pick = <A>(rand: Rand, items: ReadonlyArray<A>): A => items[int(rand, items.length)]

const words = ["alpha", "beta", "gamma", "delta", "é", "ok", "x", "naïve", "two words"]

// fallow-ignore-next-line complexity -- a fixture generator: one branch per kind of random node or step
function inline(rand: Rand, allowMarks: boolean): Array<NodeJSON> {
  const out: Array<NodeJSON> = []
  const count = int(rand, 4)
  for (let i = 0; i < count; i++) {
    const roll = rand()
    if (roll < 0.1) out.push({ type: "hard_break" })
    else if (roll < 0.17) out.push({ type: "note_link", attrs: { noteId: "n" + int(rand, 9), label: "note" } })
    else if (roll < 0.22) out.push({ type: "image", attrs: { src: "a.png", alt: null, title: null } })
    else {
      const marks = allowMarks
        ? [
            ...(rand() < 0.3 ? [{ type: "link", attrs: { href: "https://e.x/" + int(rand, 3), title: null } }] : []),
            ...(rand() < 0.3 ? [{ type: "em" }] : []),
            ...(rand() < 0.3 ? [{ type: "strong" }] : [])
          ]
        : []
      out.push({ type: "text", text: pick(rand, words), ...(marks.length ? { marks } : {}) })
    }
  }
  // Single 👍 stays whole: cuts never fall inside it (no lone surrogates).
  if (rand() < 0.05) out.push({ type: "text", text: "👍" })
  return out
}

// fallow-ignore-next-line complexity -- a fixture generator: one branch per kind of random node or step
function block(rand: Rand, depth: number): NodeJSON {
  const roll = depth > 2 ? rand() * 0.55 : rand()
  if (roll < 0.35) return { type: "paragraph", content: inline(rand, true) }
  if (roll < 0.45) return { type: "heading", attrs: { level: 1 + int(rand, 3) }, content: inline(rand, true) }
  if (roll < 0.5) return { type: "code_block", content: rand() < 0.7 ? [{ type: "text", text: "let x = 1" }] : [] }
  if (roll < 0.55) return { type: "horizontal_rule" }
  if (roll < 0.7) return { type: "blockquote", content: blocks(rand, depth + 1, 1) }
  const items = Array.from({ length: 1 + int(rand, 3) }, () => ({
    type: "list_item",
    content: [{ type: "paragraph", content: inline(rand, true) }, ...blocks(rand, depth + 1, 0).slice(0, 1)]
  }))
  return roll < 0.85
    ? { type: "bullet_list", content: items }
    : { type: "ordered_list", attrs: { order: 1 + int(rand, 3) }, content: items }
}

function blocks(rand: Rand, depth: number, min: number): Array<NodeJSON> {
  return Array.from({ length: min + int(rand, 3) }, () => block(rand, depth))
}

const randomDoc = (schema: AnySchema, rand: Rand): Node =>
  schema.nodeFromJSONUnsafe({ type: "doc", content: blocks(rand, 0, 1) })

// fallow-ignore-next-line complexity -- a fixture generator: one branch per kind of random node or step
function record(name: string, doc: Node, step: Step): StepCase {
  // A model error thrown by `apply` counts as a failure, as `Transform.maybeStep` treats it.
  let result: StepResult
  try {
    result = step.apply(doc)
  } catch (error) {
    result = StepResult.fail(String((error as { message?: unknown }).message ?? error))
  }
  const map = step.getMap()
  const mappings: Array<readonly [number, number, number, number]> = []
  for (let pos = 0; pos <= doc.content.size; pos++) {
    const back = map.mapResult(pos, -1)
    const forward = map.mapResult(pos, 1)
    mappings.push([back.pos, back.delInfo, forward.pos, forward.delInfo])
  }
  const after = result.doc
  let inverted: unknown
  if (Option.isSome(after) && (step instanceof ReplaceStep || step.toJSON().stepType === "replaceAround")) {
    inverted = step.invert(doc).toJSON()
  }
  return {
    name,
    doc: doc.toJSON(),
    step: step.toJSON(),
    result: Option.match(after, {
      onNone: () => ({ failed: Option.getOrElse(result.failed, () => "failed") }),
      onSome: (next) => ({ doc: next.toJSON() })
    }),
    map: map.ranges,
    mappings,
    ...(inverted === undefined ? {} : { inverted })
  }
}

// Positions inside textblocks, where most edits happen.
function textPositions(doc: Node): Array<number> {
  const found: Array<number> = []
  doc.descendants((node, pos) => {
    if (node.isTextblock) for (let i = 0; i <= node.content.size; i++) found.push(pos + 1 + i)
    return !node.isTextblock
  })
  return found
}

// Edits made through `Transform`, so each step is one the core itself would make.
function transformEdits(schema: AnySchema, doc: Node, rand: Rand): Array<Transform> {
  const size = doc.content.size
  const texts = textPositions(doc)
  const at = () => (texts.length ? pick(rand, texts) : 0)
  const range = () => {
    const a = at(),
      b = at()
    return [Math.min(a, b), Math.max(a, b)] as const
  }
  const edits: Array<(tr: Transform) => void> = [
    (tr) => tr.insertUnsafe(at(), schema.textUnsafe(pick(rand, words))),
    (tr) => {
      const [a, b] = range()
      if (a < b) tr.deleteUnsafe(a, b)
    },
    (tr) => {
      const [a, b] = range()
      if (a < b) tr.addMark(a, b, schema.marks.strong.createUnsafe())
    },
    (tr) => {
      const [a, b] = range()
      if (a < b) tr.removeMark(a, b, schema.marks.em)
    },
    (tr) => {
      const [a, b] = range()
      if (a < b) tr.addMark(a, b, schema.marks.link.createUnsafe({ href: "https://new" }))
    },
    (tr) => {
      const pos = at()
      if (canSplit(doc, pos)) tr.splitUnsafe(pos)
    },
    (tr) => {
      const pos = int(rand, size + 1)
      if (canJoin(doc, pos)) tr.joinUnsafe(pos)
    },
    (tr) => {
      const [a, b] = range()
      Option.map(doc.resolveUnsafe(a).blockRange(doc.resolveUnsafe(b)), (blockRange) =>
        Option.map(findWrapping(blockRange, schema.nodes.blockquote), (wrappers) => tr.wrapUnsafe(blockRange, wrappers))
      )
    },
    (tr) => {
      const [a, b] = range()
      Option.map(doc.resolveUnsafe(a).blockRange(doc.resolveUnsafe(b)), (blockRange) =>
        Option.map(liftTarget(blockRange), (target) => tr.liftUnsafe(blockRange, target))
      )
    },
    (tr) => {
      const [a, b] = range()
      tr.setBlockTypeUnsafe(a, b, schema.nodes.heading, { level: 2 })
    },
    (tr) => {
      const [a, b] = range()
      const other = randomDoc(schema, rand)
      const texts2 = textPositions(other)
      if (!texts2.length) return
      const x = pick(rand, texts2),
        y = pick(rand, texts2)
      tr.replaceUnsafe(a, b, other.sliceUnsafe(Math.min(x, y), Math.max(x, y)))
    }
  ]
  const tr = new Transform(doc)
  try {
    pick(rand, edits)(tr)
  } catch {
    return []
  }
  return [tr]
}

// fallow-ignore-next-line complexity -- a fixture generator: one branch per kind of random node or step
export function stepCases(schema: AnySchema): Record<string, ReadonlyArray<StepCase>> {
  const rand = random(20261210)
  const transform: Array<StepCase> = []
  const raw: Array<StepCase> = []
  const nodeSteps: Array<StepCase> = []
  for (let i = 0; transform.length < 300 && i < 3000; i++) {
    const doc = randomDoc(schema, rand)
    for (const tr of transformEdits(schema, doc, rand)) {
      let current = doc
      tr.steps.forEach((step, n) => {
        transform.push(record(`transform-${i}-${n}`, current, step))
        current = tr.docs[n + 1] ?? tr.doc
      })
    }
  }
  // Arbitrary replace steps, many of which fail.
  for (let i = 0; raw.length < 200; i++) {
    const doc = randomDoc(schema, rand)
    const other = randomDoc(schema, rand)
    const a = int(rand, doc.content.size + 1),
      b = int(rand, doc.content.size + 1)
    const x = int(rand, other.content.size + 1),
      y = int(rand, other.content.size + 1)
    let slice: Slice
    try {
      slice = rand() < 0.2 ? Slice.empty : other.sliceUnsafe(Math.min(x, y), Math.max(x, y))
    } catch {
      continue
    }
    raw.push(record(`raw-${i}`, doc, new ReplaceStep(Math.min(a, b), Math.max(a, b), slice)))
  }
  // Mark, node-mark and attribute steps at arbitrary positions.
  for (let i = 0; nodeSteps.length < 100; i++) {
    const doc = randomDoc(schema, rand)
    const a = int(rand, doc.content.size + 1),
      b = int(rand, doc.content.size + 1)
    const steps: Array<Step> = [
      new AddMarkStep(Math.min(a, b), Math.max(a, b), schema.marks.em.createUnsafe()),
      new RemoveMarkStep(Math.min(a, b), Math.max(a, b), schema.marks.strong.createUnsafe()),
      new AddNodeMarkStep(Math.min(a, doc.content.size - 1), schema.marks.link.createUnsafe({ href: "x" })),
      new AttrStep(Math.min(a, doc.content.size - 1), "level", 3)
    ]
    nodeSteps.push(record(`node-${i}`, doc, pick(rand, steps)))
  }
  return { transform: transform.filter(wellFormed), raw: raw.filter(wellFormed), marks: nodeSteps.filter(wellFormed) }
}

// Positions count UTF-16 units, so a step can split an emoji's surrogate
// pair. JavaScript keeps the lone halves; Swift's and Kotlin's strings can't
// hold them, so those cases are left out. JSON.stringify escapes lone
// surrogates, and only them.
const wellFormed = (stepCase: StepCase): boolean => !/\\ud[89a-f]/i.test(JSON.stringify(stepCase))
