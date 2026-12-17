import { describe, expect, it } from "vite-plus/test"
import * as Option from "effect/Option"
import * as Rec from "effect/Record"
import * as Schema from "effect/Schema"
import * as BlockId from "@thomasfosterau/effect-richtext/BlockId"
import { joinBackward, splitBlock } from "@thomasfosterau/effect-richtext/Commands"
import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
import * as Markdown from "@thomasfosterau/effect-richtext/Markdown"
import { DocFromJSON, DocSchema, Fragment, Migration, type Node, Slice } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { EditorState, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { run } from "../commands/apply.ts"

const schema = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }))

const counter = () => {
  let n = 0
  return () => `new${++n}`
}

type Block = { readonly type?: string; readonly id: Option.Option<string>; readonly text: string }

const docOf = (blocks: ReadonlyArray<Block>): Node<any> =>
  schema.nodeFromJSONUnsafe({
    type: "doc",
    content: blocks.map(({ type, id, text }) => ({
      type: type ?? "paragraph",
      attrs: { id: Option.getOrNull(id) },
      content: text === "" ? [] : [{ type: "text", text }]
    }))
  })

const blocksOf = (doc: Node<any>): ReadonlyArray<Block> => {
  const out: Array<Block> = []
  doc.forEach((child) => out.push({ id: Option.fromNullishOr(child.attrs.id), text: child.textContent }))
  return out
}

const stateOf = (doc: Node<any>, pos?: number) => {
  const state = EditorState.createUnsafe({ doc, plugins: [BlockId.blockIdPlugin({ generate: counter() })] })
  return pos === undefined
    ? state
    : state.applyUnsafe(state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, pos)))
}

describe("withBlockIds", () => {
  it("adds the attribute to block nodes only", () => {
    expect(Rec.has(schema.nodes.paragraph.attrs, "id")).toBe(true)
    expect(Rec.has(schema.nodes.heading.attrs, "id")).toBe(true)
    expect(Rec.has(schema.nodes.blockquote.attrs, "id")).toBe(true)
    expect(Rec.has(schema.nodes.doc.attrs, "id")).toBe(false)
    expect(Rec.has(schema.nodes.image.attrs, "id")).toBe(false)
    expect(schema.nodes.paragraph.createUnsafe().attrs.id).toBe(null)
  })

  it("limits ids to the listed types", () => {
    const only = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }, { types: ["heading"] }))
    expect(Rec.has(only.nodes.heading.attrs, "id")).toBe(true)
    expect(Rec.has(only.nodes.paragraph.attrs, "id")).toBe(false)
  })

  it("rejects ids that aren't valid fragments", () => {
    expect(() => docOf([{ id: Option.some("has space"), text: "a" }])).toThrow(/Invalid attributes for node paragraph/)
  })
})

describe("lookup and validation", () => {
  const doc = docOf([
    { id: Option.some("a"), text: "one" },
    { id: Option.some("b"), text: "two" },
    { id: Option.some("a"), text: "three" }
  ])

  it("finds a block by id", () => {
    const found = BlockId.find(doc, "b").pipe(Option.map(({ node, pos }) => [node.textContent, pos]))
    expect(found).toEqual(Option.some(["two", 5]))
    expect(Option.isNone(BlockId.find(doc, "missing"))).toBe(true)
  })

  it("lists ids and duplicates", () => {
    expect(BlockId.ids(doc)).toEqual(["a", "b", "a"])
    expect(BlockId.duplicates(doc)).toEqual(["a"])
  })

  it("fails decoding a document with repeated ids", () => {
    const codec = BlockId.UniqueBlockIds(DocFromJSON(schema))
    expect(() => Schema.decodeSync(codec)(doc.toJSON())).toThrow(/Duplicate block ids: a/)
    const unique = docOf([{ id: Option.some("a"), text: "one" }])
    expect(Schema.decodeSync(codec)(unique.toJSON()).textContent).toBe("one")
  })

  it("assigns missing and repeated ids, keeping the first", () => {
    const assigned = BlockId.assign(docOf([...blocksOf(doc), { id: Option.none(), text: "four" }]), {
      generate: counter()
    })
    expect(BlockId.ids(assigned)).toEqual(["a", "b", "new1", "new2"])
    expect(BlockId.duplicates(assigned)).toEqual([])
  })

  it("returns the same document when nothing changes", () => {
    const unique = docOf([{ id: Option.some("a"), text: "one" }])
    expect(BlockId.assign(unique)).toBe(unique)
  })

  it("generates valid ids", () => {
    const id = BlockId.generate()
    expect(id).toMatch(/^[a-z0-9]{10}$/)
    expect(Schema.is(BlockId.BlockIdString)(id)).toBe(true)
  })
})

const two = () =>
  docOf([
    { id: Option.some("a"), text: "hello" },
    { id: Option.some("b"), text: "world" }
  ])

