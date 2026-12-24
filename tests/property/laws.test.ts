// Laws checked over generated documents (tests/property/generate.ts). A
// failure prints the seed and the shrunk choices; pin each fixed counterexample
// as a plain example test beside the codec's own suite.
import { it } from "@effect/vitest"
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Schema from "effect/Schema"
import { assert, describe } from "vite-plus/test"
import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  schema as mdSchema
} from "@thomasfosterau/effect-richtext/Markdown"
import type { Node, NodeRange } from "@thomasfosterau/effect-richtext/Model"
import { DocJSONSchema, Fragment, nodeFromJSON } from "@thomasfosterau/effect-richtext/Model"
import { schema as basicSchema } from "@thomasfosterau/effect-richtext/SchemaBasic"
import { eq, schema as listSchema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { diff, Step, Transform } from "@thomasfosterau/effect-richtext/Transform"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { jsonRoundTrip } from "../utils/json.ts"
import { Choices, generateDoc, type GenerateOptions, positionIn } from "./generate.ts"

// `size` lets the choice arrays, and so the documents, grow past a handful of
// nodes. Raise `runs` locally to search harder.
const runs = { arbitrary: { runs: 150, size: 200 }, timeout: 120_000 }

const Position = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_000 }))

// Characters Markdown and HTML escape, and the ones that end or start syntax.
const alphabet = [
  "a",
  "b",
  " ",
  "*",
  "_",
  "`",
  "[",
  "]",
  "<",
  ">",
  "&",
  "#",
  "!",
  ")",
  ".",
  "-",
  "\\",
  "1",
  "~",
  "+",
  "|"
]

const markdownOptions: GenerateOptions = {
  alphabet,
  // Markdown cannot hold an empty textblock or spaces at the ends of a line.
  nonEmptyTextblocks: true,
  noEdgeSpaces: true,
  // A hard break at the end of a paragraph means nothing in CommonMark, and
  // has no delimiters to carry marks of its own.
  innerOnly: ["hard_break"],
  codeMarksOnTextOnly: true,
  attrs: {
    // The parser reads an empty alt as none.
    image: (pick) => ({
      src: ["x.png", "a%20b.png", "x(1).png"][pick(3)] ?? "x.png",
      ...[{}, { alt: "alt" }, { alt: "a]b" }][pick(3)]
    }),
    // The parser percent-encodes destinations, so these are already encoded.
    link: (pick) => ({ href: ["https://x.org", "a%20b", "x(1)", "%3Cx%3E"][pick(4)] ?? "a" }),
    heading: (pick) => ({ level: 1 + pick(6) }),
    ordered_list: (pick) => ({ order: pick(3) }),
    code_block: (pick) => ({ params: ["", "ts", "js x"][pick(3)] ?? "" })
  }
}

const basicOptions: GenerateOptions = {
  // The DOM parser collapses whitespace as HTML does, so text has no spaces.
  alphabet: alphabet.filter((char) => char !== " "),
  attrs: {
    image: (pick) => ({
      src: ["x.png", "https://x.org/a b.png"][pick(2)] ?? "x.png",
      alt: ["alt", 'a"b'][pick(2)] ?? ""
    }),
    link: (pick) => ({ href: ["https://x.org", "/a?b=1&c=2"][pick(2)] ?? "a" }),
    heading: (pick) => ({ level: 1 + pick(6) })
  }
}

const markdownDoc = (choices: ReadonlyArray<number>) =>
  Option.getOrElse(generateDoc(mdSchema.topNodeType, choices, markdownOptions), () => assert.fail("no document"))
const basicDoc = (choices: ReadonlyArray<number>) =>
  Option.getOrElse(generateDoc(basicSchema.topNodeType, choices, basicOptions), () => assert.fail("no document"))

const serialize = (doc: Node<any>) => defaultMarkdownSerializer.serializeUnsafe(doc)

// Whether a list is tight is how Markdown spaces it, which a one-item list,
// or one whose items hold several blocks, does not show.
const untight = (node: Node<any>): Node<any> => {
  if (node.isText) return node
  const content = Fragment.fromArray(node.content.content.map(untight))
  return "tight" in node.attrs
    ? node.type.createUnsafe({ ...node.attrs, tight: false }, content, node.marks)
    : node.copy(content)
}

const rangeOf = (range: Option.Option<NodeRange<any>>) =>
  Option.map(range, ({ depth, end, start }) => ({ start, end, depth }))

const notDoc = (node: Node<any>) => node.type.name !== "doc"

