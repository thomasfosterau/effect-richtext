// Ported from prosemirror-view/test/webtest-decoration.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import { DocSchema, Fragment, type Node, NodeRange, Slice } from "@thomasfosterau/effect-richtext/Model"
import { blockquote, builders, doc, h1, li, p, schema, ul } from "@thomasfosterau/effect-richtext/TestBuilder"
import {
  liftTarget,
  ReplaceAroundStep,
  ReplaceStep,
  StepMap,
  Transform
} from "@thomasfosterau/effect-richtext/Transform"
import { Decoration, DecorationSet } from "@thomasfosterau/effect-richtext/View"
import ist from "../utils/ist.ts"
import { instanceOf, present } from "../utils/present.ts"
import { getSome } from "../utils/option.ts"

const widget = document.createElement("button")

const encodeStrings = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)))

type DecoSpec =
  | Decoration
  | { pos: number; name?: string; side?: number }
  | {
      from: number
      to: number
      node?: boolean
      attrs?: any
      name?: string
      inclusiveStart?: boolean
      inclusiveEnd?: boolean
    }

function make(decoSpec: DecoSpec) {
  if (decoSpec instanceof Decoration) return decoSpec
  if ("pos" in decoSpec) return Decoration.widget(decoSpec.pos, widget, decoSpec)
  if (decoSpec.node) return Decoration.node(decoSpec.from, decoSpec.to, decoSpec.attrs || {}, decoSpec)
  return Decoration.inline(decoSpec.from, decoSpec.to, decoSpec.attrs || {}, decoSpec)
}

const isNotTransform = (data: DecoSpec | ((tr: Transform) => Transform)): data is DecoSpec =>
  !Predicate.isFunction(data)
const isSpec = (data: DecoSpec | DecoSpec[]): data is DecoSpec => !globalThis.Array.isArray(data)

function build(doc: Node, ...decorations: DecoSpec[]) {
  return DecorationSet.create(doc, decorations.map(make))
}

function str(set: DecorationSet): string {
  if (!set) return "[]"
  const locals = set.local.map((decoration) => decoration.from + "-" + decoration.to)
  const children = Array.chunksOf(set.children, 3).map(
    ([start, , child]) => (Predicate.isNumber(start) ? start : "?") + ": " + str(instanceOf(DecorationSet, child))
  )
  return "[" + locals.concat(children).join(", ") + "]"
}

function findStr(set: DecorationSet) {
  if (!set) return "[]"
  return (
    "[" +
    set
      .find()
      .map((decoration) => `(${decoration.from},${decoration.to})`)
      .join(", ") +
    "]"
  )
}

function arrayStr(arr: readonly any[]) {
  return arr.map((data) => data.from + "-" + data.to).join(", ")
}

function buildMap(doc: Node, ...decorations: (DecoSpec | ((tr: Transform) => Transform))[]) {
  const popResult = decorations.pop()
  if (!Predicate.isFunction(popResult)) return assert.fail("expected a transform function last")
  const oldSet = build(doc, ...decorations.filter(isNotTransform))
  const tr = popResult(new Transform(doc))
  return { set: oldSet.map(tr.mapping, tr.doc), oldSet }
}

function buildAdd(doc: Node, ...decorations: (DecoSpec | DecoSpec[])[]) {
  const toAdd = present(decorations.pop())
  return build(doc, ...decorations.filter(isSpec)).add(
    doc,
    globalThis.Array.isArray(toAdd) ? toAdd.map(make) : [make(toAdd)]
  )
}

function buildRem(doc: Node, ...decorations: (DecoSpec | DecoSpec[])[]) {
  const toAdd = present(decorations.pop())
  return build(doc, ...decorations.filter(isSpec)).remove(
    globalThis.Array.isArray(toAdd) ? toAdd.map(make) : [make(toAdd)]
  )
}

function setStr(doc: Node, set: DecorationSet) {
  return set
    .find()
    .map(({ from }) => {
      return Option.match(doc.nodeAt(from), {
        onNone: () => "X",
        onSome: (node) => (node.isTextNode() && node.text) || ""
      })
    })
    .filter((text) => text)
    .join("-")
}