describe("blockIdPlugin", () => {
  it("keeps ids through content edits", () => {
    const state = stateOf(two())
    const next = state.applyUnsafe(state.tr.insertTextUnsafe("!", 6))
    expect(blocksOf(next.doc)).toEqual([
      { id: Option.some("a"), text: "hello!" },
      { id: Option.some("b"), text: "world" }
    ])
  })

  it("keeps the id on the first half of a split", () => {
    const next = run(stateOf(two(), 3), splitBlock)
    expect(blocksOf(next.doc)).toEqual([
      { id: Option.some("a"), text: "he" },
      { id: Option.some("new1"), text: "llo" },
      { id: Option.some("b"), text: "world" }
    ])
  })

  it("keeps the first block's id on a join", () => {
    const next = run(stateOf(two(), 8), joinBackward)
    expect(blocksOf(next.doc)).toEqual([{ id: Option.some("a"), text: "helloworld" }])
  })

  it("gives a duplicated block a fresh id, wherever it lands", () => {
    const state = stateOf(two())
    const copy = state.doc.childUnsafe(0)
    const before = state.applyUnsafe(state.tr.insertUnsafe(0, copy))
    expect(blocksOf(before.doc)).toEqual([
      { id: Option.some("new1"), text: "hello" },
      { id: Option.some("a"), text: "hello" },
      { id: Option.some("b"), text: "world" }
    ])
    const after = state.applyUnsafe(state.tr.insertUnsafe(state.doc.content.size, copy))
    expect(BlockId.ids(after.doc)).toEqual(["a", "b", "new2"])
  })

  it("gives new blocks without an id one", () => {
    const state = stateOf(two())
    const next = state.applyUnsafe(state.tr.insertUnsafe(0, schema.nodes.paragraph.createUnsafe()))
    expect(BlockId.ids(next.doc)).toEqual(["new1", "a", "b"])
  })

  it("leaves documents without changes alone", () => {
    const state = stateOf(docOf([{ id: Option.none(), text: "x" }]))
    const next = state.applyUnsafe(state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, 1)))
    expect(BlockId.ids(next.doc)).toEqual([])
    const assigned = BlockId.assignTransaction(state, { generate: counter() })
    expect(assigned.pipe(Option.map((tr) => BlockId.ids(state.applyUnsafe(tr).doc)))).toEqual(Option.some(["new1"]))
    expect(Option.isNone(BlockId.assignTransaction(stateOf(two())))).toBe(true)
  })

  it("strips ids from pasted slices", () => {
    const slice = new Slice(Fragment.from(two().childUnsafe(0)), 0, 0)
    const stripped = BlockId.stripSlice(slice)
    expect(stripped.content.firstChild.pipe(Option.map((node) => node.attrs.id))).toEqual(Option.some(null))
    expect(stripped.content.textBetween(0, stripped.content.size)).toBe("hello")
  })
})

describe("round-trips", () => {
  const doc = docOf([
    { id: Option.some("intro"), text: "Hello" },
    { type: "heading", id: Option.some("part-1"), text: "Part" }
  ])

  it("keeps ids in JSON", () => {
    expect(schema.nodeFromJSONUnsafe(doc.toJSON()).eq(doc)).toBe(true)
  })

  it("renders ids as HTML id attributes and parses them back", () => {
    const html = toHTML(doc)
    expect(html).toContain('<p id="intro">Hello</p>')
    expect(html).toContain('id="part-1"')
    expect(fromHTMLUnsafe(schema, html).eq(doc)).toBe(true)
  })

  it("uses a data attribute for other attribute names", () => {
    const named = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes, marks }, { attribute: "blockId" }))
    const paragraph = named.nodeFromJSONUnsafe({
      type: "doc",
      content: [{ type: "paragraph", attrs: { blockId: "x" }, content: [{ type: "text", text: "a" }] }]
    })
    const html = toHTML(paragraph)
    expect(html).toBe('<p data-blockId="x">a</p>'.replace("blockId", "blockid"))
    expect(BlockId.ids(fromHTMLUnsafe(named, html), { attribute: "blockId" })).toEqual(["x"])
  })

  it("writes and reads Markdown markers on paragraphs and headings", () => {
    const mdSchema = DocSchema.makeUnsafe(BlockId.withBlockIds({ nodes: Markdown.nodes, marks: Markdown.marks }))
    const parser = new Markdown.MarkdownParser(
      mdSchema,
      Markdown.defaultMarkdownParser.tokenizer,
      Markdown.defaultMarkdownParser.tokens
    )
    const serializer = new Markdown.MarkdownSerializer(
      BlockId.markdownNodes(Markdown.defaultMarkdownSerializer.nodes),
      Markdown.defaultMarkdownSerializer.marks
    )
    const source = mdSchema.nodeFromJSONUnsafe({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1, id: "top" }, content: [{ type: "text", text: "Title" }] },
        { type: "paragraph", attrs: { id: "p1" }, content: [{ type: "text", text: "Some text" }] },
        {
          type: "blockquote",
          attrs: { id: "q" },
          content: [{ type: "paragraph", attrs: { id: "p2" }, content: [{ type: "text", text: "Quoted" }] }]
        }
      ]
    })
    const markdown = serializer.serializeUnsafe(source)
    expect(markdown).toBe("# Title ^top\n\nSome text ^p1\n\n> Quoted ^p2")
    const parsed = BlockId.fromMarkdownMarkers(parser.parseUnsafe(markdown))
    expect(BlockId.ids(parsed)).toEqual(["top", "p1", "p2"])
    expect(parsed.textContent).toBe(source.textContent)
  })

  it("migrates stored documents without ids", () => {
    const documents = Migration.versioned({
      version: 2,
      steps: [Migration.step(2, BlockId.migrate(["paragraph"], { generate: counter() }))],
      document: DocFromJSON(schema)
    })
    const old = { version: 1, doc: { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph" }] } }
    expect(BlockId.ids(Schema.decodeSync(documents.codec)(old))).toEqual(["new1", "new2"])
  })
})
