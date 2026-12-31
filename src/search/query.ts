// Ported from prosemirror-search (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import { Fragment, type Mark, type Node, Slice } from "../Model.ts"
import type { EditorState } from "../State.ts"

/**
 * A range of a document.
 *
 * @since 0.12.0
 * @category models
 */
export interface SearchRange {
  readonly from: number
  readonly to: number
}

/**
 * A match of a search query.
 *
 * @since 0.12.0
 * @category models
 */
export interface SearchResult extends SearchRange {
  /** The match of a regular expression query; `None` for a plain one. */
  readonly match: Option.Option<RegExpExecArray>
  /** Where the content of the textblock that `match` was made against starts. */
  readonly matchStart: number
}

/**
 * What to replace a range of a match with.
 *
 * @since 0.12.0
 * @category models
 */
export interface Replacement extends SearchRange {
  readonly insert: Slice<any>
}

/**
 * Options for a `SearchQuery`.
 *
 * @since 0.12.0
 * @category models
 */
export interface SearchQueryConfig {
  /** The text or regular expression to look for. */
  readonly search: string
  /** Whether case matters. Defaults to `false`. */
  readonly caseSensitive?: boolean
  /**
   * Take `\n`, `\r`, `\t` and `\\` in the texts as written, rather than as
   * a newline, return, tab and backslash. Defaults to `false`.
   */
  readonly literal?: boolean
  /** Take `search` as a regular expression. Defaults to `false`. */
  readonly regexp?: boolean
  /**
   * The text to replace matches with. `$&` stands for the match, `$1` to
   * `$9` for a regular expression's groups and `$$` for a dollar sign.
   */
  readonly replace?: string
  /** Skip matches inside longer words. Defaults to `false`. */
  readonly wholeWord?: boolean
  /** Skip matches this returns `false` for. */
  readonly filter?: (state: EditorState<any, any, any>, result: SearchResult) => boolean
}

type Finder = (doc: Node<any, any>, from: number, to: number) => Option.Option<SearchResult>

interface Finders {
  readonly next: Finder
  readonly prev: Finder
}

const compile = (config: SearchQueryConfig): Option.Option<RegExp> =>
  Option.getSuccess(Result.try(() => new RegExp(config.search, config.caseSensitive ? "gud" : "gudi")))

const unquote = (text: string, isLiteral: boolean): string =>
  isLiteral
    ? text
    : text.replace(/\\([nrt\\])/g, (_, char) =>
        char === "n" ? "\n" : char === "r" ? "\r" : char === "t" ? "\t" : "\\"
      )

// Lower case, one code unit for each: "İ" lowers to two, which would shift
// every match after it.
const fold = (text: string): string => {
  const lower = text.toLowerCase()
  return lower.length === text.length
    ? lower
    : text.replace(/[\s\S]/g, (char) => (char.toLowerCase().length === 1 ? char.toLowerCase() : char))
}

interface Content {
  readonly text: string
  readonly folded: () => string
}

const contents = new WeakMap<Node<any, any>, Content>()

// A textblock's content as text in which each character is one document
// position, so that a match's indices are its positions.
const contentOf = (node: Node<any, any>): Content => {
  const cached = contents.get(node)
  if (cached) return cached
  const parts: Array<string> = []
  node.forEach((child) => {
    parts.push(child.isTextNode() ? child.text : child.isLeaf ? "\ufffc" : ` ${contentOf(child).text} `)
  })
  const text = parts.join("")
  let folded: Option.Option<string> = Option.none()
  const content = {
    text,
    folded: () => {
      const value = Option.getOrElse(folded, () => fold(text))
      folded = Option.some(value)
      return value
    }
  }
  contents.set(node, content)
  return content
}

type Scan = (node: Node<any, any>, start: number) => Option.Option<SearchResult>

// The first result in the textblocks between `from` and `to`, backwards when
// `from` is the larger.
const scanTextblocks = (
  node: Node<any, any>,
  from: number,
  to: number,
  scan: Scan,
  start = 0
): Option.Option<SearchResult> => {
  if (node.inlineContent) return scan(node, start)
  if (node.isLeaf) return Option.none()
  const isBackward = from > to
  const [low, high] = isBackward ? [to, from] : [from, to]
  let found: Option.Option<SearchResult> = Option.none()
  let pos = isBackward ? start + node.content.size : start
  // Stops at the first result, for each step through a document's matches.
  // oxlint-disable-next-line effect/imperative-loops
  for (let index = 0; index < node.childCount && Option.isNone(found); index++) {
    const child = node.childUnsafe(isBackward ? node.childCount - 1 - index : index)
    const childStart = isBackward ? pos - child.nodeSize : pos
    if (childStart < high && childStart + child.nodeSize > low) {
      found = scanTextblocks(child, from, to, scan, childStart + 1)
    }
    pos = isBackward ? childStart : pos + child.nodeSize
  }
  return found
}