describe("DecorationSet", () => {
  it("builds up a matching tree", () => {
    const set = build(doc(p("foo"), blockquote(p("bar"))), { from: 2, to: 3 }, { from: 8, to: 9 })
    ist(str(set), "[0: [1-2], 5: [0: [1-2]]]")
  })

  it("does not build nodes when there are no decorations", () => {
    const set = build(doc(p("foo"), blockquote(p("bar"))), { from: 8, to: 9 })
    ist(str(set), "[5: [0: [1-2]]]")
  })

  it("puts decorations between children in local", () => {
    const set = build(doc(p("a"), p("b")), { pos: 3 })
    ist(str(set), "[3-3]")
  })

  it("puts decorations spanning children in local", () => {
    const set = build(doc(p("a"), p("b")), { from: 1, to: 5 })
    ist(str(set), "[1-5]")
  })

  it("puts node decorations in the parent node", () => {
    const set = build(doc(p("a"), p("b")), { from: 3, to: 6, node: true })
    ist(str(set), "[3-6]")
  })

  it("drops empty inline decorations", () => {
    const set = build(doc(p()), { from: 1, to: 1 })
    ist(str(set), "[]")
  })

  describe("find", () => {
    it("finds all when no arguments are given", () => {
      const set = build(doc(p("a"), p("b")), { from: 1, to: 2 }, { pos: 3 })
      ist(arrayStr(set.find()), "3-3, 1-2")
    })

    it("finds only those within the given range", () => {
      const set = build(doc(p("a"), p("b")), { from: 1, to: 2 }, { pos: 1 }, { from: 4, to: 5 })
      ist(arrayStr(set.find(0, 3)), "1-1, 1-2")
    })

    it("finds decorations at the edge of the range", () => {
      const set = build(doc(p("a"), p("b")), { from: 1, to: 2 }, { pos: 3 }, { from: 4, to: 5 })
      ist(arrayStr(set.find(2, 3)), "3-3, 1-2")
    })

    it("returns the correct offset for deeply nested decorations", () => {
      const set = build(doc(blockquote(blockquote(p("a")))), { from: 3, to: 4 })
      ist(arrayStr(set.find()), "3-4")
    })

    it("can filter by predicate", () => {
      const set = build(
        doc(blockquote(blockquote(p("a")))),
        { from: 3, to: 4, name: "X" },
        { from: 3, to: 4, name: "Y" }
      )
      ist(
        set
          .find(undefined, undefined, (item) => item.name == "Y")
          .map((decoration) => decoration.spec.name)
          .join(),
        "Y"
      )
    })
  })

  describe("map", () => {
    it("supports basic mapping", () => {
      const { oldSet, set } = buildMap(doc(p("foo"), p("bar")), { from: 2, to: 3 }, { from: 7, to: 8 }, (tr) =>
        tr.replaceWithUnsafe(4, 4, schema.textUnsafe("!!"))
      )
      ist(str(oldSet), "[0: [1-2], 5: [1-2]]")
      ist(str(set), "[0: [1-2], 7: [1-2]]")
    })

    it("drops deleted decorations", () => {
      const { set } = buildMap(doc(p("foobar")), { from: 2, to: 3 }, (tr) => tr.deleteUnsafe(1, 4))
      ist(str(set), "[]")
    })

    it("can map node decorations", () => {
      const { set } = buildMap(doc(blockquote(p("a"), p("b"))), { from: 4, to: 7, node: true }, (tr) =>
        tr.deleteUnsafe(1, 4)
      )
      ist(str(set), "[0: [0-3]]")
    })

    it("can map inside node decorations", () => {
      const { set } = buildMap(doc(blockquote(p("a"), p("b"))), { from: 4, to: 7, node: true }, (tr) =>
        tr.replaceWithUnsafe(5, 5, schema.textUnsafe("c"))
      )
      ist(str(set), "[0: [3-7]]")
    })

    it("removes partially overwritten node decorations", () => {
      const { set } = buildMap(doc(p("a"), p("b")), { from: 0, to: 3, node: true }, (tr) => tr.deleteUnsafe(2, 4))
      ist(str(set), "[]")
    })

    it("removes exactly overwritten node decorations", () => {
      const { set } = buildMap(doc(p("a"), p("b")), { from: 0, to: 3, node: true }, (tr) =>
        tr.replaceWithUnsafe(0, 3, schema.nodes.horizontal_rule.createUnsafe())
      )
      ist(str(set), "[]")
    })

    it("isn't inclusive by default", () => {
      const { set } = buildMap(doc(p("foo")), { from: 2, to: 3 }, (tr) =>
        tr.replaceWithUnsafe(2, 2, schema.textUnsafe(".")).replaceWithUnsafe(4, 4, schema.textUnsafe("?"))
      )
      ist(str(set), "[0: [2-3]]")
    })

    it("understands unclusiveLeft", () => {
      const { set } = buildMap(doc(p("foo")), { from: 2, to: 3, inclusiveStart: true }, (tr) =>
        tr.replaceWithUnsafe(2, 2, schema.textUnsafe(".")).replaceWithUnsafe(4, 4, schema.textUnsafe("?"))
      )
      ist(str(set), "[0: [1-3]]")
    })

    it("understands unclusiveRight", () => {
      const { set } = buildMap(doc(p("foo")), { from: 2, to: 3, inclusiveEnd: true }, (tr) =>
        tr.replaceWithUnsafe(2, 2, schema.textUnsafe(".")).replaceWithUnsafe(4, 4, schema.textUnsafe("?"))
      )
      ist(str(set), "[0: [2-4]]")
    })

    it("preserves subtrees not touched by mapping", () => {
      const { oldSet, set } = buildMap(
        doc(p("foo"), blockquote(p("bar"), p("baz"))),
        { from: 2, to: 3 },
        { from: 8, to: 9 },
        { from: 13, to: 14 },
        (tr) => tr.deleteUnsafe(8, 9)
      )
      ist(str(set), "[0: [1-2], 5: [4: [1-2]]]")
      ist(set.children[2], oldSet.children[2]) // FIXME sane accessors?
      ist(
        instanceOf(DecorationSet, set.children[5]).children[2],
        instanceOf(DecorationSet, oldSet.children[5]).children[5]
      )
    })

    it("rebuilds when a node is joined", () => {
      const { set } = buildMap(doc(p("foo"), p("bar")), { from: 2, to: 3 }, { from: 7, to: 8 }, (tr) =>
        tr.joinUnsafe(5)
      )
      ist(str(set), "[0: [1-2, 4-5]]")
    })

    it("rebuilds when a node is split", () => {
      const { set } = buildMap(doc(p("foobar")), { from: 2, to: 3 }, { from: 5, to: 6 }, (tr) => tr.splitUnsafe(4))
      ist(str(set), "[0: [1-2], 5: [1-2]]")
    })

    it("correctly rebuilds a deep structure", () => {
      const { oldSet, set } = buildMap(
        doc(blockquote(p("foo")), blockquote(blockquote(p("bar")))),
        { from: 3, to: 4 },
        {
          from: 11,
          to: 12
        },
        (tr) => tr.joinUnsafe(7)
      )
      ist(str(oldSet), "[0: [0: [1-2]], 7: [0: [0: [1-2]]]]")
      ist(str(set), "[0: [0: [1-2], 5: [0: [1-2]]]]")
    })

    it("calls onRemove when dropping decorations", () => {
      const taggedNode = doc(blockquote(p("hello"), p("abc")))
      const set = build(taggedNode, { from: 3, to: 5, name: "a" }, { pos: 10, name: "b" })
      const tr = new Transform(taggedNode).deleteUnsafe(2, 6),
        dropped: string[] = []
      set.map(tr.mapping, tr.doc, { onRemove: (options) => dropped.push(options.name) })
      ist(encodeStrings(dropped), '["a"]')
      const tr2 = new Transform(taggedNode).deleteUnsafe(0, taggedNode.content.size),
        dropped2: string[] = []
      set.map(tr2.mapping, tr2.doc, { onRemove: (options) => dropped2.push(options.name) })
      ist(encodeStrings(Array.sort(dropped2, Order.String)), '["a","b"]')
    })

    it("respects the side option on widgets", () => {
      const taggedNode = doc(p("foo"))
      const set = build(taggedNode, { pos: 3, side: -1, name: "a" }, { pos: 3, name: "b" })
      const tr = new Transform(taggedNode).replaceWithUnsafe(3, 3, schema.textUnsafe("ay"))
      const result = Array.sort(
        set
          .map(tr.mapping, tr.doc)
          .find()
          .map((decoration) => decoration.from + "-" + decoration.spec.name),
        Order.String
      ).join(", ")
      ist(result, "3-a, 5-b")
    })

    it("doesn't doubly map decorations nested in multiple nodes", () => {
      const taggedNode = doc(h1("u"), blockquote(p()))
      const set = build(taggedNode, { pos: 5 })
      const tr = new Transform(taggedNode).replaceWithUnsafe(0, 3, schema.nodeUnsafe("heading", { level: 1 }))
      ist(
        set
          .map(tr.mapping, tr.doc)
          .find()
          .map((decoration) => decoration.from)
          .join(),
        "4"
      )
    })

    it("rebuilds subtrees correctly at an offset", () => {
      const taggedNode = doc(p("foobar"), ul(li(p("abc")), li(p("b"))))
      const set = build(taggedNode, { pos: 18 })
      const tr = new Transform(taggedNode).joinUnsafe(16)
      ist(
        set
          .map(tr.mapping, tr.doc)
          .find()
          .map((decoration) => decoration.from)
          .join(),
        "16"
      )
    })

    it("properly maps decorations after deleted siblings", () => {
      const taggedNode = doc(
        blockquote(blockquote(blockquote(p()), blockquote(p())), blockquote(blockquote(p()), blockquote(p())))
      )
      const set = build(taggedNode, { pos: 14 })
      const tr = new Transform(taggedNode).deleteUnsafe(2, 6).deleteUnsafe(8, 12)
      ist(set.map(tr.mapping, tr.doc).find().length, 0)
    })

    it("can map the content of nodes that moved in the same transaction", () => {
      const taggedNode = doc(ul(li(p("a"))), p("bc"))
      const set = build(taggedNode, { from: 8, to: 10 })
      const tr = new Transform<any>(taggedNode).stepUnsafe(new ReplaceAroundStep(0, 7, 2, 5, Slice.empty, 0, true))
      const mapped = set.map(tr.mapping, tr.doc).find()[0]
      ist(mapped.from, 4)
      ist(mapped.to, 6)
    })

    it("can handle nodes moving up multiple levels", () => {
      const taggedNode = doc(ul(li(p())))
      const set = build(taggedNode, { node: true, from: 2, to: 4 })
      const range = new NodeRange(taggedNode.resolveUnsafe(2), taggedNode.resolveUnsafe(4), 2)
      const tr = new Transform(taggedNode).liftUnsafe(range, getSome(liftTarget(range)))
      const mapped = set.map(tr.mapping, tr.doc).find()
      ist(mapped.length, 1)
      ist(mapped[0].from, 0)
      ist(mapped[0].to, 2)
    })

    it("maps inline decorations through ranges with > 3 elements", () => {
      // We start with a doc with one inline "word" node per word, some of which
      // contain inline decorations
      const mySchema = DocSchema.makeUnsafe({
        nodes: {
          ...schema.spec.nodes,
          word: {
            inline: true,
            content: "text*",
            toDOM() {
              return ["w", 0] as const
            }
          }
        },
        marks: schema.spec.marks
      })
      const buildersResult = builders(mySchema)
      const di = buildersResult.doc(
        buildersResult.blockquote(
          buildersResult.paragraph(
            buildersResult.word("<start>Aaa "),
            buildersResult.word("aaa "),
            buildersResult.word("aaaa "),
            buildersResult.word("aaaaaaaa "),
            buildersResult.word("aa "),
            buildersResult.word("<s1>xxx<e1>a "),
            buildersResult.word("aaaaaaa "),
            buildersResult.word("a "),
            buildersResult.word("aaaaaaa "),
            buildersResult.word("aaaaa "),
            buildersResult.word("<s2>xxx<e2>a "),
            buildersResult.word("aaaa<end>")
          )
        )
      )

      // We're going to transform it to this doc, i.e. replace word nodes with just text content
      const df = buildersResult.doc(
        buildersResult.blockquote(
          buildersResult.paragraph("Aaa aaa aaaa aaaaaaaa aa <s1>xxx<e1>a aaaaaaa a aaaaaaa aaaaa <s2>xxx<e2>a aaaa")
        )
      )

      // We want inline decorations to be preserved, so we'll use a custom step that allows this
      class MyStep extends ReplaceStep {
        ranges: readonly number[]
        constructor(from: number, to: number, slice: Slice, structure: boolean, ranges: readonly number[]) {
          super(from, to, slice, structure)
          this.ranges = ranges
        }
        override getMap() {
          return new StepMap(this.ranges)
        }
        override merge(_other: MyStep) {
          return Option.none()
        }
      }
      const posBeforeFirstWord = di.tag.start - 1
      const ranges = [posBeforeFirstWord, 1, 0] // Remove first word's opening token
      di.resolveUnsafe(di.tag.start)
        .node(2)
        .forEach((node, offset, index) => {
          // Remove closing & opening tokens of middle words
          if (index > 0) {
            ranges.push(posBeforeFirstWord + offset - 1, 1, 0, posBeforeFirstWord + offset, 1, 0)
          }
        })
      ranges.push(di.tag.end, 1, 0) // Remove closing token of last word
      const slice = new Slice(Fragment.from(buildersResult.paragraph(di.textContent)), 0, 0)
      const tr = new Transform<any>(di).stepUnsafe(new MyStep(di.tag.start - 2, di.tag.end + 2, slice, false, ranges))

      const startSet = build(di, { from: di.tag.s1, to: di.tag.e1 }, { from: di.tag.s2, to: di.tag.e2 })
      const expectedSet = build(df, { from: df.tag.s1, to: df.tag.e1 }, { from: df.tag.s2, to: df.tag.e2 })

      // As a sanity check, verify that the transform produces the expected doc,
      // and that individually-mapped decorations give us the expected result
      ist(tr.doc.toString(), df.toString())
      const handMappedSet = DecorationSet.create(
        df,
        startSet.find().map((deco) =>
          make({
            from: tr.mapping.map(deco.from),
            to: tr.mapping.map(deco.to)
          })
        )
      )
      ist(findStr(handMappedSet), findStr(expectedSet))

      // startSet.map should give the same results as the hand mapping, but it doesn't,
      // i.e. this fails:
      const actualSet = startSet.map(tr.mapping, tr.doc)
      ist(findStr(actualSet), findStr(expectedSet))
    })

    it("correctly offsets a deep structure", () => {
      // a structure like a 5 rows 2 cols table
      const row = blockquote(blockquote(p("1111")), blockquote(p("2222")))
      const taggedNode = doc(blockquote(row, row, row, row, row))
      const decorations: DecoSpec[] = []
      let index = 0
      const tr = new Transform(taggedNode)
      taggedNode.descendants((node, pos) => {
        if (node.type.name === "paragraph") {
          if (index++ % 2 === 0) {
            decorations.push({ pos: pos + 1 })
          } else {
            tr.replaceWithUnsafe(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize, -1), p())
          }
        }
      })
      const oldSet = build(taggedNode, ...decorations),
        set = oldSet.map(tr.mapping, tr.doc)

      ist(setStr(tr.doc, set), setStr(taggedNode, oldSet))
    })

    it("doesn't get confused by composite changes", () => {
      const taggedNode = doc(p("x"), p("a"), p("x"), blockquote(p("<a>b<b>")), p("x"))
      const tr = new Transform(taggedNode).deleteUnsafe(14, 17).deleteUnsafe(6, 9).deleteUnsafe(0, 3)
      const deco = DecorationSet.create(taggedNode, [Decoration.inline(taggedNode.tag.a, taggedNode.tag.b, {})])
      const changed = deco.map(tr.mapping, tr.doc)
      ist(
        changed
          .find()
          .map((decoration) => decoration.from + "-" + decoration.to)
          .join(),
        "5-6"
      )
    })
  })

  describe("add", () => {
    it("can add a local decoration", () => {
      ist(str(buildAdd(doc(p("foo"), p("bar")), { pos: 0 }, { pos: 5 })), "[0-0, 5-5]")
    })

    it("can add a decoration in a new child", () => {
      ist(str(buildAdd(doc(p("foo"), p("bar")), { pos: 0 }, { pos: 3 })), "[0-0, 0: [2-2]]")
    })

    it("can add a decoration to an existing child", () => {
      ist(str(buildAdd(doc(p("foo"), p("bar")), { pos: 1 }, { pos: 3 })), "[0: [0-0, 2-2]]")
    })

    it("can add a decoration beyond an existing child", () => {
      ist(str(buildAdd(doc(blockquote(p("foo"))), { pos: 1 }, { pos: 4 })), "[0: [0-0, 0: [2-2]]]")
    })

    it("can add multiple decorations", () => {
      ist(
        str(
          buildAdd(doc(p("foo"), p("bar")), { pos: 1 }, { from: 6, to: 9 }, [
            { from: 1, to: 4 },
            { pos: 7 },
            {
              pos: 8
            }
          ])
        ),
        "[0: [0-0, 0-3], 5: [0-3, 1-1, 2-2]]"
      )
    })
  })

  describe("remove", () => {
    it("can delete a decoration", () => {
      const decoration = make({ pos: 2 })
      ist(str(buildRem(doc(p("foo")), { pos: 1 }, decoration, decoration)), "[0: [0-0]]")
    })

    it("can delete multiple decorations", () => {
      const d1 = make({ pos: 2 }),
        d2 = make({ from: 2, to: 8 })
      ist(
        str(buildRem(doc(p("foo"), p("bar")), { pos: 1 }, { from: 6, to: 7 }, d1, d2, [d1, d2])),
        "[0: [0-0], 5: [0-1]]"
      )
    })

    it("ignores decorations that don't exist", () => {
      ist(str(buildRem(doc(p("foo")), { pos: 5 }, { pos: 2 })), "[5-5]")
    })

    it("compares by both position and type when removing", () => {
      const deco = DecorationSet.create(
        doc(p("one")),
        [
          [1, 2],
          [3, 4]
        ].map(([from, to]) => Decoration.inline(from, to, {}))
      )
      ist(deco.remove([deco.find()[0]]).find().length, 1)
    })
  })
})

