// Documents generated from a schema, for property tests. A test draws an
// array of integers, and `generateDoc` turns it into a valid document by
// walking each node's content expression. Shrinking the array shrinks the
// document: an exhausted array ends every node as early as its content allows.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type { ContentMatch, Mark, MarkType, Node, NodeType } from "@thomasfosterau/effect-richtext/Model"
import { Fragment } from "@thomasfosterau/effect-richtext/Model"

/** The integers a property test draws; `generateDoc` reads them in order. */
export const Choices = Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 }))).check(
  Schema.isMaxLength(400)
)
export type Choices = typeof Choices.Type

/** An attribute value the generator sets. */
export type AttrValue = string | number

/** Draws a number below `n` from the choices. */
export type Pick = (n: number) => number

export interface GenerateOptions {
  /** The characters text is made of. */
  readonly alphabet: ReadonlyArray<string>
  /** Attributes for a node type that has required ones, or that a test wants set. */
  readonly attrs?: Readonly<Record<string, (pick: Pick) => Readonly<Record<string, AttrValue>>>>
  /** Node types never generated. */
  readonly exclude?: ReadonlyArray<string>
  /** Mark types never generated. */
  readonly excludeMarks?: ReadonlyArray<string>
  /** How deep blocks nest below the top node. */
  readonly maxDepth?: number
  /** Give every textblock some text, for formats that drop empty ones (Markdown). */
  readonly nonEmptyTextblocks?: boolean
  /** Keep spaces off the ends of text nodes, for formats that trim them (Markdown). */
  readonly noEdgeSpaces?: boolean
  /**
   * Inline node types kept off the ends of a textblock, carrying only the
   * marks both neighbours share (Markdown's hard break, which has no
   * delimiters of its own).
   */
  readonly innerOnly?: ReadonlyArray<string>
  /** Keep code marks (`spec.code`) off inline nodes other than text, as Markdown can't hold them. */
  readonly codeMarksOnTextOnly?: boolean
}

class Reader {
  private index = 0
  constructor(private readonly choices: ReadonlyArray<number>) {}
  /** The next choice below `count`; 0 once the choices run out. */
  pick: Pick = (count) => {
    const choice = this.choices[this.index] ?? 0
    this.index = Math.min(this.index + 1, this.choices.length)
    return count <= 0 ? 0 : choice % count
  }
}

const allowed = (options: GenerateOptions, type: NodeType<any>): boolean =>
  !(options.exclude ?? []).includes(type.name) && (!type.hasRequiredAttrs() || options.attrs?.[type.name] !== undefined)

const textOf = (read: Reader, options: GenerateOptions): string => {
  const text = Array.makeBy(1 + read.pick(6), () => options.alphabet[read.pick(options.alphabet.length)] ?? "a").join(
    ""
  )
  if (options.noEdgeSpaces !== true) return text
  const trimmed = text.trim()
  return trimmed === "" ? "a" : trimmed
}

const marksFor = (
  parent: NodeType<any>,
  read: Reader,
  options: GenerateOptions,
  onText: boolean
): ReadonlyArray<Mark<any>> =>
  Record.values<string, MarkType<any>>(parent.schema.marks)
    .filter(
      (type) =>
        parent.allowsMarkType(type) &&
        !(options.excludeMarks ?? []).includes(type.name) &&
        (onText || options.codeMarksOnTextOnly !== true || type.spec.code !== true)
    )
    .reduce<ReadonlyArray<Mark<any>>>(
      (set, type) =>
        read.pick(3) === 0 ? type.createUnsafe(options.attrs?.[type.name]?.(read.pick)).addToSet(set) : set,
      []
    )

const fill = (type: NodeType<any>, depth: number, read: Reader, options: GenerateOptions): Option.Option<Node<any>> => {
  const attrs = options.attrs?.[type.name]?.(read.pick)
  return Option.flatMap(contentOf(type, depth, read, options), (fragment) => type.createAndFillOption(attrs, fragment))
}

