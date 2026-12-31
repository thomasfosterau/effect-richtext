/**
 * Content expressions describe which children a node type allows.
 *
 * Unlike ProseMirror, which uses a string mini-language
 * (`"paragraph+"`, `"heading block*"`), content is described with
 * typed combinators. The node and group names a combinator refers to
 * are tracked at the type level, so the schema knows which node types
 * may appear inside each node:
 *
 * ```ts
 * import * as assert from "node:assert"
 * import { Content } from "@thomasfosterau/effect-richtext/Model"
 *
 * // A `ContentExpr<"heading" | "block">`
 * const expr = Content.seq("heading", Content.zeroOrMore("block"))
 * assert.strictEqual(Content.format(expr), "heading block*")
 * ```
 *
 * `Content.parse` accepts the ProseMirror string syntax for
 * compatibility, at the cost of losing the type-level information.
 *
 * ```ts
 * import * as assert from "node:assert"
 * import { Content } from "@thomasfosterau/effect-richtext/Model"
 *
 * assert.strictEqual(Content.format(Content.parse("paragraph+")), "paragraph+")
 * ```
 *
 * @since 0.1.0
 */
import * as Array from "effect/Array"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { SchemaDefinitionError } from "./errors.ts"
import { Fragment } from "./fragment.ts"
import type { NodeType } from "./schema.ts"

const TypeId = "~effect-richtext/model/ContentExpr"

/**
 * The unresolved syntax tree of a content expression.
 *
 * @since 0.1.0
 * @category models
 */
export type ExprAST =
  | { readonly _tag: "Choice"; readonly exprs: ReadonlyArray<ExprAST> }
  | { readonly _tag: "Seq"; readonly exprs: ReadonlyArray<ExprAST> }
  | { readonly _tag: "Plus"; readonly expr: ExprAST }
  | { readonly _tag: "Star"; readonly expr: ExprAST }
  | { readonly _tag: "Opt"; readonly expr: ExprAST }
  | { readonly _tag: "Range"; readonly min: number; readonly max: number; readonly expr: ExprAST }
  | { readonly _tag: "Name"; readonly name: string }

/**
 * A content expression referring to the node or group names `Names`.
 *
 * @since 0.1.0
 * @category models
 */
export interface ContentExpr<out Names extends string = string> {
  readonly [TypeId]: { readonly _Refs: (_: never) => Names }
  readonly ast: ExprAST
}

/**
 * Anything that can be used where a content expression is expected: an
 * expression or a bare node/group name.
 *
 * @since 0.1.0
 * @category models
 */
export type ContentInput<Names extends string = string> = ContentExpr<Names> | Names

/**
 * Extract the referenced names from a content input.
 *
 * @since 0.1.0
 * @category type-level
 */
export type Refs<C> = C extends ContentExpr<infer R> ? R : C extends string ? C : never

type SyntaxChar = " " | "+" | "*" | "?" | "|" | "(" | ")" | "{" | "}" | ","

/**
 * The names referenced by a spec's `content` field. Plain strings are
 * ProseMirror content-expression syntax: a bare name is tracked
 * precisely, anything more complex (`"paragraph+"`) is untyped
 * (`string`).
 *
 * @since 0.1.0
 * @category type-level
 */
export type SpecRefs<C> =
  C extends ContentExpr<infer R>
    ? R
    : C extends `${string}${SyntaxChar}${string}`
      ? string
      : C extends string
        ? C
        : never

const variance = { _Refs: (_: never) => _ }

const make = <R extends string>(ast: ExprAST): ContentExpr<R> => ({ [TypeId]: variance, ast })

const toAST = (input: ContentInput): ExprAST => (Predicate.isString(input) ? { _tag: "Name", name: input } : input.ast)

/**
 * @since 0.1.0
 * @category guards
 */
export const isContentExpr = (input: unknown): input is ContentExpr =>
  Predicate.isObjectOrArray(input) && TypeId in input

/**
 * Reference a single node type or group by name.
 *
 * @since 0.1.0
 * @category constructors
 */
