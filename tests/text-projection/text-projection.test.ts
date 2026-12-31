import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
import { DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes, schema as basicSchema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { blockquote, builders, doc, em, h1, hr, img, p, pre } from "@thomasfosterau/effect-richtext/TestBuilder"
import * as TextProjection from "@thomasfosterau/effect-richtext/TextProjection"
import { Choices, generateDoc } from "../property/generate.ts"
import { getSome } from "../utils/option.ts"

const altText: TextProjection.TextProjectionOptions["leafText"] = (node) =>
  node.type.name === "image" ? Option.some("[pic]") : Option.none()

describe("TextProjection", () => {
  it("has a segment for each run, whatever its marks", () => {
    const projection = TextProjection.make(doc(p("a", em("b"), img(), "c"), hr(), blockquote(p("d"))))
    assert.strictEqual(projection.text, "abc\n\nd")
    assert.deepStrictEqual(
      projection.segments.map(({ from, to, textFrom, textTo }) => [from, to, textFrom, textTo]),
      [
        [1, 3, 0, 2],
        [4, 5, 2, 3],
        [9, 10, 5, 6]
      ]
    )
  })

  it("covers a leaf whose text a range cuts through", () => {
    const projection = TextProjection.make(doc(p("a", img(), "b")), { leafText: altText })
    assert.strictEqual(projection.text, "a[pic]b")
    assert.strictEqual(projection.toDocPos(3, 1), 2)
    assert.strictEqual(projection.toDocPos(4, -1), 3)
  })

  it("chooses a side in separators and between runs", () => {
    const projection = TextProjection.make(doc(p("a", img(), "b"), p("c")))
    assert.deepStrictEqual([projection.toDocPos(1, -1), projection.toDocPos(1, 1)], [2, 3])
    assert.deepStrictEqual([projection.toDocPos(3, -1), projection.toDocPos(3, 1)], [4, 6])
    assert.deepStrictEqual([projection.toDocPos(-5), projection.toDocPos(99)], [1, 7])
  })

  it("maps only positions in its blocks", () => {
    const projection = TextProjection.make(doc(p("a"), pre("b"), h1("c")), { blocks: [Role.paragraph, Role.heading] })
    assert.strictEqual(projection.text, "a\n\nc")
    assert.deepStrictEqual(
      [0, 1, 2, 3, 4, 7, 8].map((pos) => Option.getOrElse(projection.fromDocPos(pos), () => -1)),
      [-1, 0, 1, -1, -1, 3, 4]
    )
    assert.strictEqual(TextProjection.make(doc(p("a")), { blocks: Role.heading }).toDocPos(0), 0)
  })

  it("names the closest block with an id", () => {
    const buildersResult = builders(DocSchema.makeUnsafe(withBlockIds({ nodes, marks })))
    const node = buildersResult.doc(
      buildersResult.blockquote({ id: "q" }, buildersResult.paragraph("a"), buildersResult.paragraph({ id: "p" }, "b")),
      buildersResult.paragraph("c")
    )
    assert.deepStrictEqual(
      TextProjection.make(node).blocks.map((block) => Option.getOrElse(block.blockId, () => "")),
      ["q", "p", ""]
    )
  })

  it("puts a block nested in another where it is", () => {
    const buildersResult = builders(
      DocSchema.makeUnsafe({
        nodes: {
          ...nodes,
          footnote: { group: "inline", inline: true, content: "paragraph+", toDOM: () => ["aside", 0] }
        },
        marks
      })
    )
    const node = buildersResult.doc(
      buildersResult.paragraph("a", buildersResult.footnote(buildersResult.paragraph("n")), "b")
    )
    const projection = TextProjection.make(node, { blockSeparator: "|" })
    assert.strictEqual(projection.text, node.textBetween(0, node.content.size, "|"))
    assert.deepStrictEqual(
      projection.blocks.map(({ textFrom, textTo }) => projection.text.slice(textFrom, textTo)),
      ["a|nb", "n"]
    )
    assert.deepStrictEqual(projection.fromDocPos(8), Option.some(4))
  })

  it.prop(
    "agrees with textBetween, and maps every text position there and back",
    [Choices],
    ([choices]) => {
      const node = getSome(
        generateDoc(basicSchema.topNodeType, choices, {
          alphabet: ["a", "b", " "],
          attrs: { image: () => ({ src: "x.png" }), link: () => ({ href: "x" }) }
        })
      )
      const projection = TextProjection.make(node)
      assert.strictEqual(projection.text, node.textBetween(0, node.content.size, "\n\n"))
      projection.segments.forEach(({ from, textFrom, textTo, to }) => {
        assert.strictEqual(
          node.textBetween(projection.toDocPos(textFrom, 1), projection.toDocPos(textTo, -1)),
          projection.text.slice(textFrom, textTo)
        )
        Array.range(from, to).forEach((pos) => {
          const offset = getSome(projection.fromDocPos(pos))
          assert.include([projection.toDocPos(offset, -1), projection.toDocPos(offset, 1)], pos)
        })
      })
    },
    { arbitrary: { runs: 150, size: 200 }, timeout: 120_000 }
  )
})
