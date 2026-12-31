// Ported from prosemirror-transform/test/test-structure.ts (MIT, Marijn Haverbeke and others).
// Changes: imports only (ProseMirror packages -> @thomasfosterau/effect-richtext/compat/*, ist ->
// ../../utils/ist.ts, mocha describe/it -> @effect/vitest; type-only imports
// marked as such) and dprint formatting.
import { describe, it } from "@effect/vitest"
import type { Node } from "@thomasfosterau/effect-richtext/compat/model"
import { Schema, Slice } from "@thomasfosterau/effect-richtext/compat/model"
import { eq, schema as baseSchema } from "@thomasfosterau/effect-richtext/compat/test-builder"
import { canSplit, findWrapping, liftTarget, Transform } from "@thomasfosterau/effect-richtext/compat/transform"
import ist from "../../utils/ist.ts"
import { present } from "../../utils/present.ts"

const schema = new Schema({
  nodes: {
    doc: { content: "head? block* sect* closing?" },
    para: { content: "text*", group: "block" },
    head: { content: "text*", marks: "" },
    figure: { content: "caption figureimage", group: "block" },
    quote: { content: "block+", group: "block" },
    figureimage: {},
    caption: { content: "text*", marks: "" },
    sect: { content: "head block* sect*" },
    closing: { content: "text*" },
    text: present(baseSchema.spec.nodes.get("text")),

    fixed: { content: "head para closing", group: "block" }
  },
  marks: {
    em: {}
  }
})

function n(name: string, ...content: Node[]) {
  return schema.nodes[name].create(null, content)
}
function t(str: string, em = false) {
  return schema.text(str, em ? [schema.mark("em")] : null)
}

const doc = n(
  "doc", // 0
  n("head", t("Head")), // 6
  n("para", t("Intro")), // 13
  n(
    "sect", // 14
    n("head", t("Section head")), // 28
    n(
      "sect", // 29
      n("head", t("Subsection head")), // 46
      n("para", t("Subtext")), // 55
      n(
        "figure", // 56
        n("caption", t("Figure caption")), // 72
        n("figureimage")
      ), // 74
      n("quote", n("para", t("!")))
    )
  ), // 81
  n(
    "sect", // 82
    n("head", t("S2")), // 86
    n("para", t("Yes"))
  ), // 92
  n("closing", t("fin"))
) // 97

function range(pos: number, end?: number) {
  return doc.resolve(pos).blockRange(end == null ? undefined : doc.resolve(end))
}

function yesInCansplit(pos: number, depth?: number, after?: string) {
  return () => ist(canSplit(doc, pos, depth, after == null ? undefined : [{ type: schema.nodes[after] }]))
}

function noInCansplit(pos: number, depth?: number, after?: string) {
  return () => ist(!canSplit(doc, pos, depth, after == null ? undefined : [{ type: schema.nodes[after] }]))
}

describe("canSplit", () => {
  it("can't at start", noInCansplit(0))
  it("can't in head", noInCansplit(3))
  it("can by making head a para", yesInCansplit(3, 1, "para"))
  it("can't on top level", noInCansplit(6))
  it("can in regular para", yesInCansplit(8))
  it("can't at start of section", noInCansplit(14))
  it("can't in section head", noInCansplit(17))
  it("can if also splitting the section", yesInCansplit(17, 2))
  it("can if making the remaining head a para", yesInCansplit(18, 1, "para"))
  it("can't after the section head", noInCansplit(46))
  it("can in the first section para", yesInCansplit(48))
  it("can't in the figure caption", noInCansplit(60))
  it("can't if it also splits the figure", noInCansplit(62, 2))
  it("can't after the figure caption", noInCansplit(72))
  it("can in the first para in a quote", yesInCansplit(76))
  it("can if it also splits the quote", yesInCansplit(77, 2))
  it("can't at the end of the document", noInCansplit(97))

  it("doesn't return true when the split-off content doesn't fit in the given node type", () => {
    const state = new Schema({
      nodes: schema.spec.nodes
        .addBefore("heading", "title", { content: "text*" })
        .addToEnd("chapter", { content: "title scene+" })
        .addToEnd("scene", { content: "para+" })
        .update("doc", { content: "chapter+" })
    })
    ist(
      !canSplit(
        state.node(
          "doc",
          null,
          state.node("chapter", null, [
            state.node("title", null, state.text("title")),
            state.node("scene", null, state.node("para", null, state.text("scene")))
          ])
        ),
        4,
        1,
        [{ type: state.nodes.scene }]
      )
    )
  })
})

function yesInLifttarget(pos: number) {
  return () => {
    const nodeRange = range(pos)
    ist(nodeRange && liftTarget(nodeRange))
  }
}

function noInLifttarget(pos: number) {
  return () => {
    const nodeRange = range(pos)
    ist(!(nodeRange && liftTarget(nodeRange)))
  }
}