const plainFinders = (config: SearchQueryConfig): Finders => {
  const isLiteral = config.literal === true
  const isCaseSensitive = config.caseSensitive === true
  const text = unquote(config.search, isLiteral)
  const search = isCaseSensitive ? text : fold(text)
  const read = (node: Node<any, any>) => (isCaseSensitive ? contentOf(node).text : contentOf(node).folded())
  const result = (index: number, start: number, low: number, high: number): Option.Option<SearchResult> =>
    index < low || index + search.length > high
      ? Option.none()
      : Option.some({
          from: start + index,
          to: start + index + search.length,
          match: Option.none(),
          matchStart: start
        })
  return {
    next: (doc, from, to) =>
      scanTextblocks(doc, from, to, (node, start) => {
        const low = Math.max(from - start, 0)
        return result(read(node).indexOf(search, low), start, low, to - start)
      }),
    prev: (doc, from, to) =>
      scanTextblocks(doc, from, to, (node, start) => {
        const low = Math.max(to - start, 0)
        const last = Math.min(node.content.size, from - start) - search.length
        return last < low ? Option.none() : result(read(node).lastIndexOf(search, last), start, low, from - start)
      })
  }
}

const regExpResult = (match: RegExpExecArray, start: number): SearchResult => ({
  from: start + match.index,
  to: start + match.index + match[0].length,
  match: Option.some(match),
  matchStart: start
})

const regExpFinders = (regexp: RegExp): Finders => {
  const exec = (text: string, from: number): Option.Option<RegExpExecArray> => {
    regexp.lastIndex = from
    return Option.fromNullOr(regexp.exec(text))
  }
  return {
    next: (doc, from, to) =>
      scanTextblocks(doc, from, to, (node, start) =>
        Option.map(exec(contentOf(node).text.slice(0, to - start), Math.max(from - start, 0)), (match) =>
          regExpResult(match, start)
        )
      ),
    prev: (doc, from, to) =>
      scanTextblocks(doc, from, to, (node, start) => {
        const text = contentOf(node).text.slice(0, from - start)
        let last: Option.Option<RegExpExecArray> = Option.none()
        let index = Math.max(to - start, 0)
        let match = exec(text, index)
        // oxlint-disable-next-line effect/imperative-loops
        while (Option.isSome(match)) {
          last = match
          // A match can start before `index`, when that falls inside a surrogate pair.
          index = Math.max(index, match.value.index) + 1
          match = exec(text, index)
        }
        return Option.map(last, (found) => regExpResult(found, start))
      })
  }
}

const noFinders: Finders = { next: () => Option.none(), prev: () => Option.none() }

const isWordBoundary = (doc: Node<any, any>, pos: number): boolean => {
  const { nodeBefore, nodeAfter } = doc.resolveUnsafe(pos)
  const before = Option.filter(nodeBefore, (node) => node.isTextNode())
  const after = Option.filter(nodeAfter, (node) => node.isTextNode())
  return !(
    Option.exists(before, (node) => /\p{L}$/u.test(node.textContent)) &&
    Option.exists(after, (node) => /^\p{L}/u.test(node.textContent))
  )
}

// Replacement text, or a group of the match.
type Part = string | number

const partsOf = (replace: string): ReadonlyArray<Part> =>
  Array.map(
    Array.filter(replace.split(/(\$[$&\d])/), (part) => part !== ""),
    (part) => {
      if (!/^\$[$&\d]$/.test(part)) return part
      return part === "$$" ? "$" : part === "$&" ? 0 : Number(part.charAt(1))
    }
  )

/**
 * Something to search a document for.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { SearchQuery } from "@thomasfosterau/effect-richtext/Search"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", content: [{ type: "text", text: "One fish, two fish" }] }]
 * })
 * const query = new SearchQuery({ search: "FISH" })
 * const found = Option.getOrThrow(query.findNext(EditorState.createUnsafe({ doc }), 8))
 * assert.deepStrictEqual([found.from, found.to], [15, 19])
 * ```
 *
 * @since 0.12.0
 * @category models
 */
export class SearchQuery {
  readonly search: string
  readonly caseSensitive: boolean
  readonly literal: boolean
  readonly regexp: boolean
  readonly replace: string
  readonly wholeWord: boolean
  readonly filter: Option.Option<NonNullable<SearchQueryConfig["filter"]>>

  /** Whether the query isn't empty and, for a regular expression, can be compiled. */
  readonly valid: boolean

  private readonly finders: Finders
  private readonly parts: ReadonlyArray<Part>

