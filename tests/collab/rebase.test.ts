// Ported from prosemirror-collab/test/test-rebase.ts (MIT, Marijn Haverbeke and others)
import { describe, it } from "@effect/vitest"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { rebaseSteps } from "../../src/collab/collab.ts"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { blockquote, doc, em, eq, li, p, schema, ul } from "@thomasfosterau/effect-richtext/TestBuilder"
import { Transform } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"

type Edit = (tr: Transform<any>) => Transform<any>

const tagOf = (doc: any, name: number | string): number => doc.tag[name]

function runRebase(transforms: ReadonlyArray<Transform<any>>, expected: any) {
  const start: any = transforms[0].before,
    full = new Transform<any>(start)
  transforms.forEach((transform) => {
    const rebased = new Transform<any>(transform.doc)
    const from = transform.steps.length + full.steps.length
    rebaseSteps(
      transform.steps.map((step, index) => ({ step, inverted: step.invert(transform.docs[index]), origin: transform })),
      full.steps,
      rebased
    )
    rebased.steps.slice(from).forEach((step) => full.stepUnsafe(step))
  })

  ist(full.doc, expected, eq)

  Record.keys(start.tag).forEach((tag) => {
    const mapped = full.mapping.mapResult(tagOf(start, tag))
    ist(mapped.deleted ? undefined : mapped.pos, tagOf(expected, tag))
  })
}

const permute = <T>(array: ReadonlyArray<T>): ReadonlyArray<ReadonlyArray<T>> =>
  array.length < 2
    ? [array]
    : array.flatMap((item, index) =>
        permute(array.filter((_, innerIndex) => innerIndex !== index)).map((others) => [item].concat(others))
      )

// The edits, made concurrently to `start`, in the order given; then the result.
const rebase = (start: Node<any>, ...args: [...clients: Array<Edit>, expected: Node<any>]) => {
  const expected = args[args.length - 1]
  runRebase(
    clientsOf(args).map((edit) => edit(new Transform<any>(start))),
    expected
  )
}

// As `rebase`, in every order.
const rebaseAll = (start: Node<any>, ...args: [...clients: Array<Edit>, expected: Node<any>]) =>
  permute(clientsOf(args)).forEach((clients) =>
    runRebase(
      clients.map((edit) => edit(new Transform<any>(start))),
      args[args.length - 1]
    )
  )

const clientsOf = (args: ReadonlyArray<Edit | Node<any>>): ReadonlyArray<Edit> =>
  args.filter((arg): arg is Edit => Predicate.isFunction(arg))

const type = (tr: Transform<any>, pos: number, text: string) => tr.replaceWithUnsafe(pos, pos, schema.textUnsafe(text))

const wrap = (tr: Transform<any>, pos: number, name: "blockquote") => {
  const $pos = tr.doc.resolveUnsafe(pos)
  return tr.wrapUnsafe(getSome($pos.blockRange($pos)), [{ type: schema.nodes[name] }])
}

