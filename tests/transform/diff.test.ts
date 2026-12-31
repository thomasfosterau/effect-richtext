import { assert, describe, it } from "@effect/vitest"
import { DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import {
  a,
  blockquote,
  builders,
  code,
  doc,
  em,
  eq,
  h1,
  h2,
  img,
  li,
  p,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import { diff, type DiffOptions, type Step, type StepJSON, Transform } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"

const apply = (start: Node<any>, steps: ReadonlyArray<Step<any>>) =>
  steps.reduce((tr, step) => tr.stepUnsafe(step), new Transform(start))

const testDiff = (start: Node<any>, end: Node<any>, expected: ReadonlyArray<StepJSON>, options?: DiffOptions) => {
  const steps = diff(start, end, options)
  ist(apply(start, steps).doc, end, eq)
  assert.deepStrictEqual(
    steps.map((step) => step.toJSON()),
    expected
  )
}

const testRanges = (steps: ReadonlyArray<Step<any>>, expected: ReadonlyArray<readonly [number, number]>) =>
  assert.deepStrictEqual<unknown>(
    steps.map((step) => step.toJSON()).map(({ from, to }) => [from, to]),
    expected
  )

const replaced = (from: number, to: number, text: string): StepJSON => ({
  stepType: "replace",
  from,
  to,
  slice: { content: [{ type: "text", text }] }
})

const link = (href: string) => ({ type: "link", attrs: { href, title: null } })

describe("diff", () => {
  it("finds nothing between equal documents", () => {
    testDiff(doc(p("a", em("b")), h1("c")), doc(p("a", em("b")), h1("c")), [])
  })

  it("replaces separate characters", () => {
    testDiff(doc(p("one two three")), doc(p("one twa three!")), [replaced(7, 8, "a"), replaced(14, 14, "!")])
  })

  it("replaces whole words", () => {
    testDiff(
      doc(p("one two three"), p("four")),
      doc(p("one twa three"), p("fours")),
      [replaced(5, 8, "twa"), replaced(16, 20, "fours")],
      { granularity: "word" }
    )
  })

  it("finds a word whose characters have different marks", () => {
    const steps = diff(doc(p("a ", em("wo"), "rd")), doc(p("a ", em("wo"), "rk")), { granularity: "word" })
    testRanges(steps, [[3, 7]])
  })

  it("keeps surrogate pairs whole", () => {
    testDiff(doc(p("a\u{1F600}b")), doc(p("a\u{1F601}b")), [replaced(2, 4, "\u{1F601}")])
  })

  it("adds and removes marks where only they differ", () => {
    testDiff(doc(p("a", em("bc"), "d")), doc(p("a", em("b"), strong("cd"))), [
      { stepType: "removeMark", mark: { type: "em" }, from: 3, to: 4 },
      { stepType: "addMark", mark: { type: "strong" }, from: 3, to: 5 }
    ])
  })

  it("removes a mark before adding the one it excludes", () => {
    const start = doc(p(a({ href: "x" }, "one"), code("two")))
    testDiff(start, doc(p(a({ href: "y" }, "one"), em("two"))), [
      { stepType: "removeMark", mark: link("x"), from: 1, to: 4 },
      { stepType: "removeMark", mark: { type: "code" }, from: 4, to: 7 },
      { stepType: "addMark", mark: link("y"), from: 1, to: 4 },
      { stepType: "addMark", mark: { type: "em" }, from: 4, to: 7 }
    ])
  })

  it("sets attributes on a node that keeps its content", () => {
    testDiff(doc(h1("one"), p("two")), doc(h2("one"), p("two")), [
      { stepType: "attr", pos: 0, attr: "level", value: 2 }
    ])
  })

  it("replaces a leaf node that differs", () => {
    const steps = diff(doc(p("a", img({ src: "x" }), "b")), doc(p("a", img({ src: "y" }), "b")))
    testRanges(steps, [[2, 3]])
  })

  it("keeps the steps on either side of a node whose type changes", () => {
    const start = doc(p("one"), p("two"), p("six"))
    const end = doc(p("xne"), h1("two"), p("sax"))
    const steps = diff(start, end)
    ist(apply(start, steps).doc, end, eq)
    testRanges(steps, [
      [1, 2],
      [5, 10],
      [12, 13]
    ])
  })

  it("joins steps that would leave a document its schema refuses", () => {
    // Neither removing the second item nor adding a paragraph to it is valid first.
    const start = doc(ul(li(p("one")), li(p("two"))))
    const end = doc(ul(li(p("one"), p("two"))), blockquote(p("three")))
    ist(apply(start, diff(start, end)).doc, end, eq)
  })

  it("sets the attributes of the top node", () => {
    const buildersResult = builders(
      DocSchema.makeUnsafe({
        nodes: { doc: { content: "text*", attrs: { title: { default: "" } } }, text: {} }
      })
    )
    testDiff(buildersResult.doc({ title: "a" }, "x"), buildersResult.doc({ title: "b" }, "x"), [
      { stepType: "docAttr", attr: "title", value: "b" }
    ])
  })

  it("keeps the order of marks of one type", () => {
    const commented = DocSchema.makeUnsafe({
      nodes: { doc: { content: "text*" }, text: {} },
      marks: { comment: { attrs: { id: {} }, excludes: "" } }
    })
    const node = (...ids: ReadonlyArray<string>) =>
      commented.nodeFromJSONUnsafe({
        type: "doc",
        content: [{ type: "text", text: "x", marks: ids.map((id) => ({ type: "comment", attrs: { id } })) }]
      })
    const start = node("a", "c")
    const end = node("b", "a")
    assert.isTrue(apply(start, diff(start, end)).doc.eq(end))
  })

  it("replaces everything between the ends past the size it was given", () => {
    const steps = diff(doc(p("a1b2c3d")), doc(p("aXbYcZd")), { maxDiffSize: 2 })
    testRanges(steps, [[2, 7]])
  })
})
