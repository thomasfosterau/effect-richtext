import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Equal from "effect/Equal"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { Content, DocSchema, NodeFromJSON, type NodeSpecs, Slice } from "@thomasfosterau/effect-richtext/Model"
import { doc, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"

describe("model smoke", () => {
  it("builds documents with tags", () => {
    const taggedNode = doc(p("hello <a>world"))
    assert.strictEqual(taggedNode.tag.a, 7)
    assert.strictEqual(taggedNode.textContent, "hello world")
  })

  it.effect("resolves positions", () =>
    Effect.gen(function* () {
      const taggedNode = doc(p("ab"), p(strong("cd")))
      const $pos = yield* taggedNode.resolve(5)
      assert.strictEqual($pos.depth, 1)
      assert.strictEqual($pos.parent.textContent, "cd")
      const err = yield* Effect.flip(taggedNode.resolve(100))
      assert.strictEqual(err._tag, "PositionError")
    })
  )

  it.effect("replaces", () =>
    Effect.gen(function* () {
      const taggedNode = doc(p("on<a>e"), p("t<b>wo"))
      const node = yield* taggedNode.replace(taggedNode.tag.a, taggedNode.tag.b, Slice.empty)
      assert.isTrue(Equal.equals(node, doc(p("onwo"))))
    })
  )

  it.effect("round-trips JSON through an Effect Schema", () =>
    Effect.gen(function* () {
      const taggedNode = doc(p("x", strong("y")))
      const codec = NodeFromJSON(schema)
      const json = yield* Schema.encodeEffect(codec)(taggedNode)
      const back = yield* Schema.decodeEffect(codec)(json)
      assert.isTrue(back.eq(taggedNode))
      const bad = yield* Effect.flip(
        Schema.decodeEffect(codec)({ type: "doc", content: [{ type: "text", text: "x" }] })
      )
      assert.match(bad.message, /Invalid content/)
    })
  )

  it.effect("validates attrs with Effect schemas", () =>
    Effect.gen(function* () {
      const docSchema = yield* DocSchema.make({
        nodes: {
          doc: { content: Content.oneOrMore("heading") },
          heading: {
            content: Content.zeroOrMore("text"),
            attrs: { level: { schema: Schema.Literals([1, 2]), default: 1 } }
          },
          text: {}
        }
      })
      const node = yield* docSchema.nodes.heading.create({ level: 2 })
      assert.strictEqual(node.attrs.level, 2)
      // SAFETY: deliberately ill-typed, to check the runtime error.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      const err = yield* Effect.flip(docSchema.nodes.heading.create({ level: 3 as any }))
      assert.strictEqual(err._tag, "AttributeError")
      assert.isTrue(Option.isSome(docSchema.nodes.doc.contentMatch.defaultType))
    })
  )

  it.effect("reports schema definition errors", () =>
    Effect.gen(function* () {
      // An untyped spec, so the static check (tests/model/schema.types.ts)
      // leaves this one to the runtime.
      const nodes: NodeSpecs = { doc: { content: Content.ref("nope") }, text: {} }
      const err = yield* Effect.flip(DocSchema.make({ nodes }))
      assert.strictEqual(err._tag, "SchemaDefinitionError")
    })
  )
})
