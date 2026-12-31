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
  let product = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  product = (product + Math.imul(product ^ (product >>> 7), 61 | product)) ^ product
  return ((product ^ (product >>> 14)) >>> 0) / 4294967296
}

it("applies random steps", () => {
  const next = random(20261210)
  const int = (max: number) => Math.floor(next() * (max + 1))
  const range = (size: number): [number, number] => {
    const firstIntValue = int(size),
      secondIntValue = int(size)
    return firstIntValue <= secondIntValue ? [firstIntValue, secondIntValue] : [secondIntValue, firstIntValue]
  }
  const mark = () => schema.markUnsafe(next() < 0.5 ? "em" : "strong")
  const makers: ReadonlyArray<(d: Node) => Step> = [
    (node) => {
      const [from, to] = range(node.content.size)
      const [first, second] = range(node.content.size)
      return new ReplaceStep(from, to, node.sliceUnsafe(first, second), next() < 0.2)
    },
    (node) => {
      const [from, to] = range(node.content.size)
      const [gapFrom, gapTo] = range(to - from).map((xValue) => xValue + from)
      const [first, second] = range(node.content.size)
      const slice = node.sliceUnsafe(first, second)
      return new ReplaceAroundStep(from, to, gapFrom, gapTo, slice, int(slice.size), next() < 0.5)
    },
    (node) => new AddMarkStep(...range(node.content.size), mark()),
    (node) => new RemoveMarkStep(...range(node.content.size), mark()),
    (node) => new AttrStep(int(node.content.size), "level", int(3) + 1)
  ]
  const results = Array.from({ length: 250 }, () => {
    const node = docs[int(docs.length - 1)]
    return applyStep(makers[int(makers.length - 1)](node), node)
  })
  // Most fail: the point is to pin down which.
  expect(results.some((result) => Option.isSome(result.doc))).toBe(true)
})
