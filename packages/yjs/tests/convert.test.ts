import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import { Content, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { tableNodes } from "@thomasfosterau/effect-richtext/Tables"
import {
  a,
  blockquote,
  br,
  code,
  code_block,
  doc,
  em,
  h1,
  h2,
  hr,
  img,
  li,
  ol,
  p,
  schema,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import { schema as proseMirrorSchema } from "prosemirror-schema-basic"
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from "y-prosemirror"
import * as Y from "yjs"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"

const roundTrip = (node: Node<any>) =>
  Effect.gen(function* () {
    const copy = new Y.Doc()
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(Yjs.toYDoc(node)))
    const read = yield* Yjs.fromYDoc(node.type.schema, copy)
    assert.deepStrictEqual(read.toJSON(), node.toJSON())
  })

const image = schema.nodes.image.createUnsafe({ src: "a.png", alt: "A", title: "T" })

describe("conversion", () => {
  it.effect("keeps every node and mark of the basic and list schemas", () =>
    Effect.forEach(
      [
        doc(h1("One"), h2(em("Two")), hr(), blockquote(p("quote"), code_block("a\n  b"))),
        doc(ul(li(p("a"), ol(li(p("b"))))), schema.nodes.ordered_list.createUnsafe({ order: 7 }, [li(p("c"))])),
        doc(p("a", em("b", strong("c", code("d"))), br(), a("link"), img(), image), p()),
        // A mark around something other than text.
        doc(p(a(img(), "text"), strong(br())))
      ],
      roundTrip,
      { concurrency: 1, discard: true }
    )
  )

  it.effect("keeps tables", () => {
    const tables = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.oneOrMore("block") },
        paragraph: { group: "block", content: Content.zeroOrMore("text") },
        text: {},
        ...tableNodes({ tableGroup: "block", cellContent: Content.oneOrMore("block") })
      }
    })
    const { doc: top, paragraph, table, table_row, table_cell, table_header } = tables.nodes
    const text = paragraph.createUnsafe({}, [tables.textUnsafe("x")])
    return roundTrip(
      top.createUnsafe({}, [
        table.createUnsafe({}, [
          table_row.createUnsafe({}, [table_header.createUnsafe({ colspan: 2, colwidth: [10, 20] }, [text])]),
          table_row.createUnsafe({}, [table_cell.createUnsafe({}, [text]), table_cell.createUnsafe({}, [text])])
        ])
      ])
    )
  })

  it.effect("keeps marks that overlap, nulls that aren't the default, and encoded attributes", () => {
    const Upper = Schema.String.pipe(
      Schema.decodeTo(Schema.String, {
        decode: SchemaGetter.transform((text: string) => text.toUpperCase()),
        encode: SchemaGetter.transform((text: string) => text.toLowerCase())
      })
    )
    const custom = DocSchema.makeUnsafe({
      nodes: {
        doc: { content: Content.oneOrMore("paragraph") },
        paragraph: {
          content: Content.zeroOrMore("text"),
          attrs: {
            align: { schema: Schema.NullOr(Schema.String), default: "left" },
            tag: { schema: Upper, default: "NONE" }
          }
        },
        text: {}
      },
      marks: { comment: { attrs: { id: Schema.Int }, excludes: "" } }
    })
    const { paragraph } = custom.nodes
    const comment = (id: number) => custom.marks.comment.createUnsafe({ id })
    const node = custom.nodes.doc.createUnsafe({}, [
      paragraph.createUnsafe({ align: null, tag: "LOUD" }, [
        custom.textUnsafe("a", [comment(1)]),
        custom.textUnsafe("b", [comment(1), comment(2)])
      ])
    ])
    return Effect.gen(function* () {
      const ydoc = Yjs.toYDoc(node)
      const [element] = ydoc.getXmlFragment(Yjs.defaultField).toArray()
      assert(element instanceof Y.XmlElement)
      assert.deepStrictEqual<unknown>(element.getAttributes(), { align: null, tag: "loud" })
      assert.isTrue((yield* Yjs.fromYDoc(custom, ydoc)).eq(node))
    })
  })

  it.effect("shares y-prosemirror's format", () =>
    Effect.gen(function* () {
      const node = doc(h1("Title"), p("a", strong("b"), img()), blockquote(p("c")))
      const json = node.toJSON()
      assert.isTrue((yield* Yjs.fromYDoc(schema, prosemirrorJSONToYDoc(proseMirrorSchema, json))).eq(node))
      const theirs = prosemirrorJSONToYDoc(proseMirrorSchema, yDocToProsemirrorJSON(Yjs.toYDoc(node)))
      assert.isTrue((yield* Yjs.fromYDoc(schema, theirs)).eq(node))
    })
  )

  it.effect("reads an empty fragment as an empty document", () =>
    Effect.gen(function* () {
      assert.isTrue((yield* Yjs.fromYDoc(schema, new Y.Doc())).eq(doc(p())))
    })
  )

  it.effect("fails on content that doesn't fit the schema, and leaves it alone", () =>
    Effect.gen(function* () {
      const invalid: ReadonlyArray<(fragment: Y.XmlFragment) => void> = [
        (fragment) => fragment.insert(0, [new Y.XmlElement("unknown")]),
        (fragment) => fragment.insert(0, [new Y.XmlElement("list_item")]),
        (fragment) => {
          const text = new Y.XmlText()
          text.applyDelta([{ insert: "a", attributes: { sparkle: {} } }])
          const paragraph = new Y.XmlElement("paragraph")
          paragraph.insert(0, [text])
          fragment.insert(0, [paragraph])
        }
      ]
      yield* Effect.forEach(
        invalid,
        (write) =>
          Effect.gen(function* () {
            const fragment = new Y.Doc().getXmlFragment("doc")
            write(fragment)
            const error = yield* Effect.flip(Yjs.fromFragment(schema, fragment))
            assert.strictEqual(error._tag, "YjsError")
            assert.strictEqual(fragment.length, 1)
          }),
        { concurrency: 1, discard: true }
      )
    })
  )

  it.effect("changes only what differs in a fragment that has content", () =>
    Effect.gen(function* () {
      const ydoc = Yjs.toYDoc(doc(p("one"), p("two"), p("three")))
      const fragment = ydoc.getXmlFragment(Yjs.defaultField)
      const before = fragment.toArray()
      const next = doc(p("one"), p("two", strong("!")), h1("new"), p("three"))
      Yjs.toFragment(next, fragment)
      const after = fragment.toArray()
      assert.deepStrictEqual(
        [after[0], after[1], after[3]].map((element, index) => element === before[index]),
        [true, true, true]
      )
      assert.isTrue((yield* Yjs.fromFragment(schema, fragment)).eq(next))
    })
  )
})