describe("removeOverlap", () => {
  it("returns the original array when there is no overlap", () => {
    const decs = [make({ pos: 1 }), make({ from: 1, to: 4 }), make({ from: 1, to: 4 })]
    ist(DecorationSet.removeOverlap(decs), decs)
  })

  it("splits a partially overlapping decoration", () => {
    const decs = [make({ from: 1, to: 2 }), make({ from: 1, to: 4 }), make({ from: 3, to: 4 })]
    ist(arrayStr(DecorationSet.removeOverlap(decs)), "1-2, 1-2, 2-3, 3-4, 3-4")
  })

  it("splits a decoration that spans multiple widgets", () => {
    const decs = [make({ from: 1, to: 5 }), make({ pos: 2 }), make({ pos: 3 })]
    ist(arrayStr(DecorationSet.removeOverlap(decs)), "1-2, 2-2, 2-3, 3-3, 3-5")
  })

  it("correctly splits overlapping inline decorations", () => {
    const decs = [make({ from: 0, to: 6 }), make({ from: 1, to: 4 }), make({ from: 3, to: 5 })]
    ist(arrayStr(DecorationSet.removeOverlap(decs)), "0-1, 1-3, 1-3, 3-4, 3-4, 3-4, 4-5, 4-5, 5-6")
  })
})