  constructor(config: SearchQueryConfig) {
    this.search = config.search
    this.caseSensitive = config.caseSensitive === true
    this.literal = config.literal === true
    this.regexp = config.regexp === true
    this.replace = config.replace ?? ""
    this.wholeWord = config.wholeWord === true
    this.filter = Option.fromUndefinedOr(config.filter)
    const finders =
      this.search === ""
        ? Option.none()
        : this.regexp
          ? Option.map(compile(config), regExpFinders)
          : Option.some(plainFinders(config))
    this.valid = Option.isSome(finders)
    this.finders = Option.getOrElse(finders, () => noFinders)
    this.parts = partsOf(unquote(this.replace, this.literal))
  }

  /** Whether another query finds and replaces the same. */
  eq(other: SearchQuery): boolean {
    return (
      this.search === other.search &&
      this.replace === other.replace &&
      this.caseSensitive === other.caseSensitive &&
      this.literal === other.literal &&
      this.regexp === other.regexp &&
      this.wholeWord === other.wholeWord &&
      Option.getOrUndefined(this.filter) === Option.getOrUndefined(other.filter)
    )
  }

  /** The first match in a range, by default the whole document. */
  findNext(state: EditorState<any, any, any>, from = 0, to = state.doc.content.size): Option.Option<SearchResult> {
    let start = from
    // oxlint-disable-next-line effect/imperative-loops
    while (start < to) {
      const result = this.finders.next(state.doc, start, to)
      if (Option.isNone(result) || this.accepts(state, result.value)) return result
      start = Math.max(start, result.value.from) + 1
    }
    return Option.none()
  }

  /**
   * The last match in a range, by default the whole document. It searches
   * backwards, so `to` is the smaller position.
   */
  findPrev(state: EditorState<any, any, any>, from = state.doc.content.size, to = 0): Option.Option<SearchResult> {
    let start = from
    // oxlint-disable-next-line effect/imperative-loops
    while (start > to) {
      const result = this.finders.prev(state.doc, start, to)
      if (Option.isNone(result) || this.accepts(state, result.value)) return result
      start = Math.min(start, result.value.to) - 1
    }
    return Option.none()
  }

  /** Every match in a range, by default the whole document, in order. */
  findAll(state: EditorState<any, any, any>, from = 0, to = state.doc.content.size): ReadonlyArray<SearchResult> {
    const results: Array<SearchResult> = []
    let start = from
    let next = this.findNext(state, start, to)
    // oxlint-disable-next-line effect/imperative-loops
    while (Option.isSome(next)) {
      if (next.value.from >= start) results.push(next.value)
      // Moves on from a match of no length, too.
      start = Math.max(next.value.to, start + 1)
      next = this.findNext(state, start, to)
    }
    return results
  }

  private accepts(state: EditorState<any, any, any>, result: SearchResult): boolean {
    return (
      (!this.wholeWord || (isWordBoundary(state.doc, result.from) && isWordBoundary(state.doc, result.to))) &&
      Option.getOrElse(
        Option.map(this.filter, (filter) => filter(state, result)),
        () => true
      )
    )
  }

  /**
   * What to replace to replace a match. There can be several ranges, as the
   * parts of the match that the replacement text refers to stay in place.
   * They are in order, and their positions are in `state.doc`: apply them
   * from last to first.
   */
  getReplacements(state: EditorState<any, any, any>, result: SearchResult): ReadonlyArray<Replacement> {
    const marks: ReadonlyArray<Mark<any>> = Option.getOrElse(
      state.doc.resolveUnsafe(result.from).marksAcross(state.doc.resolveUnsafe(result.to)),
      () => []
    )
    const groups = Option.match(result.match, {
      onNone: () => [[0, result.to - result.from] as const],
      onSome: (match) => match.indices ?? []
    })
    const base = Option.isSome(result.match) ? result.matchStart : result.from
    const ranges: Array<Replacement> = []
    let insert: Fragment<any, any> = Fragment.empty
    let pos = result.from
    const flush = (to: number): void => {
      if (insert.size > 0 || to > pos) ranges.push({ from: pos, to, insert: new Slice(insert, 0, 0) })
      insert = Fragment.empty
    }
    this.parts.forEach((part) => {
      if (Predicate.isString(part)) {
        insert = insert.append(Fragment.from(state.schema.textUnsafe(part, marks)))
        return
      }
      const span = groups[part]
      if (!span) return
      const [from, to] = [base + span[0], base + span[1]]
      // A group stays in place unless it comes before what is already kept.
      if (from < pos) insert = insert.append(state.doc.sliceUnsafe(from, to).content)
      else {
        flush(from)
        pos = to
      }
    })
    flush(result.to)
    return ranges
  }
}