describe("liftTarget", () => {
  it("can't at the start of the doc", noInLifttarget(0))
  it("can't in the heading", noInLifttarget(3))
  it("can't in a subsection para", noInLifttarget(52))
  it("can't in a figure caption", noInLifttarget(70))
  it("can from a quote", yesInLifttarget(76))
  it("can't in a section head", noInLifttarget(86))

  it("notices unliftable content after or before", () => {
    const state = new Schema({
      nodes: {
        doc: { content: "section+" },
        section: { content: "heading? p+" },
        heading: { content: "p+" },
        p: { content: "text*" },
        text: { inline: true }
      }
    })
    const firstNode = state.node("p", null, [state.text("A")])
    const secondNode = state.node("doc", null, [
      state.node("section", null, [state.node("heading", null, [firstNode, firstNode, firstNode]), firstNode])
    ])
    ist(liftTarget(present(secondNode.resolve(3).blockRange())), null)
    ist(liftTarget(present(secondNode.resolve(6).blockRange())), null)
    ist(liftTarget(present(secondNode.resolve(3).blockRange(secondNode.resolve(6)))), null)
    ist(liftTarget(present(secondNode.resolve(9).blockRange())), 1)
  })
})

function yesInFindwrapping(pos: number, end: number, type: string) {
  return () => {
    const nodeRange = range(pos, end)
    ist(nodeRange && findWrapping(nodeRange, schema.nodes[type]))
  }
}

function noInFindwrapping(pos: number, end: number, type: string) {
  return () => {
    const nodeRange = range(pos, end)
    ist(!nodeRange || !findWrapping(nodeRange, schema.nodes[type]))
  }
}

describe("findWrapping", () => {
  it("can wrap the whole doc in a section", yesInFindwrapping(0, 92, "sect"))
  it("can't wrap a head before a para in a section", noInFindwrapping(4, 4, "sect"))
  it("can wrap a top paragraph in a quote", yesInFindwrapping(8, 8, "quote"))
  it("can't wrap a section head in a quote", noInFindwrapping(18, 18, "quote"))
  it("can wrap a figure in a quote", yesInFindwrapping(55, 74, "quote"))
  it("can't wrap a head in a figure", noInFindwrapping(90, 90, "figure"))
})

function repl(
  doc: Node,
  from: number,
  to: number,
  content: Node | null,
  openStart: number,
  openEnd: number,
  result: Node
) {
  return () => {
    const slice = content ? new Slice(content.content, openStart, openEnd) : Slice.empty
    const tr = new Transform(doc).replace(from, to, slice)
    ist(tr.doc, result, eq)
  }
}

describe("Transform", () => {
  describe("replace", () => {
    it(
      "automatically adds a heading to a section",
      repl(
        n("doc", n("sect", n("head", t("foo")), n("para", t("bar")))),
        6,
        6,
        n("doc", n("sect"), n("sect")),
        1,
        1,
        n("doc", n("sect", n("head", t("foo"))), n("sect", n("head"), n("para", t("bar"))))
      )
    )

    it(
      "suppresses impossible inputs",
      repl(
        n("doc", n("para", t("a")), n("para", t("b"))),
        3,
        3,
        n("doc", n("closing", t("."))),
        0,
        0,
        n("doc", n("para", t("a")), n("para", t("b")))
      )
    )

    it(
      "adds necessary nodes to the left",
      repl(
        n("doc", n("sect", n("head", t("foo")), n("para", t("bar")))),
        1,
        3,
        n("doc", n("sect"), n("sect", n("head", t("hi")))),
        1,
        2,
        n("doc", n("sect", n("head")), n("sect", n("head", t("hioo")), n("para", t("bar"))))
      )
    )

    it(
      "adds a caption to a figure",
      repl(
        n("doc"),
        0,
        0,
        n("doc", n("figure", n("figureimage"))),
        1,
        0,
        n("doc", n("figure", n("caption"), n("figureimage")))
      )
    )

    it(
      "adds an image to a figure",
      repl(
        n("doc"),
        0,
        0,
        n("doc", n("figure", n("caption"))),
        0,
        1,
        n("doc", n("figure", n("caption"), n("figureimage")))
      )
    )

    it(
      "can join figures",
      repl(
        n("doc", n("figure", n("caption"), n("figureimage")), n("figure", n("caption"), n("figureimage"))),
        3,
        8,
        null,
        0,
        0,
        n("doc", n("figure", n("caption"), n("figureimage")))
      )
    )

    it(
      "adds necessary nodes to a parent node",
      repl(
        n("doc", n("sect", n("head"), n("figure", n("caption"), n("figureimage")))),
        7,
        9,
        n("doc", n("para", t("hi"))),
        0,
        0,
        n("doc", n("sect", n("head"), n("figure", n("caption"), n("figureimage")), n("para", t("hi"))))
      )
    )
  })
})
