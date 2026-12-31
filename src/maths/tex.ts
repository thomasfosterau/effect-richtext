import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as String from "effect/String"
import type { AccentKind, MathNode, MatrixKind, Variant } from "./ast.ts"
import { row } from "./ast.ts"
import {
  accents,
  commandFor,
  functions,
  greek,
  lookup,
  matrixFences,
  operators,
  spaceCommands,
  spaces,
  variantCommands,
  variants
} from "../internal/mathSymbols.ts"

/**
 * TeX that couldn't be read as maths, and where.
 *
 * @since 0.9.0
 * @category errors
 */
export class TexParseError extends Schema.TaggedError<TexParseError, { readonly brand: unique symbol }>()(
  "TexParseError",
  {
    message: Schema.String,
    offset: Schema.Int
  }
) {}

interface Cursor {
  readonly src: string
  pos: number
}

const fail = (cursor: Cursor, message: string): never => {
  throw new TexParseError({ message, offset: cursor.pos })
}

const peek = (cursor: Cursor): string => cursor.src.charAt(cursor.pos)

// The text a sticky pattern matches at the cursor. Matching against
// `src.slice(pos)` instead would copy the rest of the source at every step.
const matchHere = (cursor: Cursor, sticky: RegExp): Option.Option<string> => {
  sticky.lastIndex = cursor.pos
  return Option.map(Option.fromNullishOr(sticky.exec(cursor.src)), (found) => found[0])
}

const commandLetters = /[a-zA-Z]+/y
const environmentName = /[a-z]+/y
const cellEnd = /&|\\\\|\\end\b/y
const numeral = /\d+(?:\.\d+)?|\.\d+/y

const skipSpace = (cursor: Cursor): void => {
  // A tokenizer's inner loop.
  // oxlint-disable-next-line effect/imperative-loops
  while (/\s/.test(peek(cursor))) cursor.pos++
}

const readCommand = (cursor: Cursor): string => {
  cursor.pos++ // the backslash
  const name = Option.getOrElse(matchHere(cursor, commandLetters), () => peek(cursor))
  if (name === "") fail(cursor, "Expected a command name after \\")
  cursor.pos += name.length
  return name
}

const consume = (cursor: Cursor, char: string): void => {
  skipSpace(cursor)
  if (peek(cursor) !== char) fail(cursor, `Expected "${char}"`)
  cursor.pos++
}

const single = (children: ReadonlyArray<MathNode>): MathNode =>
  Array.match(children, {
    onEmpty: () => row([]),
    onNonEmpty: (nodes) => (nodes.length === 1 ? nodes[0] : row(nodes))
  })

// Reads atoms with their scripts until `stop` returns true at the cursor.
const readSequence = (cursor: Cursor, stop: (cursor: Cursor) => boolean): Array<MathNode> => {
  const out: Array<MathNode> = []
  // oxlint-disable-next-line effect/imperative-loops
  for (;;) {
    skipSpace(cursor)
    if (cursor.pos >= cursor.src.length || stop(cursor)) return out
    out.push(readScripts(cursor, readAtom(cursor)))
  }
}

const readGroup = (cursor: Cursor): MathNode => {
  consume(cursor, "{")
  const children = readSequence(cursor, (current) => peek(current) === "}")
  consume(cursor, "}")
  return single(children)
}

// A script or command argument: a group, or a single atom.
const readArgument = (cursor: Cursor): MathNode => {
  skipSpace(cursor)
  if (cursor.pos >= cursor.src.length) fail(cursor, "Expected an argument")
  if (peek(cursor) === "{") return readGroup(cursor)
  if (peek(cursor) === "}") fail(cursor, "Expected an argument")
  return readAtom(cursor)
}

const readScripts = (cursor: Cursor, base: MathNode): MathNode => {
  let sub = Option.none<MathNode>()
  let sup = Option.none<MathNode>()
  let primes = ""
  // oxlint-disable-next-line effect/imperative-loops
  for (;;) {
    skipSpace(cursor)
    const char = peek(cursor)
    if (char === "_" && Option.isNone(sub)) {
      cursor.pos++
      sub = Option.some(readArgument(cursor))
    } else if (char === "^" && Option.isNone(sup)) {
      cursor.pos++
      sup = Option.some(readArgument(cursor))
    } else if (char === "'" && Option.isNone(sup)) {
      cursor.pos++
      primes += "′"
    } else break
  }
  const prime: MathNode = { _tag: "Operator", op: primes }
  const withPrimes =
    primes === ""
      ? sup
      : Option.some(Option.match(sup, { onNone: () => prime, onSome: (mathNode) => row([prime, mathNode]) }))
  if (Option.isSome(sub) && Option.isSome(withPrimes)) {
    return { _tag: "SubSup", base, sub: sub.value, sup: withPrimes.value }
  }
  if (Option.isSome(sub)) return { _tag: "Sub", base, sub: sub.value }
  if (Option.isSome(withPrimes)) return { _tag: "Sup", base, sup: withPrimes.value }
  return base
}