export const ref = <const Name extends string>(name: Name): ContentExpr<Name> => make({ _tag: "Name", name })

/**
 * A sequence of expressions that must appear in order.
 *
 * @since 0.1.0
 * @category combinators
 */
export const seq = <const Items extends ReadonlyArray<ContentInput>>(
  ...items: Items
): ContentExpr<Refs<Items[number]>> =>
  items.length === 1 ? make(toAST(items[0])) : make({ _tag: "Seq", exprs: items.map(toAST) })

/**
 * Any one of the given expressions.
 *
 * @since 0.1.0
 * @category combinators
 */
export const choice = <const Items extends ReadonlyArray<ContentInput>>(
  ...items: Items
): ContentExpr<Refs<Items[number]>> =>
  items.length === 1 ? make(toAST(items[0])) : make({ _tag: "Choice", exprs: items.map(toAST) })

/**
 * Zero or more repetitions (`expr*`).
 *
 * @since 0.1.0
 * @category combinators
 */
export const zeroOrMore = <const C extends ContentInput>(item: C): ContentExpr<Refs<C>> =>
  make({ _tag: "Star", expr: toAST(item) })

/**
 * One or more repetitions (`expr+`).
 *
 * @since 0.1.0
 * @category combinators
 */
export const oneOrMore = <const C extends ContentInput>(item: C): ContentExpr<Refs<C>> =>
  make({ _tag: "Plus", expr: toAST(item) })

/**
 * Zero or one occurrence (`expr?`).
 *
 * @since 0.1.0
 * @category combinators
 */
export const optional = <const C extends ContentInput>(item: C): ContentExpr<Refs<C>> =>
  make({ _tag: "Opt", expr: toAST(item) })

/**
 * Between `min` and `max` repetitions (`expr{min,max}`). When `max` is
 * omitted it defaults to `min`; pass `Infinity` for no upper bound.
 *
 * @since 0.1.0
 * @category combinators
 */
export const repeat = <const C extends ContentInput>(item: C, min: number, max: number = min): ContentExpr<Refs<C>> =>
  make({ _tag: "Range", min, max: max === Infinity ? -1 : max, expr: toAST(item) })

/**
 * Parse a ProseMirror-style content expression string, such as
 * `"paragraph block*"`. The referenced names are not tracked at the
 * type level.
 *
 * Syntax errors throw a `SchemaDefinitionError` immediately; unknown names
 * and other semantic errors are reported when the schema is compiled.
 *
 * @since 0.1.0
 * @category constructors
 */
export const parse = (source: string): ContentExpr => {
  const stream = new TokenStream(source)
  if (Option.isNone(stream.next)) return make({ _tag: "Seq", exprs: [] })
  const expr = parseExpr(stream)
  if (Option.isSome(stream.next)) stream.err("Unexpected trailing text")
  return make(expr)
}

/**
 * Render a content expression in ProseMirror's string syntax.
 *
 * @since 0.1.0
 * @category utils
 */
export const format = (expr: ContentInput): string => formatAST(toAST(expr), 0)

const formatAST = (ast: ExprAST, prec: number): string =>
  Match.valueTags(ast, {
    Name: (name) => name.name,
    Choice: (value) => {
      const joinText = value.exprs.map((expr) => formatAST(expr, 1)).join(" | ")
      return prec > 0 ? `(${joinText})` : joinText
    },
    Seq: (value) => {
      const joinText = value.exprs.map((expr) => formatAST(expr, 2)).join(" ")
      return prec > 1 ? `(${joinText})` : joinText
    },
    Plus: (plus) => formatAST(plus.expr, 3) + "+",
    Star: (star) => formatAST(star.expr, 3) + "*",
    Opt: (opt) => formatAST(opt.expr, 3) + "?",
    Range: (range) =>
      formatAST(range.expr, 3) +
      "{" +
      range.min +
      (range.max === range.min ? "" : "," + (range.max < 0 ? "" : range.max)) +
      "}"
  })

