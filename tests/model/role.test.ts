import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { Content, DocSchema, Role, SchemaDefinitionError } from "@thomasfosterau/effect-richtext/Model"
import {
  createEditorUnsafe,
  defineBasicExtension,
  defineNodeRoles,
  union
} from "@thomasfosterau/effect-richtext/Extensions"
import { getSome } from "../utils/option.ts"
import { noteLink, schema } from "./role-fixture.ts"

const { nodes } = schema
const link = (href: string) => schema.markUnsafe("link", { href })
const note = (noteId: string, label: string) => schema.nodeUnsafe("note_link", { noteId, label })

// <p>See <a>the docs</a>, [[Roles]] and @Ada.</p>
const doc = schema.nodeUnsafe("doc", undefined, [
  schema.nodeUnsafe("paragraph", undefined, [
    schema.textUnsafe("See "),
    schema.textUnsafe("the ", [link("/docs")]),
    schema.textUnsafe("docs", [link("/docs"), schema.markUnsafe("strong")]),
    schema.textUnsafe(", "),
    note("roles", "Roles"),
    schema.textUnsafe(" and "),
    schema.nodeUnsafe("mention", { userId: "u1", name: "Ada" }),
    schema.textUnsafe(".")
  ])
])

describe("Role", () => {
  it("reads a type through the roles it plays", () => {
    assert.deepStrictEqual(getSome(Role.get(link("/a"), Role.link)), { href: "/a", title: Option.none() })
    assert.deepStrictEqual(getSome(Role.get(note("x", "X"), noteLink)), { noteId: "x", label: "X" })
    assert.isTrue(Option.isNone(Role.get(link("/a"), Role.strong)))
  })

  it("reads a type through the roles its roles extend", () => {
    assert.deepStrictEqual(getSome(Role.get(note("x", "X"), Role.link)), { href: "/notes/x", title: Option.some("X") })
    assert.isTrue(Role.plays(note("x", "X"), Role.link))
    assert.isFalse(Role.plays(note("x", "X"), Role.mention))
  })

  it("lists the types that play a role, in schema order", () => {
    const types = Role.typesOf(schema, Role.link)
    assert.deepStrictEqual(
      types.nodes.map((type) => type.name),
      ["note_link"]
    )
    assert.deepStrictEqual(
      types.marks.map((type) => type.name),
      ["link"]
    )
    assert.strictEqual(Role.typesOf(schema, Role.link), types)
  })

  it("builds with the primary type, which names the role and can set it", () => {
    // The note link plays `link` only through `noteLink`, so it can't be built from a link view.
    assert.strictEqual(getSome(Role.primary(schema, Role.link)).name, "link")
    assert.strictEqual(getSome(Role.primary(schema, noteLink)).name, "note_link")
    const built = getSome(Role.buildUnsafe(schema, Role.mention, { kind: "user", id: "u2", label: "Grace" }))
    assert.deepStrictEqual(built.attrs, { userId: "u2", name: "Grace" })
    assert.isTrue(Option.isNone(Role.primary(schema, Role.codeBlock)))
  })

  it.effect("fails to build with invalid attributes", () =>
    Effect.gen(function* () {
      // Headings play their role with their attributes as the view, and `level` must be an integer.
      const error = yield* Effect.flip(Role.build(schema, Role.heading, { level: 1.5 }))
      assert.strictEqual(error._tag, "AttributeError")
    })
  )

  it("finds every range that plays a role, merging runs of a mark", () => {
    const found = Role.find(doc, Role.link)
    assert.deepStrictEqual(
      found.map(({ from, to, view }) => ({ from, to, href: view.href })),
      [
        { from: 5, to: 13, href: "/docs" },
        { from: 15, to: 16, href: "/notes/roles" }
      ]
    )
    assert.deepStrictEqual(
      Role.find(doc, Role.mention).map(({ view }) => view.label),
      ["Ada"]
    )
  })

  it("rejects a type that can't play a role's kind", () => {
    assert.throws(
      () =>
        DocSchema.makeUnsafe({
          nodes: {
            doc: { content: Content.oneOrMore("paragraph") },
            paragraph: { content: Content.zeroOrMore("text"), roles: [Role.play(Role.link)] },
            text: {}
          }
        }),
      SchemaDefinitionError,
      "paragraph can't play role link, which needs a inline"
    )
  })

  it("rejects a type that plays a role twice", () => {
    assert.throws(
      () =>
        DocSchema.makeUnsafe({
          nodes: { doc: { content: Content.oneOrMore("text") }, text: {} },
          marks: { strong: { roles: [Role.play(Role.strong), Role.play(Role.strong)] } }
        }),
      SchemaDefinitionError,
      "strong plays role strong twice"
    )
  })

  it("has a view Schema that checks projections", () => {
    const isLink = Schema.is(Role.link.view)
    Role.find(doc, Role.link).forEach(({ view }) => assert.isTrue(isLink(view)))
  })
})

describe("defineNodeRoles", () => {
  it("adds a role to a node another extension defines", () => {
    const editor = createEditorUnsafe(
      union(
        defineBasicExtension(),
        defineNodeRoles(
          "image",
          Role.play(Role.link, { get: ({ src }: { readonly src: string }) => ({ href: src, title: Option.none() }) })
        )
      )
    )
    const image = editor.schema.nodeUnsafe("image", { src: "/cat.png" })
    assert.deepStrictEqual(getSome(Role.get(image, Role.link)), { href: "/cat.png", title: Option.none() })
    // The image keeps the roles its own spec gives it.
    assert.strictEqual(getSome(Role.get(image, Role.image)).src, "/cat.png")
  })
})

describe("groups", () => {
  it("lists a schema's types by group, in schema order", () => {
    assert.deepStrictEqual(
      schema.groups.block.map((type) => type.name),
      ["paragraph", "blockquote", "horizontal_rule", "heading", "code_block"]
    )
    assert.includeMembers(
      schema.groups.inline.map((type) => type.name),
      ["text", "note_link", "mention"]
    )
  })

  it("narrows nodes by group", () => {
    const first = doc.childUnsafe(0)
    assert.isTrue(first.isInGroup("block"))
    assert.isFalse(first.isInGroup("inline"))
    assert.isTrue(nodes.mention.isInGroup("inline"))
  })
})
