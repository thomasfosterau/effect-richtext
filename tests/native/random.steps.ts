// Seeded random steps on test-builder documents, most of which fail to
// apply: recorded as native/fixtures/steps/random.json so that native ports
// reject what the core rejects.
import * as Option from "effect/Option"
import { expect, it } from "vite-plus/test"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import {
  blockquote,
  br,
  doc,
  em,
  h1,
  hr,
  img,
  li,
  ol,
  p,
  pre,
  schema,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import {
  AddMarkStep,
  AttrStep,
  RemoveMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  applyStep,
  type Step
} from "@thomasfosterau/effect-richtext/Transform"

const docs: ReadonlyArray<Node> = [
  doc(p("hello ", em("world")), p("second")),
  doc(blockquote(p("quoted"), p("text")), hr(), p("after")),
  doc(ul(li(p("one")), li(p("two"), ol(li(p("nested")))))),
  doc(h1("title"), pre("code\nblock"), p("a", br(), "b", img())),
  doc(p(strong("bold ", em("both")), " plain"))
]

// mulberry32: a small seeded PRNG, so the recorded cases never change.
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

it("applies random steps", () => {
  const next = random(20261210)
  const int = (max: number) => Math.floor(next() * (max + 1))
  const range = (size: number): [number, number] => {
    const a = int(size),
      b = int(size)
    return a <= b ? [a, b] : [b, a]
  }
  const mark = () => schema.markUnsafe(next() < 0.5 ? "em" : "strong")
  const makers: ReadonlyArray<(d: Node) => Step> = [
    (d) => {
      const [from, to] = range(d.content.size)
      const [a, b] = range(d.content.size)
      return new ReplaceStep(from, to, d.sliceUnsafe(a, b), next() < 0.2)
    },
    (d) => {
      const [from, to] = range(d.content.size)
      const [gapFrom, gapTo] = range(to - from).map((x) => x + from)
      const [a, b] = range(d.content.size)
      const slice = d.sliceUnsafe(a, b)
      return new ReplaceAroundStep(from, to, gapFrom, gapTo, slice, int(slice.size), next() < 0.5)
    },
    (d) => new AddMarkStep(...range(d.content.size), mark()),
    (d) => new RemoveMarkStep(...range(d.content.size), mark()),
    (d) => new AttrStep(int(d.content.size), "level", int(3) + 1)
  ]
  const results = Array.from({ length: 250 }, () => {
    const d = docs[int(docs.length - 1)]
    return applyStep(makers[int(makers.length - 1)](d), d)
  })
  // Most fail: the point is to pin down which.
  expect(results.some((result) => Option.isSome(result.doc))).toBe(true)
})