const readDelimiter = (cursor: Cursor): string => {
  skipSpace(cursor)
  const char = peek(cursor)
  if (char === "\\") {
    const name = readCommand(cursor)
    if (name === "{" || name === "}" || name === "|") return name === "|" ? "‖" : name
    return Option.getOrElse(lookup(operators, name), () => fail(cursor, `Unknown delimiter \\${name}`))
  }
  if (char === "") fail(cursor, "Expected a delimiter")
  cursor.pos++
  return char === "." ? "" : char
}

const readText = (cursor: Cursor): MathNode => {
  consume(cursor, "{")
  const start = cursor.pos
  let depth = 0
  // oxlint-disable-next-line effect/imperative-loops
  for (;;) {
    const char = peek(cursor)
    if (char === "") fail(cursor, "Unclosed \\text")
    if (char === "}" && depth === 0) break
    if (char === "{") depth++
    if (char === "}") depth--
    cursor.pos++
  }
  const text = cursor.src.slice(start, cursor.pos)
  cursor.pos++
  return { _tag: "Text", text }
}

const isMatrixKind = (name: string): name is MatrixKind => Option.isSome(lookup(matrixFences, name))
const isAccent = (name: string): name is AccentKind => Option.isSome(lookup(accents, name))

const isEmptyRow = (cells: ReadonlyArray<MathNode>): boolean =>
  cells.length === 1 && Predicate.isTagged(cells[0], "Row") && Array.isReadonlyArrayEmpty(cells[0].children)

const readEnvironment = (cursor: Cursor): MathNode => {
  consume(cursor, "{")
  const name = Option.getOrElse(matchHere(cursor, environmentName), () => "")
  if (!isMatrixKind(name)) return fail(cursor, `Unknown environment ${name}`)
  cursor.pos += name.length
  consume(cursor, "}")
  const rows: Array<Array<MathNode>> = [[]]
  const atEnd = (current: Cursor) => Option.isSome(matchHere(current, cellEnd))
  // oxlint-disable-next-line effect/imperative-loops
  for (;;) {
    const cell = single(readSequence(cursor, atEnd))
    rows[rows.length - 1].push(cell)
    skipSpace(cursor)
    if (peek(cursor) === "&") cursor.pos++
    else if (cursor.src.startsWith("\\\\", cursor.pos)) {
      cursor.pos += 2
      rows.push([])
    } else if (cursor.src.startsWith("\\end", cursor.pos)) {
      cursor.pos += 4
      consume(cursor, "{")
      if (!cursor.src.startsWith(name, cursor.pos)) fail(cursor, `Expected \\end{${name}}`)
      cursor.pos += name.length
      consume(cursor, "}")
      break
    } else fail(cursor, `Unclosed \\begin{${name}}`)
  }
  // A trailing `\\` leaves an empty last row.
  const trimmed = rows.length > 1 && Option.exists(Array.last(rows), isEmptyRow) ? rows.slice(0, -1) : rows
  return { _tag: "Matrix", kind: name, rows: trimmed }
}

