import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type { DOMOutputSpec } from "../Model.ts"
import type { AccentKind, MathNode, SpaceWidth, Variant } from "./ast.ts"
import { row } from "./ast.ts"
import { accents, lookup, matrixFences, spaceWidths, type Table } from "../internal/mathSymbols.ts"
import { parseTexLenient, toTex } from "./tex.ts"

/**
 * The MathML namespace.
 *
 * @since 0.9.0
 * @category constants
 */
export const mathmlNamespace = "http://www.w3.org/1998/Math/MathML"

/**
 * The `encoding` of the TeX annotation that `mathToDOM` writes and the
 * parse rules read back.
 *
 * @since 0.9.0
 * @category constants
 */
export const texEncoding = "application/x-tex"

// The first code point of each alphabet in Unicode's Mathematical
// Alphanumeric Symbols block, and the letters that live elsewhere.
interface Alphabet {
  readonly upper: number
  readonly lower: number
  readonly digits: Option.Option<number>
  readonly holes: Table
}

const alphabets = {
  bold: { upper: 0x1d400, lower: 0x1d41a, digits: Option.some(0x1d7ce), holes: {} },
  "double-struck": {
    upper: 0x1d538,
    lower: 0x1d552,
    digits: Option.some(0x1d7d8),
    holes: { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }
  },
  script: {
    upper: 0x1d49c,
    lower: 0x1d4b6,
    digits: Option.none(),
    holes: { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" }
  },
  fraktur: {
    upper: 0x1d504,
    lower: 0x1d51e,
    digits: Option.none(),
    holes: { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }
  }
} satisfies { readonly [V in Exclude<Variant, "normal">]: Alphabet }

/**
 * A character in a mathematical alphabet: `styledChar("R", "double-struck")`
 * is `ℝ`. Characters the alphabet doesn't have are returned as they are.
 *
 * @since 0.9.0
 * @category rendering
 */
export const styledChar = (char: string, variant: Variant): string => {
  if (variant === "normal" || globalThis.Array.from(char).length !== 1) return char
  const alphabet: Alphabet = alphabets[variant]
  return Option.getOrElse(lookup(alphabet.holes, char), () => {
    const code = char.charCodeAt(0)
    if (code >= 65 && code <= 90) return String.fromCodePoint(alphabet.upper + code - 65)
    if (code >= 97 && code <= 122) return String.fromCodePoint(alphabet.lower + code - 97)
    return Option.match(alphabet.digits, {
      onNone: () => char,
      onSome: (zero) => (code >= 48 && code <= 57 ? String.fromCodePoint(zero + code - 48) : char)
    })
  })
}

const styledText = (text: string, variant: Variant): string =>
  Array.map(globalThis.Array.from(text), (char) => styledChar(char, variant)).join("")

// Operators whose scripts go under and over them in display maths.
const largeOperators = HashSet.make(
  "∑",
  "∏",
  "∐",
  "⋃",
  "⋂",
  "lim",
  "liminf",
  "limsup",
  "max",
  "min",
  "sup",
  "inf",
  "det",
  "gcd",
  "Pr"
)

const hasLimits = (node: MathNode): boolean =>
  (Predicate.isTagged(node, "Operator") && HashSet.has(largeOperators, node.op)) ||
  (Predicate.isTagged(node, "Identifier") && HashSet.has(largeOperators, node.name))

// A function name as an operator, so its scripts can move.
const limitBase = (node: MathNode, variant: Option.Option<Variant>): DOMOutputSpec =>
  Predicate.isTagged(node, "Identifier")
    ? ["mo", { movablelimits: "true", form: "prefix" }, node.name]
    : toMathMLSpec(node, variant)

const fence = (char: string, form: "prefix" | "postfix"): ReadonlyArray<DOMOutputSpec> =>
  char === "" ? [] : [["mo", { fence: "true", form, stretchy: "true" }, char]]

/**
 * A `MathNode` as the presentation MathML inside a `<math>` element, as a
 * `DOMOutputSpec` whose elements take the MathML namespace from the
 * `<math>` around them.
 *
 * @since 0.9.0
 * @category rendering
 */
export const toMathMLSpec = (node: MathNode, variant: Option.Option<Variant> = Option.none()): DOMOutputSpec => {
  const inner = (child: MathNode) => toMathMLSpec(child, variant)
  const styled = (text: string) =>
    Option.match(variant, { onNone: () => text, onSome: (value) => styledText(text, value) })
  return Match.valueTags(node, {
    Identifier: (identifier): DOMOutputSpec => {
      const name = styled(identifier.name)
      const upright = Option.exists(variant, (value) => value === "normal") && globalThis.Array.from(name).length === 1
      return upright ? ["mi", { mathvariant: "normal" }, name] : ["mi", name]
    },
    Num: (num): DOMOutputSpec => ["mn", styled(num.value)],
    Operator: (operator): DOMOutputSpec => ["mo", operator.op],
    Text: (text): DOMOutputSpec => ["mtext", text.text],
    Space: (space): DOMOutputSpec => ["mspace", { width: spaceWidths[space.width] }],
    Row: (value): DOMOutputSpec => ["mrow", ...Array.map(value.children, inner)],
    Frac: (frac): DOMOutputSpec => ["mfrac", inner(frac.num), inner(frac.den)],
    Sqrt: (sqrt): DOMOutputSpec => ["msqrt", inner(sqrt.body)],
    Root: (root): DOMOutputSpec => ["mroot", inner(root.body), inner(root.index)],
    Sub: (sub): DOMOutputSpec =>
      hasLimits(sub.base)
        ? ["munder", limitBase(sub.base, variant), inner(sub.sub)]
        : ["msub", inner(sub.base), inner(sub.sub)],
    Sup: (sup): DOMOutputSpec =>
      hasLimits(sup.base)
        ? ["mover", limitBase(sup.base, variant), inner(sup.sup)]
        : ["msup", inner(sup.base), inner(sup.sup)],
    SubSup: (subSup): DOMOutputSpec =>
      hasLimits(subSup.base)
        ? ["munderover", limitBase(subSup.base, variant), inner(subSup.sub), inner(subSup.sup)]
        : ["msubsup", inner(subSup.base), inner(subSup.sub), inner(subSup.sup)],
    Accent: (accent): DOMOutputSpec => [
      "mover",
      { accent: "true" },
      inner(accent.base),
      ["mo", { stretchy: "false" }, accents[accent.accent]]
    ],
    Fenced: (value): DOMOutputSpec => [
      "mrow",
      ...fence(value.open, "prefix"),
      inner(value.body),
      ...fence(value.close, "postfix")
    ],
    Matrix: (matrix): DOMOutputSpec => {
      const [open, close] = matrixFences[matrix.kind]
      const table = [
        "mtable",
        matrix.kind === "cases" ? { columnalign: "left" } : {},
        ...Array.map(matrix.rows, (cells) => ["mtr", ...Array.map(cells, (cell) => ["mtd", inner(cell)])])
      ]
      return ["mrow", ...fence(open, "prefix"), table, ...fence(close, "postfix")]
    },
    Styled: (value) => toMathMLSpec(value.body, Option.some(value.variant)),
    Unparsed: (unparsed): DOMOutputSpec => ["merror", ["mtext", unparsed.tex]]
  })
}

/**
 * The `<math>` element for a `MathNode`: its presentation MathML, with
 * its TeX as an annotation so that parsing the HTML back recovers it.
 * Browsers render it without a script.
 *
 * @since 0.9.0
 * @category rendering
 */
export const mathToDOM = (node: MathNode, display: "inline" | "block"): DOMOutputSpec => [
  `${mathmlNamespace} math`,
  { display },
  ["semantics", toMathMLSpec(node), ["annotation", { encoding: texEncoding }, toTex(node)]]
]

const widthOf = (width: Option.Option<string>): SpaceWidth =>
  Option.getOrElse(
    Array.findFirst(Record.toEntries(spaceWidths), ([, value]) => Option.contains(width, value)).pipe(
      Option.map(([name]) => name)
    ),
    (): SpaceWidth => "thin"
  )

const accentOf = (char: string): Option.Option<AccentKind> =>
  Option.map(
    Array.findFirst(Record.toEntries(accents), ([, value]) => value === char),
    ([name]) => name
  )

const isFence = (element: Element): boolean =>
  element.localName === "mo" &&
  (element.getAttribute("fence") === "true" || /^[([{|‖⟨⌊⌈)\]}⟩⌋⌉]$/.test(element.textContent ?? ""))

const matrixKindOf = (open: string, close: string) =>
  Array.findFirst(
    Record.toEntries(matrixFences),
    ([, [output, character]]) => output === open && character === close
  ).pipe(Option.map(([name]) => name))

const children = (element: Element): Array<MathNode> => Array.map(globalThis.Array.from(element.children), fromMathML)

const nth = (element: Element, index: number): MathNode =>
  Option.match(Option.fromNullishOr(element.children[index]), {
    onNone: () => row([]),
    onSome: fromMathML
  })

const one = (nodes: ReadonlyArray<MathNode>): MathNode => (nodes.length === 1 ? nodes[0] : row(nodes))

const fencedMatrix = (open: string, close: string, middle: ReadonlyArray<Element>): Option.Option<MathNode> =>
  middle.length === 1 && middle[0].localName === "mtable"
    ? Option.map(matrixKindOf(open, close), (kind): MathNode => ({ _tag: "Matrix", kind, rows: tableRows(middle[0]) }))
    : Option.none()

// `( … )` around a body: a matrix when the body is one table, otherwise a fenced row.
const fenced = (kids: ReadonlyArray<Element>): Option.Option<MathNode> =>
  Option.flatMap(Option.all([Array.head(kids), Array.last(kids)]), ([first, last]) => {
    if (kids.length < 2 || !isFence(first) || !isFence(last)) return Option.none()
    const open = first.textContent ?? ""
    const close = last.textContent ?? ""
    const middle = kids.slice(1, -1)
    return Option.orElse(fencedMatrix(open, close, middle), () =>
      Option.some<MathNode>({ _tag: "Fenced", open, close, body: one(Array.map(middle, fromMathML)) })
    )
  })

// `{` then a table, with no closing fence: `cases`.
const cases = (kids: ReadonlyArray<Element>): Option.Option<MathNode> =>
  Option.flatMap(Option.all([Array.head(kids), Array.last(kids)]), ([first, last]) =>
    kids.length === 2 && isFence(first) && first.textContent === "{" && last.localName === "mtable"
      ? Option.some<MathNode>({ _tag: "Matrix", kind: "cases", rows: tableRows(last) })
      : Option.none()
  )

const fromRow = (element: Element): MathNode => {
  const kids = globalThis.Array.from(element.children)
  return Option.getOrElse(
    Option.orElse(fenced(kids), () => cases(kids)),
    () => one(Array.map(kids, fromMathML))
  )
}

const tableRows = (table: Element): ReadonlyArray<ReadonlyArray<MathNode>> =>
  Array.map(
    Array.filter(
      globalThis.Array.from(table.children),
      (tr) => tr.localName === "mtr" || tr.localName === "mlabeledtr"
    ),
    (tr) => Array.map(globalThis.Array.from(tr.children), (td) => one(children(td)))
  )

const scripts = (element: Element): MathNode => {
  const base = nth(element, 0)
  return Match.value(element.localName).pipe(
    Match.whenOr("msub", "munder", (): MathNode => ({ _tag: "Sub", base, sub: nth(element, 1) })),
    Match.when("mover", () => overOrAccent(element, base)),
    Match.when("msup", (): MathNode => ({ _tag: "Sup", base, sup: nth(element, 1) })),
    Match.orElse((): MathNode => ({ _tag: "SubSup", base, sub: nth(element, 1), sup: nth(element, 2) }))
  )
}

const overOrAccent = (element: Element, base: MathNode): MathNode => {
  const over = Option.fromNullishOr(element.children[1])
  const accent =
    element.getAttribute("accent") === "true"
      ? Option.flatMap(
          Option.filter(over, (mo) => mo.localName === "mo"),
          (mo) => accentOf(mo.textContent ?? "")
        )
      : Option.none()
  return Option.match(accent, {
    onNone: (): MathNode => ({ _tag: "Sup", base, sup: nth(element, 1) }),
    onSome: (kind): MathNode => ({ _tag: "Accent", accent: kind, base })
  })
}

/**
 * Read presentation MathML as a `MathNode`. A `<math>` or `<semantics>`
 * element with a TeX annotation is read from its TeX; anything else from
 * its elements, keeping what it can't read as rows.
 *
 * @since 0.9.0
 * @category parsing
 */
export const fromMathML = (element: Element): MathNode => {
  const text = element.textContent ?? ""
  return Match.value(element.localName).pipe(
    Match.whenOr("math", "semantics", () => fromRoot(element)),
    Match.when("mi", (): MathNode =>
      element.getAttribute("mathvariant") === "normal" && globalThis.Array.from(text).length === 1
        ? { _tag: "Styled", variant: "normal", body: { _tag: "Identifier", name: text } }
        : { _tag: "Identifier", name: text }
    ),
    Match.when("mn", (): MathNode => ({ _tag: "Num", value: text })),
    Match.when("mo", (): MathNode => ({ _tag: "Operator", op: text })),
    Match.whenOr("mtext", "ms", (): MathNode => ({ _tag: "Text", text })),
    Match.when("mspace", (): MathNode => ({
      _tag: "Space",
      width: widthOf(Option.fromNullishOr(element.getAttribute("width")))
    })),
    Match.when("mfrac", (): MathNode => ({ _tag: "Frac", num: nth(element, 0), den: nth(element, 1) })),
    Match.when("msqrt", (): MathNode => ({ _tag: "Sqrt", body: one(children(element)) })),
    Match.when("mroot", (): MathNode => ({ _tag: "Root", body: nth(element, 0), index: nth(element, 1) })),
    Match.whenOr("msub", "msup", "msubsup", "munder", "mover", "munderover", () => scripts(element)),
    Match.when("mtable", (): MathNode => ({ _tag: "Matrix", kind: "matrix", rows: tableRows(element) })),
    Match.when("merror", (): MathNode => ({ _tag: "Unparsed", tex: text })),
    Match.orElse(() => fromRow(element))
  )
}

const fromRoot = (element: Element): MathNode => {
  const annotation = Array.findFirst(
    globalThis.Array.from(element.querySelectorAll("annotation")),
    (el) => el.getAttribute("encoding") === texEncoding
  )
  if (Option.isSome(annotation)) return parseTexLenient(annotation.value.textContent ?? "")
  const body = Array.filter(
    globalThis.Array.from(element.children),
    (el) => el.localName !== "annotation" && el.localName !== "annotation-xml"
  )
  return one(Array.map(body, fromMathML))
}
