// How to generate documents that Markdown can hold, and compare them.
import { Fragment, type Node } from "@thomasfosterau/effect-richtext/Model"
import type { GenerateOptions } from "./generate.ts"

// Characters Markdown and HTML escape, and the ones that end or start syntax.
export const alphabet = [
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

export const markdownOptions: GenerateOptions = {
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

// Whether a list is tight is how Markdown spaces it, which a one-item list,
// or one whose items hold several blocks, does not show.
export const untight = (node: Node<any>): Node<any> => {
  if (node.isText) return node
  const content = Fragment.fromArray(node.content.content.map(untight))
  return "tight" in node.attrs
    ? node.type.createUnsafe({ ...node.attrs, tight: false }, content, node.marks)
    : node.copy(content)
}
