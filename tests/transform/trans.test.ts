// Ported from prosemirror-transform/test/test-trans.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import {
  type Attrs,
  Content,
  DocSchema,
  Fragment,
  type Mark,
  type MarkType,
  type Node,
  type NodeSpec,
  type NodeType,
  Slice
} from "@thomasfosterau/effect-richtext/Model"
import {
  a,
  blockquote,
  br,
  builders,
  code,
  doc,
  em,
  eq,
  h1,
  h2,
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
import { findWrapping, liftTarget, Transform } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"
import { tagsOf } from "../utils/tags.ts"
import { testTransform } from "./trans.ts"
import { getSome } from "../utils/option.ts"
import { present } from "../utils/present.ts"

type Node_ = Node<any>

function tag$(node: Node_, tag: string): Option.Option<number> {
  return Option.fromNullishOr(tagsOf(node)[tag])
}

function tag(node: Node_, tag: string): number {
  return Option.getOrElse(tag$(node, tag), () => assert.fail(`Missing tag ${tag} on ${node.toString()}`))
}

// The position of tag `b`, or of `a` when there is none.
function tagB(node: Node_): number {
  return Option.getOrElse(tag$(node, "b"), () => tag(node, "a"))
}

function addInAddmark(doc: Node_, mark: Mark<any>, expect: Node_) {
  testTransform(new Transform(doc).addMark(tag(doc, "a"), tag(doc, "b"), mark), expect)
}

function rem(doc: Node_, mark: Mark<any>, expect: Node_) {
  testTransform(new Transform(doc).removeMark(tag(doc, "a"), tag(doc, "b"), mark), expect)
}

function remAll(doc: Node_, expect: Node_) {
  testTransform(new Transform(doc).removeMark(tag(doc, "a"), tag(doc, "b")), expect)
}

function ins(doc: Node_, nodes: Node_ | Array<Node_>, expect: Node_) {
  testTransform(new Transform(doc).insertUnsafe(tag(doc, "a"), nodes), expect)
}

function delInDelete(doc: Node_, expect: Node_) {
  testTransform(new Transform(doc).deleteUnsafe(tag(doc, "a"), tag(doc, "b")), expect)
}

function join(doc: Node_, expect: Node_) {
  testTransform(new Transform(doc).joinUnsafe(tag(doc, "a")), expect)
}

function split(
  doc: Node_,
  expect: Node_ | "fail",
  depth?: number,
  typesAfter?: ReadonlyArray<Option.Option<{ readonly type: NodeType<any, any>; readonly attrs?: Attrs }>>
) {
  if (expect == "fail") {
    ist.throws(() => new Transform(doc).splitUnsafe(tag(doc, "a"), depth, typesAfter))
  } else {
    testTransform(new Transform(doc).splitUnsafe(tag(doc, "a"), depth, typesAfter), expect)
  }
}

function lift(doc: Node_, expect: Node_) {
  const range = getSome(doc.resolveUnsafe(tag(doc, "a")).blockRange(doc.resolveUnsafe(tagB(doc))))
  testTransform(new Transform(doc).liftUnsafe(range, getSome(liftTarget(range))), expect)
}

function wrap(doc: Node_, expect: Node, type: string, attrs?: Attrs) {
  const range = getSome(doc.resolveUnsafe(tag(doc, "a")).blockRange(doc.resolveUnsafe(tagB(doc))))
  testTransform(
    new Transform(doc).wrapUnsafe(
      range,
      getSome(findWrapping(range, present(schema.nodes[type], "no node type " + type), attrs))
    ),
    expect
  )
}

function typeInSetBlockType(doc: Node_, expect: Node, nodeType: string, attrs?: Attrs | ((oldNode: Node_) => Attrs)) {
  testTransform(
    new Transform(doc).setBlockTypeUnsafe(tag(doc, "a"), tagB(doc), doc.type.schema.nodes[nodeType], attrs),
    expect
  )
}

function markup(doc: Node_, expect: Node, type: string, attrs?: Attrs) {
  testTransform(new Transform(doc).setNodeMarkupUnsafe(tag(doc, "a"), schema.nodes[type], attrs), expect)
}

function replInReplace(doc: Node_, source: Node_ | Slice<any>, expect: Node_) {
  const slice = source instanceof Slice ? source : source.sliceUnsafe(tag(source, "a"), tag(source, "b"))
  testTransform(new Transform(doc).replaceUnsafe(tag(doc, "a"), tagB(doc), slice), expect)
}

function replInReplacerange(doc: Node_, source: Node_ | Slice<any>, expect: Node_) {
  const slice = !source
    ? Slice.empty
    : source instanceof Slice
      ? source
      : source.sliceUnsafe(tag(source, "a"), tag(source, "b"), true)
  testTransform(new Transform(doc).replaceRangeUnsafe(tag(doc, "a"), tagB(doc), slice), expect)
}

function replInReplacerangewith(doc: Node_, node: Node_, expect: Node_) {
  testTransform(new Transform(doc).replaceRangeWithUnsafe(tag(doc, "a"), tagB(doc), node), expect)
}

function delInDeleterange(doc: Node_, expect: Node_) {
  testTransform(new Transform(doc).deleteRangeUnsafe(tag(doc, "a"), tagB(doc)), expect)
}

function addInAddnodemark(doc: Node_, mark: Mark<any>, expect: Node_) {
  testTransform(new Transform(doc).addNodeMarkUnsafe(tag(doc, "a"), mark), expect)
}

function rm(doc: Node_, mark: Mark<any> | MarkType<any>, expect: Node_) {
  testTransform(new Transform(doc).removeNodeMarkUnsafe(tag(doc, "a"), mark), expect)
}

function setInSetnodeattribute(doc: Node_, attr: string, value: any, expect: Node_) {
  testTransform(new Transform(doc).setNodeAttributeUnsafe(tag(doc, "a"), attr, value), expect)
}

function setInSetdocattribute(doc: Node_, attr: string, value: any, expect: Node_) {
  testTransform(new Transform(doc).setDocAttributeUnsafe(attr, value), expect)
}

function r(tr: Transform<any>) {
  const ch = Option.getOrNull(tr.changedRange())
  return ch && ch.from + "-" + ch.to
}

describe("Transform", () => {
  describe("addMark", () => {
    it("should add a mark", () =>
      addInAddmark(doc(p("hello <a>there<b>!")), schema.markUnsafe("strong"), doc(p("hello ", strong("there"), "!"))))

    it("should only add a mark once", () =>
      addInAddmark(
        doc(p("hello ", strong("<a>there"), "!<b>")),
        schema.markUnsafe("strong"),
        doc(p("hello ", strong("there!")))
      ))

    it("should join overlapping marks", () =>
      addInAddmark(
        doc(p("one <a>two ", em("three<b> four"))),
        schema.markUnsafe("strong"),
        doc(p("one ", strong("two ", em("three")), em(" four")))
      ))

    it("should overwrite marks with different attributes", () =>
      addInAddmark(
        doc(p("this is a ", a("<a>link<b>"))),
        schema.markUnsafe("link", { href: "bar" }),
        doc(p("this is a ", a({ href: "bar" }, "link")))
      ))

    it("can add a mark in a nested node", () =>
      addInAddmark(
        doc(p("before"), blockquote(p("the variable is called <a>i<b>")), p("after")),
        schema.markUnsafe("code"),
        doc(p("before"), blockquote(p("the variable is called ", code("i"))), p("after"))
      ))

    it("can add a mark across blocks", () =>
      addInAddmark(
        doc(p("hi <a>this"), blockquote(p("is")), p("a docu<b>ment"), p("!")),
        schema.markUnsafe("em"),
        doc(p("hi ", em("this")), blockquote(p(em("is"))), p(em("a docu"), "ment"), p("!"))
      ))

    it("does not remove non-excluded marks of the same type", () => {
      const schema = DocSchema.makeUnsafe({
        nodes: { doc: { content: Content.parse("text*") }, text: {} },
        marks: { comment: { excludes: "", attrs: { id: {} } } }
      })
      const tr = new Transform(
        schema.nodeUnsafe("doc", undefined, schema.textUnsafe("hi", [schema.markUnsafe("comment", { id: 10 })]))
      )
      tr.addMark(0, 2, schema.markUnsafe("comment", { id: 20 }))
      ist(tr.doc.firstChild.pipe(getSome).marks.length, 2)
    })

    it("can remove multiple excluded marks", () => {
      const schema = DocSchema.makeUnsafe({
        nodes: { doc: { content: Content.parse("text*") }, text: {} },
        marks: { big: { excludes: "small1 small2" }, small1: {}, small2: {} }
      })
      const tr = new Transform(
        schema.nodeUnsafe(
          "doc",
          undefined,
          schema.textUnsafe("hi", [schema.markUnsafe("small1"), schema.markUnsafe("small2")])
        )
      )
      ist(tr.doc.firstChild.pipe(getSome).marks.length, 2)
      tr.addMark(0, 2, schema.markUnsafe("big"))
      ist(tr.doc.firstChild.pipe(getSome).marks.length, 1)
      ist(tr.doc.firstChild.pipe(getSome).marks[0].type.name, "big")
    })
  })

  describe("removeMark", () => {
    it("can cut a gap", () =>
      rem(doc(p(em("hello <a>world<b>!"))), schema.markUnsafe("em"), doc(p(em("hello "), "world", em("!")))))

    it("doesn't do anything when there's no mark", () =>
      rem(doc(p(em("hello"), " <a>world<b>!")), schema.markUnsafe("em"), doc(p(em("hello"), " <a>world<b>!"))))

    it("can remove marks from nested nodes", () =>
      rem(doc(p(em("one ", strong("<a>two<b>"), " three"))), schema.markUnsafe("strong"), doc(p(em("one two three")))))

    it("can remove a link", () =>
      rem(doc(p("<a>hello ", a("link<b>"))), schema.markUnsafe("link", { href: "foo" }), doc(p("hello link"))))

    it("doesn't remove a non-matching link", () =>
      rem(doc(p("<a>hello ", a("link<b>"))), schema.markUnsafe("link", { href: "bar" }), doc(p("hello ", a("link")))))

    it("can remove across blocks", () =>
      rem(
        doc(blockquote(p(em("much <a>em")), p(em("here too"))), p("between", em("...")), p(em("end<b>"))),
        schema.markUnsafe("em"),
        doc(blockquote(p(em("much "), "em"), p("here too")), p("between..."), p("end"))
      ))

    it("can remove everything", () =>
      remAll(
        doc(p("<a>hello, ", em("this is ", strong("much"), " ", a("markup<b>")))),
        doc(p("<a>hello, this is much markup"))
      ))

    it("can remove more than one mark of the same type from a block", () => {
      const schema = DocSchema.makeUnsafe({
        nodes: { doc: { content: Content.parse("text*") }, text: {} },
        marks: { comment: { excludes: "", attrs: { id: {} } } }
      })
      const tr = new Transform(
        schema.nodeUnsafe(
          "doc",
          undefined,
          schema.textUnsafe("hi", [schema.markUnsafe("comment", { id: 1 }), schema.markUnsafe("comment", { id: 2 })])
        )
      )
      ist(tr.doc.firstChild.pipe(getSome).marks.length, 2)
      tr.removeMark(0, 2, schema.marks["comment"])
      ist(tr.doc.firstChild.pipe(getSome).marks.length, 0)
    })
  })

  describe("insert", () => {
    it("can insert a break", () =>
      ins(doc(p("hello<a>there")), schema.nodeUnsafe("hard_break"), doc(p("hello", br(), "<a>there"))))

    it("can insert an empty paragraph at the top", () =>
      ins(doc(p("one"), "<a>", p("two<2>")), schema.nodeUnsafe("paragraph"), doc(p("one"), p(), "<a>", p("two<2>"))))

    it("can insert two block nodes", () =>
      ins(
        doc(p("one"), "<a>", p("two<2>")),
        [schema.nodeUnsafe("paragraph", undefined, [schema.textUnsafe("hi")]), schema.nodeUnsafe("horizontal_rule")],
        doc(p("one"), p("hi"), hr(), "<a>", p("two<2>"))
      ))

    it("can insert at the end of a blockquote", () =>
      ins(
        doc(blockquote(p("he<before>y"), "<a>"), p("after<after>")),
        schema.nodeUnsafe("paragraph"),
        doc(blockquote(p("he<before>y"), p()), p("after<after>"))
      ))

    it("can insert at the start of a blockquote", () =>
      ins(
        doc(blockquote("<a>", p("he<1>y")), p("after<2>")),
        schema.nodeUnsafe("paragraph"),
        doc(blockquote(p(), "<a>", p("he<1>y")), p("after<2>"))
      ))

    it("will wrap a node with the suitable parent", () =>
      ins(
        doc(p("foo<a>bar")),
        getSome(schema.nodes.list_item.createAndFillOption()),
        doc(p("foo"), ol(li(p())), p("bar"))
      ))
  })

  describe("delete", () => {
    it("can delete a word", () =>
      delInDelete(
        doc(p("<1>one"), "<a>", p("tw<2>o"), "<b>", p("<3>three")),
        doc(p("<1>one"), "<a><2>", p("<3>three"))
      ))

    it("preserves content constraints", () =>
      delInDelete(doc(blockquote("<a>", p("hi"), "<b>"), p("x")), doc(blockquote(p()), p("x"))))

    it("preserves positions after the range", () =>
      delInDelete(doc(blockquote(p("a"), "<a>", p("b"), "<b>"), p("c<1>")), doc(blockquote(p("a")), p("c<1>"))))

    it("can delete up to a node its parent can't start with", () =>
      delInDelete(doc("<a>", hr(), ol(li(p("x"), pre("a<b>b"), hr()))), doc("<a>", ol(li(p(), pre("b"), hr())))))

    it("doesn't join incompatible nodes", () =>
      delInDelete(doc(pre("fo<a>o"), p("b<b>ar", img())), doc(pre("fo"), p("ar", img()))))

    it("doesn't join when marks are incompatible", () =>
      delInDelete(doc(pre("fo<a>o"), p(em("b<b>ar"))), doc(pre("fo"), p(em("ar")))))
  })

  const linebreakSchema = DocSchema.makeUnsafe({
    nodes: { ...schema.spec.nodes, hard_break: { ...schema.spec.nodes.hard_break, linebreakReplacement: true } }
  })
  const lb = builders(linebreakSchema, {
    p: { nodeType: "paragraph" },
    pre: { nodeType: "code_block" },
    br: { nodeType: "hard_break" },
    h1: { nodeType: "heading", level: 1 }
  })

  describe("join", () => {
    it("can join blocks", () =>
      join(
        doc(blockquote(p("<before>a")), "<a>", blockquote(p("b")), p("after<after>")),
        doc(blockquote(p("<before>a"), "<a>", p("b")), p("after<after>"))
      ))

    it("can join compatible blocks", () => join(doc(h1("foo"), "<a>", p("bar")), doc(h1("foobar"))))

    it("can join nested blocks", () =>
      join(
        doc(blockquote(blockquote(p("a"), p("b<before>")), "<a>", blockquote(p("c"), p("d<after>")))),
        doc(blockquote(blockquote(p("a"), p("b<before>"), "<a>", p("c"), p("d<after>"))))
      ))

    it("can join lists", () =>
      join(
        doc(ol(li(p("one")), li(p("two"))), "<a>", ol(li(p("three")))),
        doc(ol(li(p("one")), li(p("two")), "<a>", li(p("three"))))
      ))

    it("can join list items", () =>
      join(
        doc(ol(li(p("one")), li(p("two")), "<a>", li(p("three")))),
        doc(ol(li(p("one")), li(p("two"), "<a>", p("three"))))
      ))

    it("can join textblocks", () => join(doc(p("foo"), "<a>", p("bar")), doc(p("foo<a>bar"))))

    it("converts newlines to line breaks", () =>
      join(lb.doc(lb.p("one"), "<a>", lb.pre("two\nthree")), lb.doc(lb.p("one<a>two", lb.br(), "three"))))

    it("converts line breaks to newlines", () =>
      join(lb.doc(lb.pre("one"), "<a>", lb.p("two", lb.br(), "three")), lb.doc(lb.pre("one<a>two\nthree"))))
  })

  describe("split", () => {
    it("can split a textblock", () => split(doc(p("foo<a>bar")), doc(p("foo"), p("<a>bar"))))

    it("correctly maps positions", () =>
      split(doc(p("<1>a"), p("<2>foo<a>bar<3>"), p("<4>b")), doc(p("<1>a"), p("<2>foo"), p("<a>bar<3>"), p("<4>b"))))

    it("can split two deep", () =>
      split(
        doc(blockquote(blockquote(p("foo<a>bar"))), p("after<1>")),
        doc(blockquote(blockquote(p("foo")), blockquote(p("<a>bar"))), p("after<1>")),
        2
      ))

    it("can split three deep", () =>
      split(
        doc(blockquote(blockquote(p("foo<a>bar"))), p("after<1>")),
        doc(blockquote(blockquote(p("foo"))), blockquote(blockquote(p("<a>bar"))), p("after<1>")),
        3
      ))

    it("can split at end", () => split(doc(blockquote(p("hi<a>"))), doc(blockquote(p("hi"), p("<a>")))))

    it("can split at start", () => split(doc(blockquote(p("<a>hi"))), doc(blockquote(p(), p("<a>hi")))))

    it("can split inside a list item", () =>
      split(
        doc(ol(li(p("one<1>")), li(p("two<a>three")), li(p("four<2>")))),
        doc(ol(li(p("one<1>")), li(p("two"), p("<a>three")), li(p("four<2>"))))
      ))

    it("can split a list item", () =>
      split(
        doc(ol(li(p("one<1>")), li(p("two<a>three")), li(p("four<2>")))),
        doc(ol(li(p("one<1>")), li(p("two")), li(p("<a>three")), li(p("four<2>")))),
        2
      ))

    it("respects the type param", () =>
      split(doc(h1("hell<a>o!")), doc(h1("hell"), p("<a>o!")), undefined, [
        Option.some({ type: schema.nodes.paragraph })
      ]))

    it("preserves content constraints before", () => split(doc(blockquote("<a>", p("x"))), "fail"))

    it("preserves content constraints after", () => split(doc(blockquote(p("x"), "<a>")), "fail"))
  })

  describe("lift", () => {
    it("can lift a block out of the middle of its parent", () =>
      lift(
        doc(blockquote(p("<before>one"), p("<a>two"), p("<after>three"))),
        doc(blockquote(p("<before>one")), p("<a>two"), blockquote(p("<after>three")))
      ))

    it("can lift a block from the start of its parent", () =>
      lift(doc(blockquote(p("<a>two"), p("<after>three"))), doc(p("<a>two"), blockquote(p("<after>three")))))

    it("can lift a block from the end of its parent", () =>
      lift(doc(blockquote(p("<before>one"), p("<a>two"))), doc(blockquote(p("<before>one")), p("<a>two"))))

    it("can lift a single child", () => lift(doc(blockquote(p("<a>t<in>wo"))), doc(p("<a>t<in>wo"))))

    it("can lift multiple blocks", () =>
      lift(
        doc(blockquote(blockquote(p("on<a>e"), p("tw<b>o")), p("three"))),
        doc(blockquote(p("on<a>e"), p("tw<b>o"), p("three")))
      ))

    it("finds a valid range from a lopsided selection", () =>
      lift(
        doc(p("start"), blockquote(blockquote(p("a"), p("<a>b")), p("<b>c"))),
        doc(p("start"), blockquote(p("a"), p("<a>b")), p("<b>c"))
      ))

    it("can lift from a nested node", () =>
      lift(
        doc(blockquote(blockquote(p("<1>one"), p("<a>two"), p("<3>three"), p("<b>four"), p("<5>five")))),
        doc(blockquote(blockquote(p("<1>one")), p("<a>two"), p("<3>three"), p("<b>four"), blockquote(p("<5>five"))))
      ))

    it("can lift from a list", () =>
      lift(
        doc(ul(li(p("one")), li(p("two<a>")), li(p("three")))),
        doc(ul(li(p("one"))), p("two<a>"), ul(li(p("three"))))
      ))

    it("can lift from the end of a list", () =>
      lift(doc(ul(li(p("a")), li(p("b<a>")), "<1>")), doc(ul(li(p("a"))), p("b<a>"), "<1>")))
  })

  describe("wrap", () => {
    it("can wrap in a blockquote", () =>
      wrap(doc(p("one"), p("<a>two"), p("three")), doc(p("one"), blockquote(p("<a>two")), p("three")), "blockquote"))

    it("can wrap two paragraphs", () =>
      wrap(
        doc(p("one<1>"), p("<a>two"), p("<b>three"), p("four<4>")),
        doc(p("one<1>"), blockquote(p("<a>two"), p("three")), p("four<4>")),
        "blockquote"
      ))

    it("can wrap in a list", () =>
      wrap(doc(p("<a>one"), p("<b>two")), doc(ol(li(p("<a>one"), p("<b>two")))), "ordered_list"))

    it("can wrap in a nested list", () =>
      wrap(
        doc(ol(li(p("<1>one")), li(p("..."), p("<a>two"), p("<b>three")), li(p("<4>four")))),
        doc(ol(li(p("<1>one")), li(p("..."), ol(li(p("<a>two"), p("<b>three")))), li(p("<4>four")))),
        "ordered_list"
      ))

    it("includes half-covered parent nodes", () =>
      wrap(
        doc(blockquote(p("<1>one"), p("two<a>")), p("three<b>")),
        doc(blockquote(blockquote(p("<1>one"), p("two<a>")), p("three<b>"))),
        "blockquote"
      ))
  })

  describe("setBlockType", () => {
    it("can change a single textblock", () =>
      typeInSetBlockType(doc(p("am<a> i")), doc(h2("am i")), "heading", { level: 2 }))

    it("can change multiple blocks", () =>
      typeInSetBlockType(
        doc(h1("<a>hello"), p("there"), p("<b>you"), p("end")),
        doc(pre("hello"), pre("there"), pre("you"), p("end")),
        "code_block"
      ))

    it("can change a wrapped block", () =>
      typeInSetBlockType(
        doc(blockquote(p("one<a>"), p("two<b>"))),
        doc(blockquote(h1("one<a>"), h1("two<b>"))),
        "heading",
        {
          level: 1
        }
      ))

    it("clears markup when necessary", () =>
      typeInSetBlockType(doc(p("hello<a> ", em("world"))), doc(pre("hello world")), "code_block"))

    it("removes non-allowed nodes", () =>
      typeInSetBlockType(doc(p("<a>one", img(), "two", img(), "three")), doc(pre("onetwothree")), "code_block"))

    it("removes newlines in non-code", () =>
      typeInSetBlockType(doc(pre("<a>one\ntwo\nthree")), doc(p("one two three")), "paragraph"))

    it("only clears markup when needed", () =>
      typeInSetBlockType(doc(p("hello<a> ", em("world"))), doc(h1("hello<a> ", em("world"))), "heading", { level: 1 }))

    it("works after another step", () => {
      const taggedNode = doc(p("f<x>oob<y>ar"), p("baz<a>"))
      const tr = new Transform(taggedNode).deleteUnsafe(tag(taggedNode, "x"), tag(taggedNode, "y")),
        pos = tr.mapping.map(tag(taggedNode, "a"))
      tr.setBlockTypeUnsafe(pos, pos, schema.nodes.heading, { level: 1 })
      testTransform(tr, doc(p("f<x><y>ar"), h1("baz<a>")))
    })

    it("skips nodes that can't be changed due to constraints", () =>
      typeInSetBlockType(
        doc(p("<a>hello", img()), p("okay"), ul(li(p("foo<b>")))),
        doc(pre("<a>hello"), pre("okay"), ul(li(p("foo<b>")))),
        "code_block"
      ))

    it("converts newlines to linebreak replacements when appropriate", () => {
      typeInSetBlockType(
        lb.doc(lb.pre("<a>one\ntwo\nthree")),
        lb.doc(lb.p("<a>one", lb.br(), "two", lb.br(), "three")),
        "paragraph"
      )

      typeInSetBlockType(lb.doc(lb.p("<a>one\ntwo")), lb.doc(lb.pre("<a>one\ntwo")), "code_block")
    })

    it("converts linebreak replacements to newlines when appropriate", () => {
      typeInSetBlockType(
        lb.doc(lb.p("<a>one", lb.br(), "two", lb.br(), "three")),
        lb.doc(lb.pre("<a>one\ntwo\nthree")),
        "code_block"
      )

      typeInSetBlockType(
        lb.doc(lb.p("<a>one", lb.br(), "two", lb.br(), "three")),
        lb.doc(lb.h1("<a>one", lb.br(), "two", lb.br(), "three")),
        "heading",
        { level: 1 }
      )
    })

    it("can base attributes on previous attributes", () =>
      typeInSetBlockType(doc("<a>", h1("a"), p("b"), "<b>"), doc(h2("a"), h1("b")), "heading", (node) => ({
        level: (node.attrs.level || 0) + 1
      })))
  })

  describe("setNodeMarkup", () => {
    it("can change a textblock", () => markup(doc("<a>", p("foo")), doc(h1("foo")), "heading", { level: 1 }))

    it("can change an inline node", () =>
      markup(doc(p("foo<a>", img(), "bar")), doc(p("foo", img({ src: "bar", alt: "y" }), "bar")), "image", {
        src: "bar",
        alt: "y"
      }))
  })

  describe("replace", () => {
    it("can delete text", () => replInReplace(doc(p("hell<a>o y<b>ou")), Slice.empty, doc(p("hell<a><b>ou"))))

    it("can join blocks", () => replInReplace(doc(p("hell<a>o"), p("y<b>ou")), Slice.empty, doc(p("hell<a><b>ou"))))

    it("can delete right-leaning lopsided regions", () =>
      replInReplace(
        doc(blockquote(p("ab<a>c")), "<b>", p("def")),
        Slice.empty,
        doc(blockquote(p("ab<a>")), "<b>", p("def"))
      ))

    it("can delete left-leaning lopsided regions", () =>
      replInReplace(
        doc(p("abc"), "<a>", blockquote(p("d<b>ef"))),
        Slice.empty,
        doc(p("abc"), "<a>", blockquote(p("<b>ef")))
      ))

    it("can overwrite text", () =>
      replInReplace(doc(p("hell<a>o y<b>ou")), doc(p("<a>i k<b>")), doc(p("hell<a>i k<b>ou"))))

    it("can insert text", () => replInReplace(doc(p("hell<a><b>o")), doc(p("<a>i k<b>")), doc(p("helli k<a><b>o"))))

    it("can add a textblock", () =>
      replInReplace(doc(p("hello<a>you")), doc("<a>", p("there"), "<b>"), doc(p("hello"), p("there"), p("<a>you"))))

    it("can insert while joining textblocks", () =>
      replInReplace(doc(h1("he<a>llo"), p("arg<b>!")), doc(p("1<a>2<b>3")), doc(h1("he2!"))))

    it("will match open list items", () =>
      replInReplace(
        doc(ol(li(p("one<a>")), li(p("three")))),
        doc(ol(li(p("<a>half")), li(p("two")), "<b>")),
        doc(ol(li(p("onehalf")), li(p("two")), li(p("three"))))
      ))

    it("merges blocks across deleted content", () =>
      replInReplace(doc(p("a<a>"), p("b"), p("<b>c")), Slice.empty, doc(p("a<a><b>c"))))

    it("can merge text down from nested nodes", () =>
      replInReplace(doc(h1("wo<a>ah"), blockquote(p("ah<b>ha"))), Slice.empty, doc(h1("wo<a><b>ha"))))

    it("can merge text up into nested nodes", () =>
      replInReplace(
        doc(blockquote(p("foo<a>bar")), p("middle"), h1("quux<b>baz")),
        Slice.empty,
        doc(blockquote(p("foo<a><b>baz")))
      ))

    it("will join multiple levels when possible", () =>
      replInReplace(
        doc(blockquote(ul(li(p("a")), li(p("b<a>")), li(p("c")), li(p("<b>d")), li(p("e"))))),
        Slice.empty,
        doc(blockquote(ul(li(p("a")), li(p("b<a><b>d")), li(p("e")))))
      ))

    it("can replace a piece of text", () =>
      replInReplace(
        doc(p("he<before>llo<a> w<after>orld")),
        doc(p("<a> big<b>")),
        doc(p("he<before>llo big w<after>orld"))
      ))

    it("respects open empty nodes at the edges", () =>
      replInReplace(doc(p("one<a>two")), doc(p("a<a>"), p("hello"), p("<b>b")), doc(p("one"), p("hello"), p("<a>two"))))

    it("can completely overwrite a paragraph", () =>
      replInReplace(
        doc(p("one<a>"), p("t<inside>wo"), p("<b>three<end>")),
        doc(p("a<a>"), p("TWO"), p("<b>b")),
        doc(p("one<a>"), p("TWO"), p("<inside>three<end>"))
      ))

    it("joins marks", () =>
      replInReplace(
        doc(p("foo ", em("bar<a>baz"), "<b> quux")),
        doc(p("foo ", em("xy<a>zzy"), " foo<b>")),
        doc(p("foo ", em("barzzy"), " foo quux"))
      ))

    it("can replace text with a break", () =>
      replInReplace(doc(p("foo<a>b<inside>b<b>bar")), doc(p("<a>", br(), "<b>")), doc(p("foo", br(), "<inside>bar"))))

    it("can join different blocks", () =>
      replInReplace(doc(h1("hell<a>o"), p("by<b>e")), Slice.empty, doc(h1("helle"))))

    it("can restore a list parent", () =>
      replInReplace(
        doc(h1("hell<a>o"), "<b>"),
        doc(ol(li(p("on<a>e")), li(p("tw<b>o")))),
        doc(h1("helle"), ol(li(p("tw"))))
      ))

    it("can restore a list parent and join text after it", () =>
      replInReplace(
        doc(h1("hell<a>o"), p("yo<b>u")),
        doc(ol(li(p("on<a>e")), li(p("tw<b>o")))),
        doc(h1("helle"), ol(li(p("twu"))))
      ))

    it("can insert into an empty block", () =>
      replInReplace(doc(p("a"), p("<a>"), p("b")), doc(p("x<a>y<b>z")), doc(p("a"), p("y<a>"), p("b"))))

    it("doesn't change the nesting of blocks after the selection", () =>
      replInReplace(
        doc(p("one<a>"), p("two"), p("three")),
        doc(p("outside<a>"), blockquote(p("inside<b>"))),
        doc(p("one"), blockquote(p("inside")), p("two"), p("three"))
      ))

    it("can close a parent node", () =>
      replInReplace(
        doc(blockquote(p("b<a>c"), p("d<b>e"), p("f"))),
        doc(blockquote(p("x<a>y")), p("after"), "<b>"),
        doc(blockquote(p("b<a>y")), p("after"), blockquote(p("<b>e"), p("f")))
      ))

    it("accepts lopsided regions", () =>
      replInReplace(
        doc(blockquote(p("b<a>c"), p("d<b>e"), p("f"))),
        doc(blockquote(p("x<a>y")), p("z<b>")),
        doc(blockquote(p("b<a>y")), p("z<b>e"), blockquote(p("f")))
      ))

    it("can close nested parent nodes", () =>
      replInReplace(
        doc(blockquote(blockquote(p("one"), p("tw<a>o"), p("t<b>hree<3>"), p("four<4>")))),
        doc(ol(li(p("hello<a>world")), li(p("bye"))), p("ne<b>xt")),
        doc(blockquote(blockquote(p("one"), p("tw<a>world"), ol(li(p("bye"))), p("ne<b>hree<3>"), p("four<4>"))))
      ))

    it("will close open nodes to the right", () =>
      replInReplace(
        doc(p("x"), "<a>"),
        doc("<a>", ul(li(p("a")), li("<b>", p("b")))),
        doc(p("x"), ul(li(p("a")), li(p())), "<a>")
      ))

    it("can delete the whole document", () =>
      replInReplace(doc("<a>", h1("hi"), p("you"), "<b>"), Slice.empty, doc(p())))

    it("preserves an empty parent to the left", () =>
      replInReplace(doc(blockquote("<a>", p("hi")), p("b<b>x")), doc(p("<a>hi<b>")), doc(blockquote(p("hix")))))

    it("drops an empty parent to the right", () =>
      replInReplace(doc(p("x<a>hi"), blockquote(p("yy"), "<b>"), p("c")), doc(p("<a>hi<b>")), doc(p("xhi"), p("c"))))

    it("drops an empty node at the start of the slice", () =>
      replInReplace(doc(p("<a>x")), doc(blockquote(p("hi"), "<a>"), p("b<b>")), doc(p(), p("bx"))))

    it("drops an empty node at the end of the slice", () =>
      replInReplace(doc(p("<a>x")), doc(p("b<a>"), blockquote("<b>", p("hi"))), doc(p(), blockquote(p()), p("x"))))

    it("does nothing when given an unfittable slice", () =>
      replInReplace(p("<a>x"), new Slice(Fragment.from([blockquote(), hr()]), 0, 0), p("x")))

    it("doesn't drop content when things only fit at the top level", () =>
      replInReplace(
        doc(p("foo"), "<a>", p("bar<b>")),
        ol(li(p("<a>a")), li(p("b<b>"))),
        doc(p("foo"), p("a"), ol(li(p("b"))))
      ))

    it("preserves openEnd when top isn't placed", () =>
      replInReplace(
        doc(ul(li(p("ab<a>cd")), li(p("ef<b>gh")))),
        doc(ul(li(p("ABCD")), li(p("EFGH")))).sliceUnsafe(5, 13, true),
        doc(ul(li(p("abCD")), li(p("EFgh"))))
      ))

    it("will auto-close a list item when it fits in a list", () =>
      replInReplace(
        doc(ul(li(p("foo")), "<a>", li(p("bar")))),
        ul(li(p("a<a>bc")), li(p("de<b>f"))),
        doc(ul(li(p("foo")), li(p("bc")), li(p("de")), li(p("bar"))))
      ))

    it("finds the proper openEnd value when unwrapping a deep slice", () =>
      replInReplace(
        doc("<a>", p(), "<b>"),
        doc(blockquote(blockquote(blockquote(p("hi"))))).sliceUnsafe(3, 6, true),
        doc(p("hi"))
      ))

    // A schema that allows marks on top-level block nodes
    const ms = DocSchema.makeUnsafe({
      nodes: { ...schema.spec.nodes, doc: { ...schema.spec.nodes.doc, marks: "_" } },
      marks: schema.spec.marks
    })

    it("preserves marks on block nodes", () => {
      const tr = new Transform(
        ms.nodeUnsafe("doc", undefined, [
          ms.nodeUnsafe("paragraph", undefined, [ms.textUnsafe("hey")], [ms.markUnsafe("em")]),
          ms.nodeUnsafe("paragraph", undefined, [ms.textUnsafe("ok")], [ms.markUnsafe("strong")])
        ])
      )
      tr.replaceUnsafe(2, 7, tr.doc.sliceUnsafe(2, 7))
      ist(tr.doc, tr.before, eq)
    })

    it("preserves marks on open slice block nodes", () => {
      const tr = new Transform(
        ms.nodeUnsafe("doc", undefined, [ms.nodeUnsafe("paragraph", undefined, [ms.textUnsafe("a")])])
      )
      tr.replaceUnsafe(
        3,
        3,
        ms
          .nodeUnsafe("doc", undefined, [
            ms.nodeUnsafe("paragraph", undefined, [ms.textUnsafe("b")], [ms.markUnsafe("em")])
          ])
          .sliceUnsafe(1, 3)
      )
      ist(tr.doc.childCount, 2)
      ist(tr.doc.lastChild.pipe(getSome).marks.length, 1)
    })

    // A schema that enforces a heading and a body at the top level
    const hbSchema = DocSchema.makeUnsafe({
      nodes: {
        ...schema.spec.nodes,
        doc: { ...schema.spec.nodes.doc, content: Content.parse("heading body") },
        body: { content: Content.parse("block+") }
      }
    })
    const hb = builders(hbSchema, {
      p: { nodeType: "paragraph" },
      b: { nodeType: "body" },
      h: { nodeType: "heading", level: 1 }
    })

    it("can unwrap a paragraph when replacing into a strict schema", () => {
      const tr = new Transform(hb.doc(hb.h("Head"), hb.b(hb.p("Content"))))
      tr.replaceUnsafe(0, tr.doc.content.size, tr.doc.sliceUnsafe(7, 16))
      ist(tr.doc, hb.doc(hb.h("Content"), hb.b(hb.p())), eq)
    })

    it("can unwrap a body after a placed node", () => {
      const tr = new Transform(hb.doc(hb.h("Head"), hb.b(hb.p("Content"))))
      tr.replaceUnsafe(7, 7, tr.doc.sliceUnsafe(0, tr.doc.content.size))
      ist(tr.doc, hb.doc(hb.h("Head"), hb.b(hb.h("Head"), hb.p("Content"), hb.p("Content"))), eq)
    })

    it("can wrap a paragraph in a body, even when it's not the first node", () => {
      const tr = new Transform(hb.doc(hb.h("Head"), hb.b(hb.p("One"), hb.p("Two"))))
      tr.replaceUnsafe(0, tr.doc.content.size, tr.doc.sliceUnsafe(8, 16))
      ist(tr.doc, hb.doc(hb.h("One"), hb.b(hb.p("Two"))), eq)
    })

    it("can split a fragment and place its children in different parents", () => {
      const tr = new Transform(hb.doc(hb.h("Head"), hb.b(hb.h("One"), hb.p("Two"))))
      tr.replaceUnsafe(0, tr.doc.content.size, tr.doc.sliceUnsafe(7, 17))
      ist(tr.doc, hb.doc(hb.h("One"), hb.b(hb.p("Two"))), eq)
    })

    it("will insert filler nodes before a node when necessary", () => {
      const tr = new Transform(hb.doc(hb.h("Head"), hb.b(hb.p("One"))))
      tr.replaceUnsafe(0, tr.doc.content.size, tr.doc.sliceUnsafe(6, tr.doc.content.size))
      ist(tr.doc, hb.doc(hb.h(), hb.b(hb.p("One"))), eq)
    })

    it("doesn't fail when moving text would solve an unsatisfied content constraint", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          ...schema.spec.nodes,
          title: { content: Content.parse("text*") },
          doc: { content: Content.parse("title? block*") }
        }
      })
      const tr = new Transform(
        docSchema.nodeUnsafe("doc", undefined, docSchema.nodeUnsafe("title", undefined, docSchema.textUnsafe("hi")))
      )
      tr.replaceUnsafe(
        1,
        1,
        docSchema
          .nodeUnsafe("bullet_list", undefined, [
            docSchema.nodeUnsafe(
              "list_item",
              undefined,
              docSchema.nodeUnsafe("paragraph", undefined, docSchema.textUnsafe("one"))
            ),
            docSchema.nodeUnsafe(
              "list_item",
              undefined,
              docSchema.nodeUnsafe("paragraph", undefined, docSchema.textUnsafe("two"))
            )
          ])
          .sliceUnsafe(2, 12)
      )
      ist(tr.steps.length, 0, ">")
    })

    it("doesn't fail when pasting a half-open slice with a title and a code block into an empty title", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          ...schema.spec.nodes,
          title: { content: Content.parse("text*") },
          doc: { content: Content.parse("title? block*") }
        }
      })
      const tr = new Transform(docSchema.nodeUnsafe("doc", undefined, [docSchema.nodeUnsafe("title", undefined, [])]))
      tr.replaceUnsafe(
        1,
        1,
        docSchema
          .nodeUnsafe("doc", undefined, [
            docSchema.nodeUnsafe("title", undefined, docSchema.textUnsafe("title")),
            docSchema.nodeUnsafe("code_block", undefined, docSchema.textUnsafe("two"))
          ])
          .sliceUnsafe(1)
      )
      ist(tr.steps.length, 0, ">")
    })

    it("doesn't fail when pasting a half-open slice with a heading and a code block into an empty title", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          ...schema.spec.nodes,
          title: { content: Content.parse("text*") },
          doc: { content: Content.parse("title? block*") }
        }
      })
      const tr = new Transform(docSchema.nodeUnsafe("doc", undefined, [docSchema.nodeUnsafe("title")]))
      tr.replaceUnsafe(
        1,
        1,
        docSchema
          .nodeUnsafe("doc", undefined, [
            docSchema.nodeUnsafe("heading", { level: 1 }, [docSchema.textUnsafe("heading")]),
            docSchema.nodeUnsafe("code_block", undefined, [docSchema.textUnsafe("code")])
          ])
          .sliceUnsafe(1)
      )
      ist(tr.steps.length, 0, ">")
    })

    it("can handle replacing in nodes with fixed content", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          doc: { content: Content.parse("block+") },
          a: { content: Content.parse("inline*") },
          b: { content: Content.parse("inline*") },
          block: { content: Content.parse("a b") },
          text: { group: "inline" }
        }
      })

      const doc = docSchema.nodeUnsafe("doc", undefined, [
        docSchema.nodeUnsafe("block", undefined, [
          docSchema.nodeUnsafe("a", undefined, [docSchema.textUnsafe("aa")]),
          docSchema.nodeUnsafe("b", undefined, [docSchema.textUnsafe("bb")])
        ])
      ])
      const from = 3,
        to = doc.content.size
      ist(new Transform(doc).replaceUnsafe(from, to, doc.sliceUnsafe(from, to)).doc, doc, eq)
    })

    it("keeps isolating nodes together", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          ...schema.spec.nodes,
          iso: {
            group: "block",
            content: Content.parse("block+"),
            isolating: true
          }
        }
      })
      const doc = docSchema.nodeUnsafe("doc", undefined, [
        docSchema.nodeUnsafe("paragraph", undefined, [docSchema.textUnsafe("one")])
      ])
      const iso = Fragment.from(
        docSchema.nodeUnsafe("iso", undefined, [
          docSchema.nodeUnsafe("paragraph", undefined, docSchema.textUnsafe("two"))
        ])
      )
      ist(
        new Transform(doc).replaceUnsafe(2, 3, new Slice(iso, 2, 0)).doc,
        docSchema.nodeUnsafe("doc", undefined, [
          docSchema.nodeUnsafe("paragraph", undefined, [docSchema.textUnsafe("o")]),
          docSchema.nodeUnsafe("iso", undefined, [
            docSchema.nodeUnsafe("paragraph", undefined, docSchema.textUnsafe("two"))
          ]),
          docSchema.nodeUnsafe("paragraph", undefined, [docSchema.textUnsafe("e")])
        ]),
        eq
      )
      ist(
        new Transform(doc).replaceUnsafe(2, 3, new Slice(iso, 2, 2)).doc,
        docSchema.nodeUnsafe("doc", undefined, [
          docSchema.nodeUnsafe("paragraph", undefined, [docSchema.textUnsafe("otwoe")])
        ]),
        eq
      )
    })

    // transform 1.12.1 / 1.12.5: fitting an open slice must not drop the nested list.
    it("keeps nested open content when fitting a slice into a list", () => {
      const slice = new Slice(Fragment.from([p(), ol(li(p()))]), 1, 2)
      ist(
        new Transform(doc(ol(li(p()), li(p("baz"))))).replaceUnsafe(2, 9, slice).doc,
        doc(ol(li(p(), ol(li(p())), p("z")))),
        eq
      )
    })
  })

  describe("replaceRange", () => {
    it("replaces inline content", () =>
      replInReplacerange(doc(p("foo<a>b<b>ar")), p("<a>xx<b>"), doc(p("foo<a>xx<b>ar"))))

    it("replaces an empty paragraph with a heading", () =>
      replInReplacerange(doc(p("<a>")), doc(h1("<a>text<b>")), doc(h1("text"))))

    it("replaces a fully selected paragraph with a heading", () =>
      replInReplacerange(doc(p("<a>abc<b>")), doc(h1("<a>text<b>")), doc(h1("text"))))

    it("recreates a list when overwriting a paragraph", () =>
      replInReplacerange(doc(p("<a>")), doc(ul(li(p("<a>foobar<b>")))), doc(ul(li(p("foobar"))))))

    it("drops context when it doesn't fit", () =>
      replInReplacerange(doc(ul(li(p("<a>")), li(p("b")))), doc(h1("<a>h<b>")), doc(ul(li(p("h<a>")), li(p("b"))))))

    it("can replace a node when endpoints are in different children", () =>
      replInReplacerange(
        doc(p("a"), ul(li(p("<a>b")), li(p("c"), blockquote(p("d<b>")))), p("e")),
        doc(h1("<a>x<b>")),
        doc(p("a"), h1("x"), p("e"))
      ))

    it("keeps defining context when inserting at the start of a textblock", () =>
      replInReplacerange(
        doc(p("<a>foo")),
        doc(ul(li(p("<a>one")), li(p("two<b>")))),
        doc(ul(li(p("one")), li(p("twofoo"))))
      ))

    it("keeps defining context when it doesn't matches the parent markup", () => {
      const spec: NodeSpec = {
        content: Content.parse("block+"),
        group: "block",
        definingForContent: true,
        definingAsContext: false,
        attrs: { color: { default: "black" } }
      }
      const docSchema = DocSchema.makeUnsafe({
        nodes: { ...schema.spec.nodes, blockquote: spec },
        marks: schema.spec.marks
      })
      const {
        b1,
        b2,
        b3,
        b4,
        b5,
        b6,
        p: nodeBuilder,
        doc
      } = builders(docSchema, {
        b1: { nodeType: "blockquote", color: "#100" },
        b2: { nodeType: "blockquote", color: "#200" },
        b3: { nodeType: "blockquote", color: "#300" },
        b4: { nodeType: "blockquote", color: "#400" },
        b5: { nodeType: "blockquote", color: "#500" },
        b6: { nodeType: "blockquote", color: "#600" },
        p: { nodeType: "paragraph" },
        doc: { nodeType: "doc" }
      })

      const source = doc(b1(nodeBuilder("<a>b1")), b2(nodeBuilder("b2<b>")))

      const before1 = [b3(nodeBuilder("b3")), b4(nodeBuilder("<a>"))]
      const before2 = [b5(nodeBuilder("b5"), ...before1)]
      const before3 = [b6(nodeBuilder("b6"), ...before2)]

      const expect1 = [b3(nodeBuilder("b3")), b1(nodeBuilder("b1")), b2(nodeBuilder("b2"))]
      const expect2 = [b5(nodeBuilder("b5"), ...expect1)]
      const expect3 = [b6(nodeBuilder("b6"), ...expect2)]

      replInReplacerange(doc(...before1), source, doc(...expect1))
      replInReplacerange(doc(...before2), source, doc(...expect2))
      replInReplacerange(doc(...before3), source, doc(...expect3))
    })

    it("drops defining context when it matches the parent structure", () =>
      replInReplacerange(doc(blockquote(p("<a>"))), doc(blockquote(p("<a>one<b>"))), doc(blockquote(p("one")))))

    it("drops defining context when it matches the parent structure in a nested context", () =>
      replInReplacerange(
        doc(ul(li(p("list1"), blockquote(p("<a>"))))),
        doc(blockquote(p("<a>one<b>"))),
        doc(ul(li(p("list1"), blockquote(p("one")))))
      ))

    it("drops defining context when it matches the parent structure in a deep nested context", () =>
      replInReplacerange(
        doc(ul(li(p("list1"), ul(li(p("list2"), blockquote(p("<a>"))))))),
        doc(blockquote(p("<a>one<b>"))),
        doc(ul(li(p("list1"), ul(li(p("list2"), blockquote(p("one")))))))
      ))

    it("closes open nodes at the start", () =>
      replInReplacerange(doc("<a>", p("abc"), "<b>"), doc(ul(li("<a>")), p("def"), "<b>"), doc(ul(li(p())), p("def"))))
  })

  describe("replaceRangeWith", () => {
    it("can insert an inline node", () => replInReplacerangewith(doc(p("fo<a>o")), img(), doc(p("fo", img(), "<a>o"))))

    it("can replace content with an inline node", () =>
      replInReplacerangewith(doc(p("<a>fo<b>o")), img(), doc(p("<a>", img(), "o"))))

    it("can replace a block node with an inline node", () =>
      replInReplacerangewith(doc("<a>", blockquote(p("a")), "<b>"), img(), doc(p(img))))

    it("can replace a block node with a block node", () =>
      replInReplacerangewith(doc("<a>", blockquote(p("a")), "<b>"), hr(), doc(hr())))

    it("can insert a block quote in the middle of text", () =>
      replInReplacerangewith(doc(p("foo<a>bar")), hr(), doc(p("foo"), hr(), p("bar"))))

    it("can replace empty parents with a block node", () =>
      replInReplacerangewith(doc(blockquote(p("<a>"))), hr(), doc(blockquote(hr()))))

    it("can move an inserted block forward out of parent nodes", () =>
      replInReplacerangewith(doc(h1("foo<a>")), hr(), doc(h1("foo"), hr())))

    it("can move an inserted block backward out of parent nodes", () =>
      replInReplacerangewith(doc(p("a"), blockquote(p("<a>b"))), hr(), doc(p("a"), blockquote(hr, p("b")))))
  })

  describe("deleteRange", () => {
    it("deletes the given range", () => delInDeleterange(doc(p("fo<a>o"), p("b<b>ar")), doc(p("fo<a><b>ar"))))

    it("deletes empty parent nodes", () =>
      delInDeleterange(doc(blockquote(ul(li("<a>", p("foo"), "<b>")), p("x"))), doc(blockquote("<a><b>", p("x")))))

    it("doesn't delete parent nodes that can be empty", () => delInDeleterange(doc(p("<a>foo<b>")), doc(p("<a><b>"))))

    it("is okay with deleting empty ranges", () => delInDeleterange(doc(p("<a><b>")), doc(p("<a><b>"))))

    it("will delete a whole covered node even if selection ends are in different nodes", () =>
      delInDeleterange(doc(ul(li(p("<a>foo")), li(p("bar<b>"))), p("hi")), doc(p("hi"))))

    it("leaves wrapping textblock when deleting all text in it", () =>
      delInDeleterange(doc(p("a"), p("<a>b<b>")), doc(p("a"), p())))

    it("expands to cover the whole parent node", () =>
      delInDeleterange(doc(p("a"), blockquote(blockquote(p("<a>foo")), p("bar<b>")), p("b")), doc(p("a"), p("b"))))

    it("expands to cover the whole document", () =>
      delInDeleterange(doc(h1("<a>foo"), p("bar"), blockquote(p("baz<b>"))), doc(p())))

    it("doesn't expand beyond same-depth textblocks", () =>
      delInDeleterange(doc(h1("<a>foo"), p("bar"), p("baz<b>")), doc(h1())))

    it("deletes the open token when deleting from start to past end of block", () =>
      delInDeleterange(doc(h1("<a>foo"), p("b<b>ar")), doc(p("ar"))))

    it("doesn't delete the open token when the range end is at end of its own block", () =>
      delInDeleterange(
        doc(p("one"), h1("<a>two"), blockquote(p("three<b>")), p("four")),
        doc(p("one"), h1(), p("four"))
      ))

    it("doesn't break text-joining by inappropriate expansion", () =>
      delInDeleterange(doc(ol(li(p("<a>One"), ol(li(p("Tw<b>o")))))), doc(ol(li(p("o"))))))

    it("will delete entire blocks when deleting from the start of one textblock to another", () =>
      delInDeleterange(
        doc(blockquote(ol(li(p("a")), li(p("<a>b")), li(p("c")))), p("x"), p("<b>y")),
        doc(blockquote(ol(li(p("a")))), p("y"))
      ))
  })

  describe("addNodeMark", () => {
    it("adds a mark", () => addInAddnodemark(doc(p("<a>", img())), schema.markUnsafe("em"), doc(p("<a>", em(img())))))

    it("doesn't duplicate a mark", () =>
      addInAddnodemark(doc(p("<a>", em(img()))), schema.markUnsafe("em"), doc(p("<a>", em(img())))))

    it("replaces a mark", () =>
      addInAddnodemark(
        doc(p("<a>", a(img()))),
        schema.markUnsafe("link", { href: "x" }),
        doc(p("<a>", a({ href: "x" }, img())))
      ))
  })

  describe("removeNodeMark", () => {
    it("removes a mark", () => rm(doc(p("<a>", em(img()))), schema.markUnsafe("em"), doc(p("<a>", img()))))

    it("doesn't do anything when there is no mark", () =>
      rm(doc(p("<a>", img())), schema.markUnsafe("em"), doc(p("<a>", img()))))

    it("can remove a mark from multiple marks", () =>
      rm(doc(p("<a>", em(a(img())))), schema.markUnsafe("em"), doc(p("<a>", a(img())))))

    it("can remove multiple instances of a mark type", () => {
      const docSchema = DocSchema.makeUnsafe({
        nodes: {
          doc: { content: Content.parse("p+"), marks: "comment" },
          p: { content: Content.parse("text*") },
          text: {}
        },
        marks: { comment: { excludes: "", attrs: { id: {} } } }
      })
      const doc = docSchema.nodeUnsafe("doc", undefined, [
        docSchema.nodeUnsafe(
          "p",
          undefined,
          [docSchema.textUnsafe("abc")],
          [docSchema.markUnsafe("comment", { id: 1 }), docSchema.markUnsafe("comment", { id: 2 })]
        )
      ])
      testTransform(
        new Transform(doc).removeNodeMarkUnsafe(0, docSchema.marks.comment),
        docSchema.nodeUnsafe("doc", undefined, [docSchema.nodeUnsafe("p", undefined, [docSchema.textUnsafe("abc")])])
      )
    })
  })

  describe("setNodeAttribute", () => {
    it("sets an attribute", () => setInSetnodeattribute(doc("<a>", h1("a")), "level", 2, doc("<a>", h2("a"))))
  })

  describe("setDocAttribute", () => {
    const schema = DocSchema.makeUnsafe({
      nodes: { doc: { content: Content.parse("text*"), attrs: { meta: { default: null } } }, text: {} }
    })

    const { doc } = builders(schema, {
      doc: { nodeType: "doc" }
    })

    it("sets an attribute", () => setInSetdocattribute(doc(), "meta", "hello", doc({ meta: "hello" })))
  })

  describe("changedRange", () => {
    it("returns null when there are no changes", () => {
      const tr = new Transform(doc(p("hello")))
      ist(r(tr), null)
      tr.addMark(1, 3, schema.markUnsafe("strong"))
      ist(r(tr), null)
    })

    it("returns a range when something changed", () => {
      const tr = new Transform(doc(p("ab"))).insertUnsafe(3, schema.textUnsafe("c"))
      ist(r(tr), "3-4")
    })

    it("can handle multiple steps that affect each other's position", () => {
      const tr = new Transform(doc(p("ab")))
        .insertUnsafe(3, schema.textUnsafe("c"))
        .insertUnsafe(2, schema.textUnsafe("d"))
        .insertUnsafe(1, schema.textUnsafe("e"))
      ist(r(tr), "1-6")
    })

    it("properly adjusts for deletions before an earlier step", () => {
      const tr = new Transform(doc(p("abcde"))).insertUnsafe(6, schema.textUnsafe("f")).deleteUnsafe(1, 4)
      ist(r(tr), "1-4")
    })
  })

  describe("Effect API", () => {
    it.effect("chains fallible methods as effects", () =>
      Effect.gen(function* () {
        const taggedNode = doc(p("hello<a> world"))
        const tr = new Transform(taggedNode)
        const result = yield* tr.insert(tag(taggedNode, "a"), schema.textUnsafe(",")).pipe(
          Effect.flatMap((tr) => tr.split(tr.mapping.map(tag(taggedNode, "a")))),
          Effect.flatMap((tr) => tr.setBlockType(1, 1, schema.nodes.heading, { level: 2 }))
        )
        ist(result, tr)
        ist(tr.doc, doc(h2("hello,"), p(" world")), eq)
        ist(tr.steps.length, 3)
      })
    )

    it("types node attributes by node type", () => {
      // The rejected attributes are asserted in trans.types.ts.
      const tr = new Transform(doc(p("x")))
      tr.setBlockTypeUnsafe(1, 1, schema.nodes.heading, (node) => ({ level: node.childCount + 1 }))
      ist(tr.doc, doc(h2("x")), eq)
    })

    it.effect("is lazy: nothing happens until the effect runs", () =>
      Effect.gen(function* () {
        const tr = new Transform(doc(p("abc")))
        const eff = tr.delete(1, 2)
        ist(tr.steps.length, 0)
        yield* eff
        ist(tr.doc, doc(p("bc")), eq)
      })
    )

    it.effect("fails with tagged errors", () =>
      Effect.gen(function* () {
        const taggedNode = doc(blockquote("<a>", p("x")))
        const splitErr = yield* Effect.flip(new Transform(taggedNode).split(tag(taggedNode, "a")))
        assert.strictEqual(splitErr._tag, "StepError")
        const typeErr = yield* Effect.flip(new Transform(taggedNode).setBlockType(1, 1, schema.nodes.blockquote))
        assert.strictEqual(typeErr._tag, "TransformError")
        const markErr = yield* Effect.flip(new Transform(taggedNode).removeNodeMark(100, schema.marks.em))
        assert.strictEqual(markErr._tag, "TransformError")
        const posErr = yield* Effect.flip(
          new Transform(taggedNode).replaceRange(
            0,
            100,
            Slice.empty.content.size ? Slice.empty : new Slice(Fragment.from(p("y")), 0, 0)
          )
        )
        assert.strictEqual(posErr._tag, "PositionError")
        const wrapErr = yield* Effect.flip(
          new Transform(doc(p("<a>x"))).wrap(getSome(doc(p("x")).resolveUnsafe(1).blockRange()), [
            { type: schema.nodes.paragraph },
            { type: schema.nodes.blockquote }
          ])
        )
        assert.strictEqual(wrapErr._tag, "TransformError")
      })
    )
  })
})