const isEmptyAST = (ast: ExprAST) => Predicate.isTagged(ast, "Seq") && Array.isReadonlyArrayEmpty(ast.exprs)

// -----------------------------------------------------------------------------
// String parser (for Content.parse)
// -----------------------------------------------------------------------------

class TokenStream {
  pos = 0
  readonly tokens: Array<string>
  constructor(readonly source: string) {
    this.tokens = source.split(/\s*(?=\b|\W|$)/)
    if (this.tokens[this.tokens.length - 1] === "") this.tokens.pop()
    if (this.tokens[0] === "") this.tokens.shift()
  }
  get next(): Option.Option<string> {
    return Array.get(this.tokens, this.pos)
  }
  eat(tok: string): boolean {
    if (this.tokens[this.pos] === tok) {
      this.pos++
      return true
    }
    return false
  }
  err(str: string): never {
    throw new SchemaDefinitionError({ message: str + " (in content expression '" + this.source + "')" })
  }
}

function parseExpr(stream: TokenStream): ExprAST {
  const exprs = parseChoices(stream)
  return exprs.length === 1 ? exprs[0] : { _tag: "Choice", exprs }
}

function parseChoices(stream: TokenStream): Array<ExprAST> {
  const first = parseExprSeq(stream)
  return stream.eat("|") ? [first, ...parseChoices(stream)] : [first]
}

function parseExprSeq(stream: TokenStream): ExprAST {
  const exprs = parseSeqItems(stream)
  return exprs.length === 1 ? exprs[0] : { _tag: "Seq", exprs }
}

function parseSeqItems(stream: TokenStream): Array<ExprAST> {
  const first = parseExprSubscript(stream)
  const ended = Option.match(stream.next, { onNone: () => true, onSome: (next) => next === ")" || next === "|" })
  return ended ? [first] : [first, ...parseSeqItems(stream)]
}

function parseExprSubscript(stream: TokenStream): ExprAST {
  return parseSuffixes(stream, parseExprAtom(stream))
}

function parseSuffixes(stream: TokenStream, expr: ExprAST): ExprAST {
  if (stream.eat("+")) return parseSuffixes(stream, { _tag: "Plus", expr })
  if (stream.eat("*")) return parseSuffixes(stream, { _tag: "Star", expr })
  if (stream.eat("?")) return parseSuffixes(stream, { _tag: "Opt", expr })
  if (stream.eat("{")) return parseSuffixes(stream, parseExprRange(stream, expr))
  return expr
}

function parseNum(stream: TokenStream): number {
  const next = Option.getOrElse(stream.next, () => stream.err("Expected number, got 'undefined'"))
  if (/\D/.test(next)) stream.err("Expected number, got '" + next + "'")
  stream.pos++
  return Number(next)
}

function parseExprRange(stream: TokenStream, expr: ExprAST): ExprAST {
  const min = parseNum(stream)
  let max = min
  if (stream.eat(",")) {
    if (!Option.contains(stream.next, "}")) max = parseNum(stream)
    else max = -1
  }
  if (!stream.eat("}")) stream.err("Unclosed braced range")
  return { _tag: "Range", min, max, expr }
}

function parseExprAtom(stream: TokenStream): ExprAST {
  if (stream.eat("(")) {
    const expr = parseExpr(stream)
    if (!stream.eat(")")) stream.err("Missing closing paren")
    return expr
  }
  const next = Option.getOrElse(stream.next, () => stream.err("Unexpected token 'undefined'"))
  if (!/\W/.test(next)) {
    stream.pos++
    return { _tag: "Name", name: next }
  }
  return stream.err("Unexpected token '" + next + "'")
}

// -----------------------------------------------------------------------------
// Compilation to a DFA
// -----------------------------------------------------------------------------

type Expr =
  | { readonly type: "choice"; readonly exprs: ReadonlyArray<Expr> }
  | { readonly type: "seq"; readonly exprs: ReadonlyArray<Expr> }
  | { readonly type: "plus"; readonly expr: Expr }
  | { readonly type: "star"; readonly expr: Expr }
  | { readonly type: "opt"; readonly expr: Expr }
  | { readonly type: "range"; readonly min: number; readonly max: number; readonly expr: Expr }
  | { readonly type: "name"; readonly value: NodeType }