const readCommandAtom = (cursor: Cursor): MathNode => {
  const name = readCommand(cursor)
  const symbol = Option.orElse(
    Option.map(lookup(greek, name), (char): MathNode => ({ _tag: "Identifier", name: char })),
    () => Option.map(lookup(operators, name), (char): MathNode => ({ _tag: "Operator", op: char }))
  )
  if (Option.isSome(symbol)) return symbol.value
  if (functions.includes(name)) return { _tag: "Identifier", name }
  const space = lookup(spaces, name)
  if (Option.isSome(space)) return { _tag: "Space", width: space.value }
  if (name === "{" || name === "}" || name === "|" || name === "%" || name === "$" || name === "&" || name === "#") {
    return { _tag: "Operator", op: name === "|" ? "‖" : name }
  }
  if (isAccent(name)) return { _tag: "Accent", accent: name, base: readArgument(cursor) }
  const variant = lookup<Variant>(variants, name)
  if (Option.isSome(variant)) return { _tag: "Styled", variant: variant.value, body: readArgument(cursor) }
  return Match.value(name).pipe(
    Match.whenOr("frac", "dfrac", "tfrac", (): MathNode => {
      const num = readArgument(cursor)
      return { _tag: "Frac", num, den: readArgument(cursor) }
    }),
    Match.when("sqrt", (): MathNode => {
      skipSpace(cursor)
      if (peek(cursor) !== "[") return { _tag: "Sqrt", body: readArgument(cursor) }
      cursor.pos++
      const index = single(readSequence(cursor, (current) => peek(current) === "]"))
      consume(cursor, "]")
      return { _tag: "Root", index, body: readArgument(cursor) }
    }),
    Match.when("left", (): MathNode => {
      const open = readDelimiter(cursor)
      const body = single(readSequence(cursor, (current) => current.src.startsWith("\\right", current.pos)))
      if (!cursor.src.startsWith("\\right", cursor.pos)) fail(cursor, "Expected \\right")
      cursor.pos += "\\right".length
      return { _tag: "Fenced", open, close: readDelimiter(cursor), body }
    }),
    Match.whenOr("text", "textrm", "mbox", () => readText(cursor)),
    Match.when("begin", () => readEnvironment(cursor)),
    Match.orElse(() => fail(cursor, `Unknown command \\${name}`))
  )
}

const readAtom = (cursor: Cursor): MathNode => {
  const char = peek(cursor)
  if (char === "\\") return readCommandAtom(cursor)
  if (char === "{") return readGroup(cursor)
  if (char === "}") return fail(cursor, 'Unexpected "}"')
  if (char === "_" || char === "^") return fail(cursor, `Unexpected "${char}"`)
  const number = matchHere(cursor, numeral)
  if (Option.isSome(number)) {
    cursor.pos += number.value.length
    return { _tag: "Num", value: number.value }
  }
  if (char === "&") fail(cursor, 'Unexpected "&" outside a matrix')
  // A code point, so a letter outside the BMP stays whole.
  const codePoint = globalThis.String.fromCodePoint(cursor.src.codePointAt(cursor.pos) ?? 0)
  cursor.pos += codePoint.length
  if (/\p{L}/u.test(codePoint)) return { _tag: "Identifier", name: codePoint }
  if (char === "~") return { _tag: "Space", width: "thin" }
  return { _tag: "Operator", op: codePoint === "-" ? "−" : codePoint === "*" ? "∗" : codePoint }
}

/**
 * Like `parseTex`, but throws a `TexParseError`.
 *
 * @since 0.9.0
 * @category parsing
 */
export const parseTexUnsafe = (tex: string): MathNode => {
  const cursor: Cursor = { src: tex, pos: 0 }
  const children = readSequence(cursor, (current) => peek(current) === "}")
  if (cursor.pos < tex.length) fail(cursor, 'Unexpected "}"')
  return single(children)
}

/**
 * Read TeX maths (the commonly used subset of LaTeX's maths mode) as a
 * `MathNode`.
 *
 * @since 0.9.0
 * @category parsing
 */
export const parseTex = (tex: string): Result.Result<MathNode, TexParseError> =>
  Result.try({
    try: () => parseTexUnsafe(tex),
    catch: (error) =>
      error instanceof TexParseError ? error : new TexParseError({ message: globalThis.String(error), offset: 0 })
  })

/**
 * Read TeX maths, keeping source that doesn't parse as an `Unparsed`
 * node, so it survives a round trip.
 *
 * @since 0.9.0
 * @category parsing
 */
export const parseTexLenient = (tex: string): MathNode =>
  Result.getOrElse(parseTex(tex), (): MathNode => ({ _tag: "Unparsed", tex }))

// Operators written with a space either side.
const spaced = new RegExp("^[=+−<>≤≥≠≈≡∼≃≅∝→←↔⇒⇐⇔⟹⟺↦×⋅÷±∓∈∉∋⊂⊃⊆⊇∪∩∧∨∘∣]$", "u")

