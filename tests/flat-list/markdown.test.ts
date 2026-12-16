// Markdown in and out of flat list nodes, and stored JSON compatibility.
import { assert, describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import MarkdownIt from "markdown-it"
import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
import { defineFlatList, listMarkdownTokens, listToMarkdown } from "@thomasfosterau/effect-richtext/FlatList"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer
} from "@thomasfosterau/effect-richtext/Markdown"
import { TextSelection } from "@thomasfosterau/effect-richtext/State"
import { markdown, schema, setupTestingEditor } from "./setup.ts"

const parser = new MarkdownParser(schema, new MarkdownIt("commonmark", { html: false }), {
  ...defaultMarkdownParser.tokens,
  ...listMarkdownTokens
})
const serializer = new MarkdownSerializer(
  { ...defaultMarkdownSerializer.nodes, list: listToMarkdown },
  defaultMarkdownSerializer.marks
)

const t = setupTestingEditor()

describe("listMarkdownTokens", () => {
  it("parses bullet, ordered and task items into list nodes", () => {
    expect(parser.parseUnsafe("- A\n- B\n\n1. C\n\n- [ ] D\n- [x] E").toJSON()).toEqual(
      t
        .doc(
          t.bulletList(t.p("A")),
          t.bulletList(t.p("B")),
          t.orderedList(t.p("C")),
          t.uncheckedTaskList(t.p("D")),
          t.checkedTaskList(t.p("E"))
        )
        .toJSON()
    )
  })

  it("keeps the start number of an ordered list", () => {
    expect(parser.parseUnsafe("3. A\n4. B").toJSON()).toEqual(
      t.doc(t.list({ kind: "ordered", order: 3 }, t.p("A")), t.orderedList(t.p("B"))).toJSON()
    )
  })

  it("nests sub-lists inside the item", () => {
    expect(parser.parseUnsafe("- A\n  - B").toJSON()).toEqual(
      t.doc(t.bulletList(t.p("A"), t.bulletList(t.p("B")))).toJSON()
    )
  })
})

describe("listToMarkdown", () => {
  it.effect.each(["- A\n- B", "1. A\n2. B", "- [ ] A\n- [x] B", "- A\n  - B\n  - C", "3. A\n4. B"])(
    "round-trips %j",
    (text) =>
      Effect.gen(function* () {
        assert.strictEqual(yield* serializer.serialize(yield* parser.parse(text)), text)
      })
  )

  it.effect("writes a list node that starts with a nested list", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* serializer.serialize(markdown`
- - A
        `),
        "- - A"
      )
    })
  )
})

describe("stored JSON", () => {
  // The shape prosemirror-flat-list (and ProseKit's list extension) store.
  const json = {
    type: "doc",
    content: [
      {
        type: "list",
        attrs: { kind: "ordered", order: 3, checked: false, collapsed: false },
        content: [{ type: "paragraph", content: [{ type: "text", text: "Third" }] }]
      },
      {
        type: "list",
        attrs: { kind: "task", order: null, checked: true, collapsed: false },
        content: [{ type: "paragraph", content: [{ type: "text", text: "Done" }] }]
      },
      {
        type: "list",
        attrs: { kind: "toggle", order: null, checked: false, collapsed: true },
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Summary" }] },
          {
            type: "list",
            attrs: { kind: "bullet", order: null, checked: false, collapsed: false },
            content: [{ type: "paragraph", content: [{ type: "text", text: "Hidden" }] }]
          }
        ]
      }
    ]
  }

  it("reads and writes the same JSON", () => {
    const doc = createEditorUnsafe(union(defineBasicExtension(), defineFlatList())).schema.nodeFromJSONUnsafe(json)
    doc.checkUnsafe()
    expect(doc.toJSON()).toEqual(json)
  })
})

describe("defineFlatList", () => {
  const editor = createEditorUnsafe(union(defineBasicExtension(), defineFlatList()))

  it.effect("toggles bullet, ordered and task lists", () =>
    Effect.gen(function* () {
      yield* editor.commands.toggleList({ kind: "bullet" })
      assert.strictEqual(editor.state.doc.childUnsafe(0).toJSON().attrs?.kind, "bullet")
      yield* editor.commands.toggleList({ kind: "ordered" })
      assert.strictEqual(editor.state.doc.childUnsafe(0).toJSON().attrs?.kind, "ordered")
      yield* editor.commands.toggleList({ kind: "ordered" })
      assert.strictEqual(editor.state.doc.childUnsafe(0).type.name, "paragraph")
    })
  )

  it.effect("indents and dedents list items", () =>
    Effect.gen(function* () {
      const item = (text: string) => editor.nodes.list({ kind: "bullet" }, editor.nodes.paragraph(text))
      yield* editor.setContent(editor.nodes.doc(item("A"), item("B")))
      yield* editor.dispatch(editor.state.tr.setSelectionUnsafe(TextSelection.createUnsafe(editor.state.doc, 7)))
      assert.strictEqual(yield* editor.commands.indentList(), true)
      assert.strictEqual(editor.state.doc.childCount, 1)
      assert.strictEqual(yield* editor.commands.dedentList(), true)
      assert.strictEqual(editor.state.doc.childCount, 2)
    })
  )
})