/**
 * An edge in the content automaton.
 *
 * @since 0.1.0
 * @category models
 */
export interface MatchEdge {
  readonly type: NodeType
  readonly next: ContentMatch
}

// A step in the breadth-first search of `computeWrapping`: the wrapper
// types entered to reach `match`, outermost first.
type WrapStep = { readonly match: ContentMatch; readonly path: ReadonlyArray<NodeType> }

/**
 * Instances of this class represent a match state of a node type's
 * content expression, and can be used to find out whether further
 * content matches here, and whether a given position is a valid end of
 * the node.
 *
 * @since 0.1.0
 * @category models
 */
export class ContentMatch {
  /** @internal */
  readonly next: Array<MatchEdge> = []
  /** @internal */
  readonly wrapCache: Array<readonly [NodeType, Option.Option<ReadonlyArray<NodeType>>]> = []
  /**
   * This match, in an `Option`: matching returns it, so that content
   * checks, which match every node, don't allocate.
   *
   * @internal
   */
  readonly some: Option.Option<ContentMatch>

  /** @internal */
  constructor(
    /** True when this match state represents a valid end of the node. */
    readonly validEnd: boolean
  ) {
    this.some = Option.some(this)
  }

  /** @internal */
  static compile(
    content: Option.Option<ContentInput>,
    nodeTypes: Readonly<Partial<Record<string, NodeType>>>,
    typeName: string
  ): ContentMatch {
    if (Option.isNone(content)) return ContentMatch.empty
    // A plain string in a spec's `content` field is read as ProseMirror
    // content expression syntax (a bare name parses to itself).
    const ast = Predicate.isString(content.value) ? parse(content.value).ast : content.value.ast
    if (isEmptyAST(ast)) return ContentMatch.empty
    const source = formatAST(ast, 0)
    const ctx: ResolveContext = { inline: Option.none(), nodeTypes, source, typeName }
    const expr = resolve(ast, ctx)
    const match = dfa(nfa(expr))
    checkForDeadEnds(match, source)
    return match
  }

  /**
   * Match a node type, returning a match after that node if
   * successful.
   */
  matchType(type: NodeType): Option.Option<ContentMatch> {
    const edge = this.edgeIndex(type)
    return edge < 0 ? Option.none() : this.next[edge].next.some
  }

  // The index in `next` of the edge for `type`, or -1. Plain loops here
  // and in `matchFragment`: content checks run them for every node, and
  // callbacks cost the block-moves benchmark a fifth of its speed.
  private edgeIndex(type: NodeType): number {
    // oxlint-disable-next-line effect/imperative-loops
    for (let index = 0; index < this.next.length; index++) {
      if (this.next[index].type === type) return index
    }
    return -1
  }

  /** Try to match a fragment. Returns the resulting match when successful. */
  matchFragment(frag: Fragment, start = 0, end = frag.childCount): Option.Option<ContentMatch> {
    if (start >= end) return this.some
    const first = this.edgeIndex(frag.content[start].type)
    if (first < 0) return Option.none()
    let cur = this.next[first].next
    // oxlint-disable-next-line effect/imperative-loops
    for (let index = start + 1; index < end; index++) {
      const edge = cur.edgeIndex(frag.content[index].type)
      if (edge < 0) return Option.none()
      cur = cur.next[edge].next
    }
    return cur.some
  }

  /** @internal */
  get inlineContent(): boolean {
    return Array.isReadonlyArrayNonEmpty(this.next) && this.next[0].type.isInline
  }

  /** Get the first matching node type at this match position that can be generated. */
  get defaultType(): Option.Option<NodeType> {
    return Option.map(
      Array.findFirst(this.next, ({ type }) => !(type.isText || type.hasRequiredAttrs())),
      ({ type }) => type
    )
  }