// The steps between two documents, through JSON, turn one into the other.
const testDiff = (start: Node<any>, end: Node<any>, isWord: boolean) => {
  const tr = new Transform(start)
  diff(start, end, { granularity: isWord ? "word" : "character" }).forEach((step) =>
    tr.stepUnsafe(Step.fromJSONUnsafe(start.type.schema, step.toJSON()))
  )
  ist(tr.doc, end, eq)
}

// Characters that share half of their surrogate pair.
const diffOptions: GenerateOptions = { ...basicOptions, alphabet: ["a", "b", " ", "\u{1F600}", "\u{1F601}"] }

const listDoc = (choices: Choices) => getSome(generateDoc(listSchema.topNodeType, choices, diffOptions))

describe("Markdown laws", () => {
  it.prop(
    "serializing what it parsed back gives the same text",
    [Choices],
    ([choices]) => {
      const doc = markdownDoc(choices)
      const text = serialize(doc)
      assert.strictEqual(serialize(defaultMarkdownParser.parseUnsafe(text)), text, doc.toString())
    },
    runs
  )

  it.prop(
    "parsing what it serialized gives the document back",
    [Choices],
    ([choices]) => {
      const doc = markdownDoc(choices)
      const text = serialize(doc)
      assert.isTrue(untight(defaultMarkdownParser.parseUnsafe(text)).eq(untight(doc)), text)
    },
    runs
  )

  it.prop(
    "parsing never throws",
    [Schema.String],
    ([text]) => {
      defaultMarkdownParser.parseUnsafe(text)
    },
    runs
  )
})

describe("HTML laws", () => {
  it.prop(
    "parsing what it serialized gives the document back",
    [Choices],
    ([choices]) => {
      const doc = basicDoc(choices)
      ist(fromHTMLUnsafe(basicSchema, toHTML(doc)), doc, eq)
    },
    runs
  )

  it.prop(
    "parsing never throws",
    [Schema.String],
    ([text]) => {
      fromHTMLUnsafe(basicSchema, text)
    },
    runs
  )
})

describe("JSON laws", () => {
  it.prop(
    "toJSON and nodeFromJSON round-trip",
    [Choices],
    ([choices]) => {
      const doc = markdownDoc(choices)
      ist(nodeFromJSON(mdSchema, jsonRoundTrip(doc.toJSON())), doc, eq)
    },
    runs
  )

  it.prop(
    "the DocJSONSchema codec round-trips",
    [Choices],
    ([choices]) => {
      const codec = DocJSONSchema(basicSchema)
      const json = jsonRoundTrip(basicDoc(choices).toJSON())
      assert.deepStrictEqual<unknown>(Schema.encodeSync(codec)(Schema.decodeUnknownSync(codec)(json)), json)
    },
    runs
  )
})

describe("Transform laws", () => {
  it.prop(
    "a replace inverts, replays its steps, and is found by a diff",
    [Choices, Choices, Position, Position, Position, Position],
    ([choices, sliceChoices, a, b, c, d]) => {
      const doc = basicDoc(choices)
      const source = basicDoc(sliceChoices)
      const [from, to] = Arr.sort([positionIn(doc, a), positionIn(doc, b)], Order.Number)
      const [sliceFrom, sliceTo] = Arr.sort([positionIn(source, c), positionIn(source, d)], Order.Number)
      const tr = new Transform(doc).replaceUnsafe(from ?? 0, to ?? 0, source.sliceUnsafe(sliceFrom, sliceTo))
      tr.doc.checkUnsafe()

      const inverse = new Transform(tr.doc)
      tr.steps
        .map((step, i) => step.invert(tr.docs[i] ?? doc))
        .reverse()
        .forEach((step) => inverse.stepUnsafe(step))
      ist(inverse.doc, doc, eq)

      const replayed = new Transform(doc)
      tr.steps.forEach((step) => replayed.stepUnsafe(step))
      ist(replayed.doc, tr.doc, eq)
      testDiff(doc, tr.doc, a % 2 === 0)
    },
    runs
  )

  it.prop(
    "a diff turns any document into any other",
    [Choices, Choices, Schema.Boolean],
    ([a, b, isWord]) => testDiff(listDoc(a), listDoc(b), isWord),
    runs
  )

  it.prop(
    "blockRange is symmetric in its two positions",
    [Choices, Position, Position],
    ([choices, a, b]) => {
      const doc = basicDoc(choices)
      const $a = doc.resolveUnsafe(positionIn(doc, a))
      const $b = doc.resolveUnsafe(positionIn(doc, b))
      assert.deepStrictEqual(rangeOf($a.blockRange($b, notDoc)), rangeOf($b.blockRange($a, notDoc)))
    },
    runs
  )
})
