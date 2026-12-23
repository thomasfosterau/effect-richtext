/**
 * The steps that turn one document into another.
 *
 * @since 0.11.0
 */
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import { type AnySchema, Mark, type Node } from "../Model.ts"
import { compareDeep } from "../model/comparedeep.ts"
import { DocAttrStep } from "./attr_step.ts"
import { changedAttrs, markupSteps } from "./markup_diff.ts"
import { ReplaceStep } from "./replace_step.ts"
import type { Step } from "./step.ts"
import { diffTokens, minUnchanged, type ReplacedRange, type TokenEncoder, tokensBetween } from "./token_diff.ts"

/**
 * Options for `diff`.
 *
 * @since 0.11.0
 * @category models
 */
export interface DiffOptions {
  /**
   * Whether to replace single characters or whole words. Words are easier
   * to read, characters disturb less of the document. Defaults to
   * `"character"`.
   */
  readonly granularity?: "character" | "word"
  /**
   * How many insertions and deletions to look for, counted in characters
   * or words. Between documents that differ more, everything from the
   * first difference to the last is replaced. The time a diff takes grows
   * with the square of this. Defaults to 2500.
   */
  readonly maxDiffSize?: number
}

// Characters are their code units (or a word's string), a node's start is
// the node, and its end is its type's name.
type Token = number | string | Node<any>

const isNodeStart = (token: Token): token is Node<any> => !Predicate.isNumber(token) && !Predicate.isString(token)

// Marks on inline leaf nodes and text, and the attributes of nodes that
// have content, get steps of their own.
const isSameStart = (a: Node<any>, b: Node<any>): boolean =>
  a.type.name === b.type.name &&
  (!a.isLeaf || compareDeep(a.attrs, b.attrs)) &&
  ((a.isLeaf && a.isInline) || Mark.sameSet(a.marks, b.marks))

const encoder: TokenEncoder<Token> = {
  encodeCharacter: (char) => char,
  encodeNodeStart: (node) => node,
  encodeNodeEnd: (node) => `/${node.type.name}`,
  compareTokens: (a, b) => a === b || (isNodeStart(a) && isNodeStart(b) && isSameStart(a, b))
}

// Scripts written without spaces have no words to find this way.
const isWordCharacter = (token: Token): token is number =>
  Predicate.isNumber(token) &&
  /[\p{L}\p{N}\p{M}_]/u.test(String.fromCharCode(token)) &&
  !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(
    String.fromCharCode(token)
  )

interface Tokens {
  readonly tokens: ReadonlyArray<Token>
  /** The position each token starts at, and the end of the last. */
  readonly positions: ReadonlyArray<number>
}

// Join the characters of each word into one token.
const wordsOf = (characters: ReadonlyArray<Token>): Tokens => {
  const tokens: Array<Token> = []
  const positions: Array<number> = []
  let start = 0
  while (start < characters.length) {
    let end = start
    let word = ""
    for (let token = characters[end]; end < characters.length && isWordCharacter(token); token = characters[++end]) {
      word += String.fromCharCode(token)
    }
    positions.push(start)
    tokens.push(word === "" ? characters[start] : word)
    start = Math.max(end, start + 1)
  }
  positions.push(characters.length)
  return { tokens, positions }
}

const wordRanges = (
  a: ReadonlyArray<Token>,
  b: ReadonlyArray<Token>,
  maxSize: number
): ReadonlyArray<ReplacedRange> => {
  const wordsA = wordsOf(a)
  const wordsB = wordsOf(b)
  const options = { maxSize, maxLength: Infinity, minUnchanged: () => 2 }
  return diffTokens(wordsA.tokens, wordsB.tokens, encoder.compareTokens, options).map((range) => ({
    fromA: wordsA.positions[range.fromA],
    toA: wordsA.positions[range.toA],
    fromB: wordsB.positions[range.fromB],
    toB: wordsB.positions[range.toB]
  }))
}

// Diff again inside each range, where fewer characters need to match for
// two changes to stay apart.
const characterRanges = (
  a: ReadonlyArray<Token>,
  b: ReadonlyArray<Token>,
  maxSize: number
): ReadonlyArray<ReplacedRange> => {
  const ranges = diffTokens(a, b, encoder.compareTokens, { maxSize, maxLength: Infinity, minUnchanged })
  if (ranges.length < 2) return ranges
  return Arr.flatMap(ranges, (range) =>
    characterRanges(a.slice(range.fromA, range.toA), b.slice(range.fromB, range.toB), maxSize).map((inner) => ({
      fromA: range.fromA + inner.fromA,
      toA: range.fromA + inner.toA,
      fromB: range.fromB + inner.fromB,
      toB: range.fromB + inner.toB
    }))
  )
}

const splitsPair = (tokens: ReadonlyArray<Token>, index: number): boolean => {
  const before = tokens[index - 1]
  const after = tokens[index]
  return (
    Predicate.isNumber(before) &&
    Predicate.isNumber(after) &&
    before >= 0xd8_00 &&
    before < 0xdc_00 &&
    after >= 0xdc_00 &&
    after < 0xe0_00
  )
}

