// The default serializer falls back on roles, so a schema with its own
// names (ProseKit's, here) serializes without entries of its own.
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import {
  defaultMarkdownSerializer,
  defaultRoleSerializers,
  MarkdownSerializer,
  nodeRole
} from "@thomasfosterau/effect-richtext/Markdown"
import { Content, DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
import { builders } from "@thomasfosterau/effect-richtext/TestBuilder"

const noteLink = Role.make("example/note-link", { kind: "inline", view: S.Struct({ noteId: S.String }) }).pipe(
  Role.extend(Role.link, ({ noteId }) => ({ href: `/notes/${noteId}`, title: Option.some(noteId) }))
)

const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    para: { group: "block", content: Content.zeroOrMore("inline"), roles: [Role.play(Role.paragraph)] },
    title: {
      group: "block",
      content: Content.zeroOrMore("inline"),
      attrs: { depth: { schema: S.Int, default: 1 } },
      roles: [Role.play(Role.heading, { get: ({ depth }) => ({ level: depth }) })]
    },
    codeBlock: {
      group: "block",
      content: Content.zeroOrMore("text"),
      marks: "",
      code: true,
      attrs: { language: { schema: S.String, default: "" } },
      roles: [
        Role.play(Role.codeBlock, {
          get: ({ language }) => ({ language: Option.liftPredicate(language, (l: string) => l !== "") })
        })
      ]
    },
    noteLink: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { noteId: S.String },
      roles: [Role.play(noteLink, { get: ({ noteId }) => ({ noteId }) })]
    },
    widget: { group: "block", atom: true },
    text: { group: "inline" }
  },
  marks: {
    bold: { roles: [Role.play(Role.strong)] },
    italic: { roles: [Role.play(Role.emphasis)] },
    anchor: {
      attrs: { url: S.String },
      roles: [Role.play(Role.link, { get: ({ url }) => ({ href: url, title: Option.none() }) })]
    }
  }
})

const { anchor, bold, codeBlock, doc, italic, noteLink: note, para, title, widget } = builders(schema)

describe("serializing by role", () => {
  it("serializes types by the roles they play", () => {
    const document = doc(
      title({ depth: 2 }, "Roles"),
      para(
        "Some ",
        bold("bold ", italic("text")),
        ", a ",
        anchor({ url: "/a" }, "link"),
        " and ",
        note({ noteId: "n1" })
      ),
      codeBlock({ language: "ts" }, "const a = 1")
    )
    assert.strictEqual(
      defaultMarkdownSerializer.serializeUnsafe(document),
      "## Roles\n\nSome **bold *text***, a [link](/a) and [n1](/notes/n1)\n\n```ts\nconst a = 1\n```"
    )
  })

  it("prefers an entry by name", () => {
    const serializer = new MarkdownSerializer(
      { para: (state) => state.write("(para)") },
      {},
      { roles: defaultRoleSerializers }
    )
    assert.strictEqual(serializer.serializeUnsafe(doc(para("x"))), "(para)")
  })

  it("takes extra role entries", () => {
    const serializer = new MarkdownSerializer(
      {},
      {},
      { roles: { nodes: [nodeRole(Role.heading, (state, _node, { level }) => state.write(`level ${level}`))] } }
    )
    assert.strictEqual(serializer.serializeUnsafe(doc(title({ depth: 3 }, "x"))), "level 3")
  })

  it("still fails in strict mode on a type with no entry", () => {
    assert.throws(() => defaultMarkdownSerializer.serializeUnsafe(doc(widget())), /widget/)
  })

  it("serializes the list and mention roles", () => {
    const listSchema = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.oneOrMore("block") },
        para: { group: "block", content: Content.zeroOrMore("inline"), roles: [Role.play(Role.paragraph)] },
        bulletList: { group: "block", content: Content.oneOrMore("listItem"), roles: [Role.play(Role.bulletList)] },
        orderedList: {
          group: "block",
          content: Content.oneOrMore("listItem"),
          attrs: { first: { schema: S.Int, default: 1 } },
          roles: [Role.play(Role.orderedList, { get: ({ first }) => ({ start: first }) })]
        },
        listItem: { content: Content.oneOrMore("block"), roles: [Role.play(Role.listItem)] },
        mention: {
          group: "inline",
          inline: true,
          atom: true,
          attrs: { label: S.String },
          roles: [Role.play(Role.mention, { get: ({ label }) => ({ kind: "person", id: label, label }) })]
        },
        text: { group: "inline" }
      }
    })
    const b = builders(listSchema)
    const document = b.doc(
      b.bulletList(b.listItem(b.para("a ", b.mention({ label: "Ada" })))),
      b.orderedList({ first: 3 }, b.listItem(b.para("b")), b.listItem(b.para("c")))
    )
    assert.strictEqual(defaultMarkdownSerializer.serializeUnsafe(document), "* a Ada\n\n3. b\n\n4. c")
  })
})
