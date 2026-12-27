import { assert, describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Result from "effect/Result"
import { createListSpec, listMarkdownRules } from "@thomasfosterau/effect-richtext/FlatList"
import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  gfmMarks,
  gfmNodes,
  gfmParser,
  gfmSchema,
  gfmSerializer,
  makeGfmSerializer,
  schema as markdownSchema
} from "@thomasfosterau/effect-richtext/Markdown"
import { Content, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { tableNodes } from "@thomasfosterau/effect-richtext/Tables"

const parser = gfmParser()
const parse = (text: string) => parser.parseUnsafe(text)
const show = (text: string) => parse(text).toString()
const write = (doc: Node<any>) => gfmSerializer.serializeUnsafe(doc)

// Parsing and writing again gives the same document.
const roundTrips = (text: string) => {
  const doc = parse(text)
  expect(parse(write(doc)).eq(doc)).toBe(true)
  return doc
}

describe("GFM strikethrough", () => {
  it("reads and writes ~~ marks", () => {
    expect(show("~~Hi~~ Hello, ~~there~~ world!")).toBe(
      'doc(paragraph(strikethrough("Hi"), " Hello, ", strikethrough("there"), " world!"))'
    )
    expect(write(roundTrips("a ~~b **c**~~ d"))).toBe("a ~~b **c**~~ d")
  })

  it("does not cross paragraphs", () => {
    expect(show("This ~~has a\n\nnew paragraph~~.")).toBe(
      'doc(paragraph("This ~~has a"), paragraph("new paragraph~~."))'
    )
  })

  it("reads one tilde or two", () => {
    expect(show("~one~ ~~two~~ ~~~three~~~")).toBe(
      'doc(paragraph(strikethrough("one"), " ", strikethrough("two"), " ~~~three~~~"))'
    )
  })

  it("escapes literal tildes", () => {
    expect(write(roundTrips("a \\~\\~b\\~\\~ c"))).toBe("a \\~\\~b\\~\\~ c")
  })
})

describe("GFM tables", () => {
  it("reads a table with a header row and alignment", () => {
    const doc = roundTrips("| foo | bar |\n| :-- | --: |\n| baz | `x` |")
    expect(doc.toString()).toBe(
      'doc(table(table_row(table_header(paragraph("foo")), table_header(paragraph("bar"))), ' +
        'table_row(table_cell(paragraph("baz")), table_cell(paragraph(code("x"))))))'
    )
    const aligns: Array<unknown> = []
    doc.descendants((node) => {
      if ("align" in node.attrs) aligns.push(node.attrs.align)
    })
    expect(aligns).toEqual(["left", "right", "left", "right"])
    expect(write(doc)).toBe("| foo | bar |\n| :-- | --: |\n| baz | `x` |")
  })

  it("reads escaped pipes, in text and code", () => {
    const doc = roundTrips("| f\\|oo |\n| --- |\n| `\\|` |")
    expect(doc.toString()).toBe(
      'doc(table(table_row(table_header(paragraph("f|oo"))), table_row(table_cell(paragraph(code("|"))))))'
    )
  })

  it("ends at a blank line or another block", () => {
    expect(show("| abc |\n| --- |\n| bar |\n\nbar")).toBe(
      'doc(table(table_row(table_header(paragraph("abc"))), table_row(table_cell(paragraph("bar")))), paragraph("bar"))'
    )
    expect(show("| abc |\n| --- |\n| bar |\n> bar")).toContain("blockquote(")
  })

  it("is not a table when the delimiter row doesn't match the header", () => {
    expect(show("| abc | def |\n| --- |\n| bar |")).toBe('doc(paragraph("| abc | def | | --- | | bar |"))')
  })

  it("pads short rows and drops cells past the header's", () => {
    expect(show("| a | b |\n| - | - |\n| c |\n| d | e | f |")).toBe(
      'doc(table(table_row(table_header(paragraph("a")), table_header(paragraph("b"))), ' +
        'table_row(table_cell(paragraph("c")), table_cell(paragraph)), ' +
        'table_row(table_cell(paragraph("d")), table_cell(paragraph("e")))))'
    )
  })

  it("writes inline marks, escapes pipes and pads short rows", () => {
    const doc = parse("| a\\|b | **bold** |\n| --- | --- |\n| x |")
    expect(write(doc)).toBe("| a\\|b | **bold** |\n| --- | --- |\n| x |  |")
  })

  it.effect("fails, or falls back, on a table GFM can't express", () =>
    Effect.gen(function* () {
      const { doc, paragraph, table, table_cell, table_row } = gfmSchema.nodes
      const two = table_cell.createUnsafe({}, [
        paragraph.createUnsafe({}, gfmSchema.textUnsafe("a")),
        paragraph.createUnsafe()
      ])
      const merged = table_cell.createUnsafe({ colspan: 2 }, paragraph.createUnsafe({}, gfmSchema.textUnsafe("b")))
      const withTwo = doc.createUnsafe({}, table.createUnsafe({}, table_row.createUnsafe({}, two)))
      const withMerged = doc.createUnsafe({}, table.createUnsafe({}, table_row.createUnsafe({}, merged)))

      const failure = yield* Effect.result(gfmSerializer.serialize(withTwo))
      assert.strictEqual(
        Result.isFailure(failure) && failure.failure.message,
        "Table can't be written as GFM: a cell holds more than one block"
      )
      const reasons: Array<string> = []
      const lenient = makeGfmSerializer({
        tableFallback: (state, _node, reason) => {
          reasons.push(reason)
          state.write("(table)")
        }
      })
      assert.strictEqual(lenient.serializeUnsafe(withMerged), "(table)")
      assert.deepStrictEqual(reasons, ["it has merged cells"])
    })
  )

  it("reads and writes /Tables' nodes, through the table roles", () => {
    const schema = DocSchema.makeUnsafe({
      nodes: {
        ...markdownSchema.spec.nodes,
        ...tableNodes({ tableGroup: "block", cellContent: Content.oneOrMore("block") })
      },
      marks: markdownSchema.spec.marks
    })
    const tablesParser = gfmParser(schema)
    const doc = tablesParser.parseUnsafe("| a | b |\n| --- | --- |\n| *c* | d |")
    expect(doc.toString()).toBe(
      'doc(table(table_row(table_header(paragraph("a")), table_header(paragraph("b"))), ' +
        'table_row(table_cell(paragraph(em("c"))), table_cell(paragraph("d")))))'
    )
    expect(gfmSerializer.serializeUnsafe(doc)).toBe("| a | b |\n| --- | --- |\n| *c* | d |")
  })

  it("keeps a cell's spans and alignment through HTML", () => {
    const { doc, paragraph, table, table_cell, table_row } = gfmSchema.nodes
    const cell = table_cell.createUnsafe({ colspan: 2, rowspan: 3, align: "right" }, paragraph.createUnsafe())
    const before = doc.createUnsafe({}, table.createUnsafe({}, table_row.createUnsafe({}, cell)))
    expect(fromHTMLUnsafe(gfmSchema, toHTML(before)).eq(before)).toBe(true)
  })
})

describe("GFM task lists", () => {
  it("reads checked and unchecked items", () => {
    const doc = roundTrips("- [ ] foo\n- [x] bar\n- [X] baz")
    expect(doc.toString()).toBe(
      'doc(bullet_list(task_item(paragraph("foo")), task_item(paragraph("bar")), task_item(paragraph("baz"))))'
    )
    const checked: Array<unknown> = []
    doc.descendants((node) => {
      if ("checked" in node.attrs) checked.push(node.attrs.checked)
    })
    expect(checked).toEqual([false, true, true])
    expect(write(doc)).toBe("* [ ] foo\n* [x] bar\n* [x] baz")
  })

  it("reads nested task lists and mixes them with plain items", () => {
    expect(show("- [x] foo\n  - [ ] bar\n  - baz\n- [ ] bim")).toBe(
      'doc(bullet_list(task_item(paragraph("foo"), bullet_list(task_item(paragraph("bar")), list_item(paragraph("baz")))), ' +
        'task_item(paragraph("bim"))))'
    )
  })

  it("needs text after the box", () => {
    expect(show("- [ ]\n- [x]")).toBe('doc(bullet_list(list_item(paragraph("[ ]")), list_item(paragraph("[x]"))))')
    expect(show("- [ ]foo")).toBe('doc(bullet_list(list_item(paragraph("[ ]foo"))))')
  })

  it("escapes a box at the start of a plain item", () => {
    const doc = defaultMarkdownParser.parseUnsafe("- \\[x\\] not a task")
    expect(write(doc)).toBe("* \\[x\\] not a task")
    expect(show(write(doc))).toBe('doc(bullet_list(list_item(paragraph("[x] not a task"))))')
  })

  it("reads ordered task items", () => {
    expect(write(roundTrips("1. [x] one\n2. [ ] two"))).toBe("1. [x] one\n2. [ ] two")
  })
})

describe("GFM autolink literals", () => {
  it("links www., scheme and email literals, but not bare domains", () => {
    expect(show("Visit www.commonmark.org/help, https://x.org/a. or foo.com; mail a@b.org")).toBe(
      'doc(paragraph("Visit ", link("www.commonmark.org/help"), ", ", link("https://x.org/a"), ". or foo.com; mail ", link("a@b.org")))'
    )
    const hrefs: Array<unknown> = []
    parse("www.commonmark.org and a@b.org").descendants((node) =>
      node.marks.forEach((mark) => "href" in mark.attrs && hrefs.push(mark.attrs.href))
    )
    expect(hrefs).toEqual(["http://www.commonmark.org", "mailto:a@b.org"])
  })

  // From the GFM spec's examples: the source, and the text of its links.
  it.each([
    ["www.commonmark.org", ["www.commonmark.org"]],
    ["Visit www.commonmark.org/a.b.", ["www.commonmark.org/a.b"]],
    ["(www.google.com/search?q=Markup+(business))", ["www.google.com/search?q=Markup+(business)"]],
    ["www.google.com/search?q=Markup+(business)))", ["www.google.com/search?q=Markup+(business)"]],
    ["www.google.com/search?q=commonmark&hl=en", ["www.google.com/search?q=commonmark&hl=en"]],
    ["www.commonmark.org/he<lp", ["www.commonmark.org/he"]],
    [
      "(Visit https://encrypted.google.com/search?q=Markup+(business))",
      ["https://encrypted.google.com/search?q=Markup+(business)"]
    ],
    ["a.b-c_d@a.b.", ["a.b-c_d@a.b"]],
    ["a.b-c_d@a.b-", []],
    ["a.b-c_d@a.b_", []],
    ["https://a.com foo.com b.org https://b.com", ["https://a.com", "https://b.com"]]
  ])("links the spec's example %s", (text, linked) => {
    const links: Array<unknown> = []
    parse(text).descendants((node) => {
      if (node.marks.some((mark) => mark.type.name === "link")) links.push(node.textContent)
    })
    expect(links).toEqual(linked)
  })

  it("escapes an address that isn't a link, so it doesn't become one", () => {
    const text = "www.x.org, https://x.org, a@b.org and foo.com"
    const doc = defaultMarkdownParser.parseUnsafe(text)
    expect(write(doc)).toBe("www\\.x.org, https\\://x.org, a\\@b.org and foo.com")
    expect(show(write(doc))).toBe(doc.toString())
  })

  it("applies the URL policy", () => {
    expect(show("ftp://example.com/file")).toBe('doc(paragraph("ftp://example.com/file"))')
  })
})

describe("GFM and flat lists", () => {
  it("reads task items as flat list nodes, beside the other extensions", () => {
    const { bullet_list: _bullet, list_item: _item, ordered_list: _ordered, task_item: _task, ...nodes } = gfmNodes
    const schema = DocSchema.makeUnsafe({ nodes: { ...nodes, list: createListSpec() }, marks: gfmMarks })
    const doc = gfmParser(schema, { rules: listMarkdownRules }).parseUnsafe("- [x] ~~a~~\n- b\n\n| c |\n| - |")
    expect(doc.toString()).toBe(
      'doc(list(paragraph(strikethrough("a"))), list(paragraph("b")), table(table_row(table_header(paragraph("c")))))'
    )
    expect(doc.childUnsafe(0).attrs).toMatchObject({ kind: "task", checked: true })
  })
})

describe("GFM footnotes", () => {
  it("reads references and definitions, where they are written", () => {
    const doc = roundTrips("Here[^1] and [^note].\n\n[^1]: One.\n\n[^note]: Two\n\n    paragraphs.\n\nAfter.")
    expect(doc.toString()).toBe(
      'doc(paragraph("Here", footnote_reference, " and ", footnote_reference, "."), ' +
        'footnote_definition(paragraph("One.")), footnote_definition(paragraph("Two"), paragraph("paragraphs.")), paragraph("After."))'
    )
    expect(write(doc)).toBe("Here[^1] and [^note].\n\n[^1]: One.\n\n[^note]: Two\n\n    paragraphs.\n\nAfter.")
  })

  it("matches labels case-insensitively, and leaves undefined references as text", () => {
    expect(show("A[^X] b[^y]\n\n[^x]: note")).toBe(
      'doc(paragraph("A", footnote_reference, " b[^y]"), footnote_definition(paragraph("note")))'
    )
  })

  it("can be turned off, leaving CommonMark's link references", () => {
    expect(gfmParser(gfmSchema, { footnotes: false }).parseUnsafe("A[^1]\n\n[^1]: n").toString()).toBe(
      'doc(paragraph("A", link("^1")))'
    )
  })

  it("refuses labels GFM can't hold", () => {
    const ref = gfmSchema.nodes.footnote_reference.createUnsafe({ label: "two words" })
    const doc = gfmSchema.nodes.doc.createUnsafe({}, gfmSchema.nodes.paragraph.createUnsafe({}, ref))
    expect(() => write(doc)).toThrow("Footnote label")
  })
})

describe("GFM and CommonMark", () => {
  it("leaves the default parser and serializer as they were", () => {
    expect(defaultMarkdownParser.parseUnsafe("~~a~~ | b |\n|-|").toString()).toBe('doc(paragraph("~~a~~ | b | |-|"))')
    expect(defaultMarkdownSerializer.serializeUnsafe(defaultMarkdownParser.parseUnsafe("www.x.org"))).toBe("www.x.org")
  })

  it("reads CommonMark into a schema without the GFM roles", () => {
    expect(gfmParser(markdownSchema).parseUnsafe("~~a~~ - [ ] b").toString()).toBe('doc(paragraph("~~a~~ - [ ] b"))')
  })
})
