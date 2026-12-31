import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import { DocFromJSON, Migration, type NodeJSON, NodeJSONSchema } from "@thomasfosterau/effect-richtext/Model"
import { doc, eq, h1, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"

const text = (value: string, ...marks: ReadonlyArray<{ readonly type: string }>): NodeJSON =>
  marks.length ? { type: "text", text: value, marks } : { type: "text", text: value }

// Version 1 called paragraphs `para` and `strong` `bold`; version 2 renamed
// them; version 3 stored heading levels as strings under `lvl`.
const v1: NodeJSON = {
  type: "doc",
  content: [
    { type: "heading", attrs: { lvl: "1" }, content: [text("T")] },
    { type: "para", content: [text("a "), text("b", { type: "bold" })] }
  ]
}
const v2: NodeJSON = {
  type: "doc",
  content: [
    { type: "heading", attrs: { lvl: "1" }, content: [text("T")] },
    { type: "paragraph", content: [text("a "), text("b", { type: "strong" })] }
  ]
}
const current = doc(h1("T"), p("a ", strong("b")))

const steps = [
  Migration.step(2, Migration.renameNode("para", "paragraph"), Migration.renameMark("bold", "strong")),
  Migration.step(
    3,
    Migration.mapAttrs("heading", ({ lvl, ...rest }) => ({ ...rest, level: Number(lvl) }))
  )
]
const documents = Migration.versioned({ version: 3, steps, document: DocFromJSON(schema) })

describe("Migration", () => {
  it("decodes documents stored at any version in the chain", () => {
    const decode = Schema.decodeUnknownSync(documents.codec)
    ist(decode({ version: 1, doc: v1 }), current, eq)
    ist(decode({ version: 2, doc: v2 }), current, eq)
    ist(decode({ version: 3, doc: current.toJSON() }), current, eq)
    assert.strictEqual(documents.oldest, 1)
  })

  it("encodes at the current version", () => {
    assert.deepStrictEqual(Schema.encodeSync(documents.codec)(current), { version: 3, doc: current.toJSON() })
  })

  it.effect("fails for versions outside the chain", () =>
    Effect.gen(function* () {
      const decode = Schema.decodeUnknownEffect(documents.codec)
      yield* Effect.forEach(
        [0, 4, 1.5],
        (version) =>
          Effect.map(Effect.result(decode({ version, doc: v1 })), (result) =>
            assert.strictEqual(result._tag, "Failure", String(version))
          ),
        { concurrency: 1 }
      )
      const invalid = yield* Effect.result(decode({ version: 2, doc: v1 }))
      assert.strictEqual(invalid._tag, "Failure", "a v1 document stored as v2")
    })
  )

  it("has a codec per version for stores that keep the version apart", () => {
    const at1 = getSome(documents.at(1))
    ist(Schema.decodeSync(at1)(v1), current, eq)
    assert.throws(() => Schema.encodeSync(at1)(current), /current version/)
    const at3 = getSome(documents.at(3))
    assert.deepStrictEqual(Schema.encodeSync(at3)(current), current.toJSON())
    assert.ok(Option.isNone(documents.at(0)))
    assert.ok(Option.isNone(documents.at(4)))
  })

  it("drops the oldest step to stop reading the oldest version", () => {
    const contracted = Migration.versioned({ version: 3, steps: steps.slice(1), document: DocFromJSON(schema) })
    assert.strictEqual(contracted.oldest, 2)
    assert.throws(() => Schema.decodeSync(contracted.codec)({ version: 1, doc: v1 }))
    ist(Schema.decodeSync(contracted.codec)({ version: 2, doc: v2 }), current, eq)
  })

  it("accepts Schema transformations as steps", () => {
    // Version 2 of this store wrapped a bare paragraph in a doc.
    const wrap = NodeJSONSchema.pipe(
      Schema.decodeTo(NodeJSONSchema, {
        decode: SchemaGetter.transform((json: NodeJSON) =>
          json.type === "doc" ? json : { type: "doc", content: [json] }
        ),
        encode: SchemaGetter.forbidden(() => "decode only")
      })
    )
    const wrapped = Migration.versioned({ version: 2, steps: [Migration.step(2, wrap)], document: DocFromJSON(schema) })
    ist(Schema.decodeSync(wrapped.codec)({ version: 1, doc: p("x").toJSON() }), doc(p("x")), eq)
  })

  it("checks that the steps line up", () => {
    const document = DocFromJSON(schema)
    assert.throws(() => Migration.versioned({ version: 3, steps: [steps[0]], document }), /consecutive/)
    assert.throws(() => Migration.versioned({ version: 1, steps, document }))
    assert.throws(() => Migration.step(0, Migration.renameNode("a", "b")), /positive integer/)
    assert.strictEqual(Migration.versioned({ version: 1, steps: [], document }).oldest, 1)
  })

  it("rewrites children before their parents", () => {
    const seen: Array<string> = []
    Migration.rewriteTree(v2, (node) => {
      seen.push(node.type)
      return node
    })
    assert.deepStrictEqual(seen, ["text", "heading", "text", "text", "paragraph", "doc"])
  })

  it("maps attributes, dropping an empty result", () => {
    const drop = Migration.mapAttrs("heading", () => ({}))
    assert.deepStrictEqual(drop({ type: "heading", attrs: { level: 1 } }), { type: "heading" })
    assert.deepStrictEqual(drop({ type: "paragraph", attrs: { x: 1 } }), { type: "paragraph", attrs: { x: 1 } })
  })
})