// The next child of a node, or none where its content ends.
const nextChild = (
  type: NodeType<any>,
  match: ContentMatch,
  count: number,
  depth: number,
  read: Reader,
  options: GenerateOptions
): Option.Option<readonly [Node<any>, ContentMatch]> => {
  const maxDepth = options.maxDepth ?? 3
  const maxChildren = type.inlineContent ? 6 : depth >= maxDepth ? 1 : 4
  if (count >= maxChildren) return Option.none()
  const edges = match.next.filter(
    ({ type: child }) => allowed(options, child) && (child.isInline || child.isLeaf || depth < maxDepth)
  )
  // Stop where the content may end, when the choices say so.
  const mustContinue = options.nonEmptyTextblocks === true && type.isTextblock && count === 0
  if (match.validEnd && !mustContinue && read.pick(4) === 0) return Option.none()
  return Option.flatMap(Array.get(edges, read.pick(edges.length)), (edge) => {
    const child = edge.type.isText
      ? Option.some<Node<any>>(type.schema.textUnsafe(textOf(read, options), marksFor(type, read, options, true)))
      : Option.map(fill(edge.type, depth + 1, read, options), (node) =>
          edge.type.isInline ? node.mark(marksFor(type, read, options, false)) : node
        )
    return Option.map(child, (node) => [node, edge.next] as const)
  })
}

const childrenOf = (
  type: NodeType<any>,
  match: ContentMatch,
  depth: number,
  read: Reader,
  options: GenerateOptions,
  children: ReadonlyArray<Node<any>> = []
): readonly [ReadonlyArray<Node<any>>, ContentMatch] =>
  Option.match(nextChild(type, match, children.length, depth, read, options), {
    onNone: () => [children, match] as const,
    onSome: ([child, next]) => childrenOf(type, next, depth, read, options, [...children, child])
  })

function contentOf(
  type: NodeType<any>,
  depth: number,
  read: Reader,
  options: GenerateOptions
): Option.Option<Fragment> {
  const [children, match] = childrenOf(type, type.contentMatch, depth, read, options)
  return Option.map(match.fillBefore(Fragment.empty, true), (rest) =>
    Fragment.fromArray(type.inlineContent ? trimInline(children, options) : children).append(rest)
  )
}

const trimInline = (children: ReadonlyArray<Node<any>>, options: GenerateOptions): ReadonlyArray<Node<any>> => {
  const inner = (node: Node<any>) => (options.innerOnly ?? []).includes(node.type.name)
  const trimmed = Array.dropWhile(Array.reverse(Array.dropWhile(Array.reverse(children), inner)), inner)
  const outer = (nodes: ReadonlyArray<Node<any>>): ReadonlyArray<Mark<any>> =>
    Option.match(
      Array.findFirst(nodes, (node) => !inner(node)),
      { onNone: () => [], onSome: (node) => node.marks }
    )
  return Array.match(trimmed, {
    onEmpty: () =>
      Option.match(Array.head(children), {
        onNone: () => [],
        onSome: (first) => (options.nonEmptyTextblocks === true ? [first.type.schema.textUnsafe("a")] : [])
      }),
    onNonEmpty: (nodes) =>
      nodes.map((node, index) => {
        if (!inner(node)) return node
        const after = outer(nodes.slice(index + 1))
        const shared = outer(Array.reverse(nodes.slice(0, index))).filter(
          (mark) => mark.isInSet(after) && mark.type.spec.code !== true
        )
        return node.mark(shared)
      })
  })
}

/** A valid document of `top`, built from `choices`. */
export const generateDoc = (top: NodeType<any>, choices: Choices, options: GenerateOptions): Option.Option<Node<any>> =>
  Option.map(fill(top, 0, new Reader(choices), options), (node) => {
    node.checkUnsafe()
    return node
  })

/** A position in `doc`, from 0 to its content size. */
export const positionIn = (doc: Node<any>, choice: number): number => choice % (doc.content.size + 1)