describe("rebaseSteps", () => {
  it("supports concurrent typing", () => {
    rebaseAll(
      doc(p("h<1>ell<2>o")),
      (tr) => type(tr, 2, "X"),
      (tr) => type(tr, 5, "Y"),
      doc(p("hX<1>ellY<2>o"))
    )
  })

  it("support multiple concurrently typed chars", () => {
    rebaseAll(
      doc(p("h<1>ell<2>o")),
      (tr) => type(type(type(tr, 2, "X"), 3, "Y"), 4, "Z"),
      (tr) => type(type(tr, 5, "U"), 6, "V"),
      doc(p("hXYZ<1>ellUV<2>o"))
    )
  })

  it("supports three concurrent typers", () => {
    rebaseAll(
      doc(p("h<1>ell<2>o th<3>ere")),
      (tr) => type(tr, 2, "X"),
      (tr) => type(tr, 5, "Y"),
      (tr) => type(tr, 9, "Z"),
      doc(p("hX<1>ellY<2>o thZ<3>ere"))
    )
  })

  it("handles wrapping of changed blocks", () => {
    rebaseAll(
      doc(p("<1>hell<2>o<3>")),
      (tr) => type(tr, 5, "X"),
      (tr) => wrap(tr, 1, "blockquote"),
      doc(blockquote(p("<1>hellX<2>o<3>")))
    )
  })

  it("handles insertions in deleted content", () => {
    rebaseAll(
      doc(p("hello<1> wo<2>rld<3>!")),
      (tr) => tr.deleteUnsafe(6, 12),
      (tr) => type(tr, 9, "X"),
      doc(p("hello<3>!"))
    )
  })

  it("allows deleting the same content twice", () => {
    rebase(
      doc(p("hello<1> wo<2>rld<3>!")),
      (tr) => tr.deleteUnsafe(6, 12),
      (tr) => tr.deleteUnsafe(6, 12),
      doc(p("hello<3>!"))
    )
  })

  it("isn't confused by joining a block that's being edited", () => {
    rebaseAll(
      doc(ul(li(p("one")), "<1>", li(p("tw<2>o")))),
      (tr) => type(tr, 12, "A"),
      (tr) => tr.joinUnsafe(8),
      doc(ul(li(p("one"), p("twA<2>o"))))
    )
  })

  it("supports typing concurrently with marking", () => {
    rebase(
      doc(p("hello <1>wo<2>rld<3>")),
      (tr) => tr.addMark(7, 12, schema.marks.em.createUnsafe()),
      (tr) => type(tr, 9, "_"),
      doc(p("hello <1>", em("wo"), "_<2>", em("rld<3>")))
    )
  })

  it("doesn't unmark marks added concurrently", () => {
    rebase(
      doc(p(em("<1>hello"), " world<2>")),
      (tr) => tr.addMark(1, 12, schema.marks.em.createUnsafe()),
      (tr) => tr.removeMark(1, 12, schema.marks.em.createUnsafe()),
      doc(p("<1>hello", em(" world<2>")))
    )
  })

  it("doesn't mark concurrently unmarked text", () => {
    rebase(
      doc(p("<1>hello ", em("world<2>"))),
      (tr) => tr.removeMark(1, 12, schema.marks.em.createUnsafe()),
      (tr) => tr.addMark(1, 12, schema.marks.em.createUnsafe()),
      doc(p(em("<1>hello "), "world<2>"))
    )
  })

  it("deletes inserts in replaced context", () => {
    rebase(
      doc(p("b<before>efore"), blockquote(ul(li(p("o<1>ne")), li(p("t<2>wo")), li(p("thr<3>ee")))), p("a<after>fter")),
      (tr) =>
        tr.replaceUnsafe(tagOf(tr.doc, 1), tagOf(tr.doc, 3), doc(p("a"), blockquote(p("b")), p("c")).sliceUnsafe(2, 9)),
      (tr) => type(tr, tagOf(tr.doc, 2), "ayay"),
      doc(p("b<before>efore"), blockquote(ul(li(p("o"), blockquote(p("b")), p("<3>ee")))), p("a<after>fter"))
    )
  })

  it("maps through inserts", () => {
    rebaseAll(
      doc(p("X<1>X<2>X")),
      (tr) => type(tr, 2, "hello"),
      (tr) => type(tr, 3, "goodbye").deleteUnsafe(4, 7),
      doc(p("Xhello<1>Xgbye<2>X"))
    )
  })

  it("handle concurrent removal of blocks", () => {
    rebase(
      doc(p("a"), "<1>", p("b"), "<2>", p("c")),
      (tr) => tr.deleteUnsafe(tagOf(tr.doc, 1), tagOf(tr.doc, 2)),
      (tr) => tr.deleteUnsafe(tagOf(tr.doc, 1), tagOf(tr.doc, 2)),
      doc(p("a"), "<2>", p("c"))
    )
  })

  it("discards edits in removed blocks", () => {
    rebaseAll(
      doc(p("a"), "<1>", p("b<2>"), "<3>", p("c")),
      (tr) => tr.deleteUnsafe(tagOf(tr.doc, 1), tagOf(tr.doc, 3)),
      (tr) => type(tr, tagOf(tr.doc, 2), "ay"),
      doc(p("a"), "<3>", p("c"))
    )
  })

  it("preserves double block inserts", () => {
    rebase(
      doc(p("a"), "<1>", p("b")),
      (tr) => tr.replaceWithUnsafe(3, 3, schema.nodes.paragraph.createUnsafe()),
      (tr) => tr.replaceWithUnsafe(3, 3, schema.nodes.paragraph.createUnsafe()),
      doc(p("a"), p(), p(), "<1>", p("b"))
    )
  })
})