  /** @internal */
  compatible(other: ContentMatch): boolean {
    return this.next.some((matchEdge) => other.next.some((value) => matchEdge.type === value.type))
  }

  /**
   * Try to match the given fragment, and if that fails, see if it can
   * be made to match by inserting nodes in front of it. When
   * successful, return a fragment of inserted nodes (which may be
   * empty if nothing had to be inserted). When `toEnd` is true, only
   * return a fragment if the resulting match goes to the end of the
   * content expression.
   */
  fillBefore(after: Fragment, toEnd = false, startIndex = 0): Option.Option<Fragment> {
    const seen: Array<ContentMatch> = [this]
    function search(match: ContentMatch, types: ReadonlyArray<NodeType>): Option.Option<Fragment> {
      const finished = match.matchFragment(after, startIndex)
      if (Option.isSome(finished) && (!toEnd || finished.value.validEnd)) {
        return createAndFillAll(types)
      }
      return Array.findFirst(match.next, ({ next, type }) => {
        if (type.isText || type.hasRequiredAttrs() || seen.indexOf(next) !== -1) return Option.none()
        seen.push(next)
        return search(next, types.concat(type))
      })
    }
    return search(this, [])
  }

  /**
   * Find a set of wrapping node types that would allow a node of the
   * given type to appear at this position. The result may be empty
   * (when it fits directly) and will be `None` when no such wrapping
   * exists.
   */
  findWrapping(target: NodeType): Option.Option<ReadonlyArray<NodeType>> {
    const cached = this.wrapCache.find((entry) => entry[0] === target)
    if (cached) return cached[1]
    const computed = this.computeWrapping(target)
    this.wrapCache.push([target, computed])
    return computed
  }

  /** @internal */
  computeWrapping(target: NodeType): Option.Option<ReadonlyArray<NodeType>> {
    const seen: Record<string, boolean> = Object.create(null)
    const active: Array<WrapStep> = [{ match: this, path: [] }]
    // A breadth-first search, which appends to `active` as it goes.
    const visit = (head: number): Option.Option<ReadonlyArray<NodeType>> => {
      if (head === active.length) return Option.none()
      const current = active[head]
      const match = current.match
      if (Option.isSome(match.matchType(target))) return Option.some(current.path)
      match.next.forEach(({ next, type }) => {
        if (
          !type.isLeaf &&
          !type.hasRequiredAttrs() &&
          !(type.name in seen) &&
          (Array.isReadonlyArrayEmpty(current.path) || next.validEnd)
        ) {
          active.push({ match: type.contentMatch, path: [...current.path, type] })
          seen[type.name] = true
        }
      })
      return visit(head + 1)
    }
    return visit(0)
  }

  /** The number of outgoing edges this node has in the content automaton. */
  get edgeCount(): number {
    return this.next.length
  }

  /** Get the _n_th outgoing edge from this node in the content automaton. */
  edge(count: number): Option.Option<MatchEdge> {
    return Option.fromNullishOr(this.next[count])
  }

  /** @internal */
  toString(): string {
    const seen: Array<ContentMatch> = []
    function scan(contentMatch: ContentMatch) {
      seen.push(contentMatch)
      contentMatch.next.forEach(({ next }) => {
        if (seen.indexOf(next) === -1) scan(next)
      })
    }
    scan(this)
    return seen
      .map((contentMatch, index) => {
        const edges = contentMatch.next.map(({ next, type }) => type.name + "->" + seen.indexOf(next))
        return index + (contentMatch.validEnd ? "*" : " ") + " " + edges.join(", ")
      })
      .join("\n")
  }

  /** The match state of nodes that allow no content. */
  static readonly empty: ContentMatch = new ContentMatch(true)
}

interface ResolveContext {
  inline: Option.Option<boolean>
  readonly nodeTypes: Readonly<Partial<Record<string, NodeType>>>
  readonly source: string
  readonly typeName: string
}