const operatorTex = (op: string): string => {
  if (op === "−") return "-"
  if (op === "∗") return "*"
  if (op === "{" || op === "}" || op === "%" || op === "$" || op === "&" || op === "#") return `\\${op}`
  if (op === "‖") return "\\|"
  if (/^′+$/.test(op)) return "'".repeat(op.length)
  return Option.match(lookup(commandFor, op), { onNone: () => op, onSome: (name) => `\\${name}` })
}

// Joins TeX fragments, with a space where a command name would otherwise
// run into the letters after it.
const concat = (parts: ReadonlyArray<string>): string =>
  Array.mapAccum(
    Array.filter(parts, String.isNonEmpty),
    { space: false, command: false },
    ({ space, command }, part) =>
      [
        { space: part.endsWith(" "), command: /\\[a-zA-Z]+$/.test(part) },
        space && part.startsWith(" ") ? part.slice(1) : command && /^[a-zA-Z]/.test(part) ? ` ${part}` : part
      ] as const
  )[1].join("")

// A command's argument, always braced, so it can't run into the command.
const argument = (node: MathNode): string => `{${toTex(node)}}`

// A script: bare when it is one character.
const script = (node: MathNode): string => {
  const tex = toTex(node)
  return Predicate.isTagged(node, "Row") || globalThis.Array.from(tex).length !== 1 ? `{${tex}}` : tex
}

const scriptBase = (node: MathNode): string => {
  const tex = toTex(node)
  return Predicate.isTagged(node, "Row") ||
    Predicate.isTagged(node, "Sub") ||
    Predicate.isTagged(node, "Sup") ||
    Predicate.isTagged(node, "SubSup")
    ? `{${tex}}`
    : tex
}

const delimiterTex = (delim: string): string =>
  delim === "" ? "." : delim === "{" || delim === "}" ? `\\${delim}` : operatorTex(delim)

const isPrimes = (node: MathNode): boolean => Predicate.isTagged(node, "Operator") && /^′+$/.test(node.op)

const rowChild = (child: MathNode, index: number): string => {
  if (Predicate.isTagged(child, "Row")) return `{${toTex(child)}}`
  if (Predicate.isTagged(child, "Operator") && index > 0 && spaced.test(child.op)) return ` ${operatorTex(child.op)} `
  return toTex(child)
}

const print = (node: MathNode): string =>
  Match.valueTags(node, {
    Identifier: (identifier) =>
      Option.match(lookup(commandFor, identifier.name), {
        onNone: () => (functions.includes(identifier.name) ? `\\${identifier.name}` : identifier.name),
        onSome: (name) => `\\${name}`
      }),
    Num: (num) => num.value,
    Operator: (operator) => operatorTex(operator.op),
    Text: (text) => `\\text{${text.text}}`,
    Space: (space) => spaceCommands[space.width].trim(),
    Row: (value) => concat(Array.map(value.children, rowChild)),
    Frac: (frac) => `\\frac${argument(frac.num)}${argument(frac.den)}`,
    Sqrt: (sqrt) => `\\sqrt${argument(sqrt.body)}`,
    Root: (root) => `\\sqrt[${toTex(root.index)}]${argument(root.body)}`,
    Sub: (sub) => concat([scriptBase(sub.base), `_${script(sub.sub)}`]),
    Sup: (sup) =>
      isPrimes(sup.sup)
        ? concat([scriptBase(sup.base), toTex(sup.sup)])
        : concat([scriptBase(sup.base), `^${script(sup.sup)}`]),
    SubSup: (subSup) => concat([scriptBase(subSup.base), `_${script(subSup.sub)}^${script(subSup.sup)}`]),
    Accent: (accent) => `\\${accent.accent}${argument(accent.base)}`,
    Fenced: (fenced) =>
      concat([
        `\\left${delimiterTex(fenced.open)}`,
        " ",
        toTex(fenced.body),
        " ",
        `\\right${delimiterTex(fenced.close)}`
      ]),
    Matrix: (matrix) => {
      const rows = Array.map(matrix.rows, (cells) => Array.map(cells, toTex).join(" & ")).join(" \\\\ ")
      return `\\begin{${matrix.kind}} ${rows} \\end{${matrix.kind}}`
    },
    Styled: (styled) => `\\${variantCommands[styled.variant]}${argument(styled.body)}`,
    Unparsed: (unparsed) => unparsed.tex
  })

/**
 * Write a `MathNode` as TeX that `parseTex` reads back to the same node.
 *
 * @since 0.9.0
 * @category printing
 */
export const toTex = (node: MathNode): string => print(node).trim()