// Grow a range that starts or ends inside a surrogate pair.
const keepPairs =
  (a: ReadonlyArray<Token>, b: ReadonlyArray<Token>) =>
  (range: ReplacedRange): ReplacedRange => {
    const before = splitsPair(a, range.fromA) || splitsPair(b, range.fromB) ? 1 : 0
    const after = splitsPair(a, range.toA) || splitsPair(b, range.toB) ? 1 : 0
    return {
      fromA: range.fromA - before,
      toA: range.toA + after,
      fromB: range.fromB - before,
      toB: range.toB + after
    }
  }

const join = (first: ReplacedRange, last: ReplacedRange): ReplacedRange => ({
  fromA: first.fromA,
  toA: last.toA,
  fromB: first.fromB,
  toB: last.toB
})

// Whether the same types of node are open at two positions.
const isSameContext = (a: Node<any>, posA: number, b: Node<any>, posB: number): boolean => {
  const $a = a.resolveUnsafe(posA)
  const $b = b.resolveUnsafe(posB)
  return (
    $a.depth === $b.depth &&
    Arr.every(
      Arr.makeBy($a.depth + 1, (depth) => $a.node(depth).type.name === $b.node(depth).type.name),
      (same) => same
    )
  )
}

// Join the ranges that open or close nodes with the ones that balance them.
const balance = (a: Node<any>, b: Node<any>, ranges: ReadonlyArray<ReplacedRange>): ReadonlyArray<ReplacedRange> => {
  const result: Array<ReplacedRange> = []
  let isOpen = false
  ranges.forEach((range) => {
    const last = result.at(-1)
    if (isOpen && last) result[result.length - 1] = join(last, range)
    else result.push(range)
    isOpen = !isSameContext(a, range.toA, b, range.toB)
  })
  return result
}

interface Applied<Sc extends AnySchema> {
  readonly range: ReplacedRange
  readonly step: Step<Sc>
  readonly doc: Node<Sc>
}

// Apply the replacements from first to last, so that everything before
// each is as in `b`. One that leaves a node with content it can't have is
// joined with the next, or at the end with the one before.
const replaceAll = <Sc extends AnySchema>(
  a: Node<Sc>,
  b: Node<Sc>,
  ranges: ReadonlyArray<ReplacedRange>
): ReadonlyArray<Applied<Sc>> => {
  const applied: Array<Applied<Sc>> = []
  let index = 0
  let range = ranges[index]
  while (index < ranges.length) {
    const doc = applied.at(-1)?.doc ?? a
    const { fromA, fromB, toA, toB } = range
    const step = new ReplaceStep(fromB, fromB + toA - fromA, b.sliceUnsafe(fromB, toB))
    const replaced = step.apply(doc).doc
    if (Option.isSome(replaced)) {
      applied.push({ range, step, doc: replaced.value })
      range = ranges[++index]
    } else if (index + 1 < ranges.length) {
      range = join(range, ranges[++index])
    } else {
      const previous = applied.pop()
      // Only a `b` its own schema doesn't allow gets here with nothing left to join.
      if (!previous) return [{ range, step, doc: b }]
      range = join(previous.range, range)
    }
  }
  return applied
}

/**
 * The steps that turn document `a` into `b`: applied to `a` in order, they
 * give a document equal to `b`. Use it to show what changed between two
 * stored revisions, or to bring an open editor up to date with a new
 * version while keeping its selection and undo history.
 *
 * Changed content is replaced, in as few and as small pieces as each
 * step's result being a valid document allows. Marks are added and removed
 * where only they differ, and so are attributes set on nodes with content.
 *
 * Both documents must be valid, of one schema and with the same type of top
 * node.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { diff, Transform } from "@thomasfosterau/effect-richtext/Transform"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const revision = (text: string) =>
 *   schema.nodeFromJSONUnsafe({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] })
 * const before = revision("The quick fox")
 * const after = revision("The slow fox")
 *
 * const steps = diff(before, after, { granularity: "word" })
 * assert.deepStrictEqual(steps.map((step) => step.toJSON()), [
 *   { stepType: "replace", from: 5, to: 10, slice: { content: [{ type: "text", text: "slow" }] } }
 * ])
 *
 * const tr = new Transform(before)
 * steps.forEach((step) => tr.stepUnsafe(step))
 * assert.ok(tr.doc.eq(after))
 * ```
 *
 * @since 0.11.0
 * @category constructors
 */
export const diff = <Sc extends AnySchema>(
  a: Node<Sc>,
  b: Node<Sc>,
  options: DiffOptions = {}
): ReadonlyArray<Step<Sc>> => {
  const tokensA = tokensBetween(a.content, encoder, 0, a.content.size)
  const tokensB = tokensBetween(b.content, encoder, 0, b.content.size)
  const rangesOf = options.granularity === "word" ? wordRanges : characterRanges
  const ranges = rangesOf(tokensA, tokensB, options.maxDiffSize ?? 2500).map(keepPairs(tokensA, tokensB))
  const replaced = replaceAll(a, b, balance(a, b, ranges))
  return [
    ...replaced.map(({ step }) => step),
    ...changedAttrs(a, b).map(({ name, value }) => new DocAttrStep<Sc>(name, value)),
    ...markupSteps(replaced.at(-1)?.doc ?? a, b)
  ]
}