const fail = (ctx: ResolveContext, message: string): never => {
  throw new SchemaDefinitionError({
    message: `${message} (in content expression '${ctx.source}' of node type '${ctx.typeName}')`
  })
}

function resolveName(ctx: ResolveContext, name: string): ReadonlyArray<NodeType> {
  const types = ctx.nodeTypes
  const type = types[name]
  if (type) return [type]
  const result = Record.values(types).filter((value): value is NodeType => value !== undefined && value.isInGroup(name))
  if (Array.isArrayEmpty(result)) fail(ctx, "No node type or group '" + name + "' found")
  return result
}

function resolve(ast: ExprAST, ctx: ResolveContext): Expr {
  return Match.valueTags(ast, {
    Name: (name): Expr => {
      const exprs = resolveName(ctx, name.name).map((type): Expr => {
        if (Option.isNone(ctx.inline)) ctx.inline = Option.some(type.isInline)
        else if (ctx.inline.value !== type.isInline) fail(ctx, "Mixing inline and block content")

        return { type: "name", value: type }
      })
      return exprs.length === 1 ? exprs[0] : { type: "choice", exprs }
    },
    Choice: (value): Expr => ({ type: "choice", exprs: value.exprs.map((expr) => resolve(expr, ctx)) }),
    Seq: (value): Expr => ({ type: "seq", exprs: value.exprs.map((expr) => resolve(expr, ctx)) }),
    Plus: (plus): Expr => ({ type: "plus", expr: resolve(plus.expr, ctx) }),
    Star: (star): Expr => ({ type: "star", expr: resolve(star.expr, ctx) }),
    Opt: (opt): Expr => ({ type: "opt", expr: resolve(opt.expr, ctx) }),
    Range: (range): Expr => {
      if (range.min < 0 || (range.max >= 0 && range.max < range.min) || !Number.isInteger(range.min)) {
        fail(ctx, `Invalid repetition range {${range.min},${range.max}}`)
      }
      return { type: "range", min: range.min, max: range.max, expr: resolve(range.expr, ctx) }
    }
  })
}

// The code below compiles a regular-expression-like language into a
// deterministic finite automaton. For a good introduction to these
// concepts, see https://swtch.com/~rsc/regexp/regexp1.html

type Edge = { readonly term: Option.Option<NodeType>; to: Option.Option<number> }

// Construct an NFA from an expression. The NFA is represented as an
// array of states, which are themselves arrays of edges. The first
// state is the entry state and the last node is the success state.
//
// Note that unlike typical NFAs, the edge ordering in this one is
// significant, in that it is used to contruct filler content when
// necessary.
function nfa(root: Expr): Array<Array<Edge>> {
  const graph: Array<Array<Edge>> = [[]]
  connect(compile(root, 0), node())
  return graph

  function node() {
    return graph.push([]) - 1
  }
  function edge(
    from: number,
    to: Option.Option<number> = Option.none(),
    term: Option.Option<NodeType> = Option.none()
  ) {
    const entry: Edge = { term, to }
    graph[from].push(entry)
    return entry
  }
  function connect(edges: Array<Edge>, to: number) {
    edges.forEach((entry) => (entry.to = Option.some(to)))
  }

  function compile(expr: Expr, from: number): Array<Edge> {
    return Match.value(expr).pipe(
      Match.discriminatorsExhaustive("type")({
        choice: (item) => item.exprs.reduce<Array<Edge>>((out, entry) => out.concat(compile(entry, from)), []),
        seq: (item) => {
          if (Array.isReadonlyArrayEmpty(item.exprs)) return [edge(from)]
          // Each expression starts from a fresh node that the previous one's edges lead to.
          const last = item.exprs.length - 1
          let cur = from
          item.exprs.slice(0, last).forEach((entry) => connect(compile(entry, cur), (cur = node())))
          return compile(item.exprs[last], cur)
        },
        star: (star) => {
          const loop = node()
          edge(from, Option.some(loop))
          connect(compile(star.expr, loop), loop)
          return [edge(loop)]
        },
        plus: (plus) => {
          const loop = node()
          connect(compile(plus.expr, from), loop)
          connect(compile(plus.expr, loop), loop)
          return [edge(loop)]
        },
        opt: (opt) => [edge(from)].concat(compile(opt.expr, from)),
        range: (range) => {
          let cur = from
          times(range.min, () => {
            const next = node()
            connect(compile(range.expr, cur), next)
            cur = next
          })
          if (range.max === -1) {
            connect(compile(range.expr, cur), cur)
          } else {
            times(range.max - range.min, () => {
              const next = node()
              edge(cur, Option.some(next))
              connect(compile(range.expr, cur), next)
              cur = next
            })
          }
          return [edge(cur)]
        },
        name: (name) => [edge(from, Option.none(), Option.some(name.value))]
      })
    )
  }
}

