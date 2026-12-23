/// <reference types="node" />
// Writes the Swift package's fixtures: the schema manifest, a sample document
// (stored and render JSON), and step cases recorded from the TypeScript core.
import { writeFileSync, mkdirSync } from "node:fs"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import { Content, DocSchema, Role } from "../../../src/Model.ts"
import { marks, nodes } from "../../../src/SchemaBasic.ts"
import { addListNodes } from "../../../src/SchemaList.ts"
import { tableNodes } from "../../../src/Tables.ts"
import { toManifest, toRenderJSON } from "./manifest.ts"
import { stepCases } from "./steps.ts"

// An app-defined inline atom that is "really" a link, with a custom projection.
const noteLink = Role.make("website/note-link", {
  kind: "inline",
  view: S.Struct({ noteId: S.String, label: S.String })
}).pipe(Role.extend(Role.link, (view) => ({ href: `/notes/${view.noteId}`, title: Option.some(view.label) })))

const schema = DocSchema.makeUnsafe({
  nodes: {
    ...addListNodes(nodes, Content.seq("paragraph", Content.zeroOrMore("block")), "block"),
    ...tableNodes({ tableGroup: "block", cellContent: Content.oneOrMore("block") }),
    note_link: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { noteId: S.String, label: S.String },
      roles: [Role.play(noteLink)]
    },
    // No role at all: a renderer must fall back on structure.
    sidenote: { group: "block", content: Content.oneOrMore("paragraph") }
  },
  marks: { ...marks, highlight: {} }
})

const doc = schema.nodeFromJSONUnsafe({
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Effect Rich Text on iOS" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Plain, " },
        { type: "text", text: "strong", marks: [{ type: "strong" }] },
        { type: "text", text: ", " },
        { type: "text", text: "emphasised", marks: [{ type: "em" }] },
        { type: "text", text: ", " },
        { type: "text", text: "code", marks: [{ type: "code" }] },
        { type: "text", text: ", a " },
        { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://effect.website" } }] },
        { type: "text", text: ", a " },
        { type: "text", text: "highlight", marks: [{ type: "highlight" }] },
        { type: "text", text: " and a note link: " },
        { type: "note_link", attrs: { noteId: "abc", label: "Roles" } },
        { type: "hard_break" },
        { type: "text", text: "After a hard break." }
      ]
    },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "A quote." }] }] },
    {
      type: "bullet_list",
      content: [
        { type: "list_item", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] },
        {
          type: "list_item",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Two" }] },
            {
              type: "ordered_list",
              attrs: { order: 3 },
              content: [
                { type: "list_item", content: [{ type: "paragraph", content: [{ type: "text", text: "Nested" }] }] }
              ]
            }
          ]
        }
      ]
    },
    { type: "code_block", content: [{ type: "text", text: "const x = 1\nconsole.log(x)" }] },
    {
      type: "table",
      content: [
        {
          type: "table_row",
          content: [
            { type: "table_header", content: [{ type: "paragraph", content: [{ type: "text", text: "Role" }] }] },
            { type: "table_header", content: [{ type: "paragraph", content: [{ type: "text", text: "Native" }] }] }
          ]
        },
        {
          type: "table_row",
          content: [
            { type: "table_cell", content: [{ type: "paragraph", content: [{ type: "text", text: "strong" }] }] },
            {
              type: "table_cell",
              content: [{ type: "paragraph", content: [{ type: "text", text: ".stronglyEmphasized" }] }]
            }
          ]
        }
      ]
    },
    { type: "sidenote", content: [{ type: "paragraph", content: [{ type: "text", text: "A node with no role." }] }] },
    { type: "horizontal_rule" },
    { type: "paragraph", content: [{ type: "image", attrs: { src: "https://effect.website/og.png", alt: "Effect" } }] }
  ]
})
doc.checkUnsafe()

const out = new URL("../Sources/EffectRichTextFixtures/Resources/", import.meta.url)
mkdirSync(out, { recursive: true })
writeFileSync(new URL("manifest.json", out), JSON.stringify(toManifest(schema), null, 2) + "\n")
writeFileSync(new URL("doc.json", out), JSON.stringify(doc.toJSON(), null, 2) + "\n")
writeFileSync(new URL("doc.render.json", out), JSON.stringify(toRenderJSON(doc), null, 2) + "\n")
// The step cases are test data only, so they stay out of the fixtures library.
const steps = new URL("../Tests/EffectRichTextTests/Resources/steps/", import.meta.url)
mkdirSync(steps, { recursive: true })
for (const [name, cases] of Object.entries(stepCases(schema))) {
  writeFileSync(new URL(`${name}.json`, steps), JSON.stringify({ cases }) + "\n")
}