const descending: Order.Order<number> = Order.flip(Order.Number)

// Run `f` `n` times.
const times = (count: number, transform: () => void): void =>
  globalThis.Array.from({ length: count }).forEach(transform)

// Get the set of nodes reachable by null edges from `node`. Omit
// nodes with only a single null-out-edge, since they may lead to
// needless duplicated nodes.
// A default node of each of `types`, or `None` when one can't be created.
const createAndFillAll = (types: ReadonlyArray<NodeType>): Option.Option<Fragment> =>
  Option.map(Option.all(types.map((type) => type.createAndFillOption())), (nodes) => Fragment.fromArray(nodes))

function nullFrom(graph: Array<Array<Edge>>, node: number): ReadonlyArray<number> {
  const result: Array<number> = []
  scan(node)
  return Array.sort(result, descending)

  function scan(count: number): void {
    const edges = graph[count]
    if (edges.length === 1 && Option.isNone(edges[0].term) && Option.isSome(edges[0].to)) {
      scan(edges[0].to.value)
      return
    }
    result.push(count)
    edges.forEach(({ term, to }) => {
      if (Option.isNone(term) && Option.isSome(to) && result.indexOf(to.value) === -1) scan(to.value)
    })
  }
}

// Compiles an NFA as produced by `nfa` into a DFA, modeled as a set of
// state objects (`ContentMatch` instances) with transitions between
// them.
function dfa(graph: Array<Array<Edge>>): ContentMatch {
  const labeled: Record<string, ContentMatch> = Object.create(null)
  return explore(nullFrom(graph, 0))

  function explore(states: ReadonlyArray<number>): ContentMatch {
    const out: Array<[NodeType, Array<number>]> = []
    states.forEach((node) => {
      graph[node].forEach((edge) => {
        if (Option.isNone(edge.term) || Option.isNone(edge.to)) return
        const term = edge.term.value
        let set = out.find((entry) => entry[0] === term)?.[1]
        nullFrom(graph, edge.to.value).forEach((count) => {
          if (!set) out.push([term, (set = [])])
          if (set.indexOf(count) === -1) set.push(count)
        })
      })
    })
    const state = (labeled[states.join(",")] = new ContentMatch(states.indexOf(graph.length - 1) > -1))
    out.forEach(([type, set]) => {
      const targets = Array.sort(set, descending)
      state.next.push({ type, next: labeled[targets.join(",")] || explore(targets) })
    })
    return state
  }
}

function checkForDeadEnds(match: ContentMatch, source: string) {
  const work = [match]
  // Visits every state reachable from `match`, appending to `work` as it goes.
  const check = (index: number): void => {
    if (index === work.length) return
    const state = work[index]
    state.next.forEach(({ next }) => {
      if (work.indexOf(next) === -1) work.push(next)
    })
    if (!state.validEnd && state.next.every(({ type }) => type.isText || type.hasRequiredAttrs())) {
      throw new SchemaDefinitionError({
        message:
          "Only non-generatable nodes (" +
          state.next.map(({ type }) => type.name).join(", ") +
          ") in a required position (see https://prosemirror.net/docs/guide/#generatable) (in content expression '" +
          source +
          "')"
      })
    }
    check(index + 1)
  }
  check(0)
}
