// Ported from prosemirror-search (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import type { AnySchema } from "../Model.ts"
import {
  type Dispatch,
  type EditorState,
  type EditorViewLike,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction
} from "../State.ts"
import { Decoration, DecorationSet } from "../View.ts"
import { SearchQuery, type SearchRange, type SearchResult } from "./query.ts"

/**
 * The query being searched for, and what it finds.
 *
 * @since 0.12.0
 * @category models
 */
export interface SearchState {
  readonly query: SearchQuery
  /** The range searched, or `None` for the whole document. */
  readonly range: Option.Option<SearchRange>
  /** The matches in that range, in order. */
  readonly matches: ReadonlyArray<SearchResult>
}

interface PluginSearchState extends SearchState {
  readonly highlights: DecorationSet
}

interface Update {
  readonly query: SearchQuery
  readonly range: Option.Option<SearchRange>
}

const searchKey = new PluginKey<PluginSearchState>("search")

const isSelected = (state: EditorState<any, any, any>, result: SearchResult): boolean =>
  result.from === state.selection.from && result.to === state.selection.to

const boundsOf = (state: EditorState<any, any, any>, range: Option.Option<SearchRange>): SearchRange =>
  Option.getOrElse(range, () => ({ from: 0, to: state.doc.content.size }))

const highlight = (state: EditorState<any, any, any>, matches: ReadonlyArray<SearchResult>): DecorationSet =>
  DecorationSet.create(
    state.doc,
    Array.map(matches, (match) =>
      Decoration.inline(match.from, match.to, {
        class: isSelected(state, match) ? "ProseMirror-active-search-match" : "ProseMirror-search-match"
      })
    )
  )

const searchIn = (state: EditorState<any, any, any>, { query, range }: Update): PluginSearchState => {
  const { from, to } = boundsOf(state, range)
  const matches = query.findAll(state, from, to)
  return { query, range, matches, highlights: highlight(state, matches) }
}

/**
 * Options for `search`.
 *
 * @since 0.12.0
 * @category models
 */
export interface SearchOptions {
  /** The query to start with. Defaults to an empty one. */
  readonly initialQuery?: SearchQuery
  /** The range to search at first. Defaults to the whole document. */
  readonly initialRange?: SearchRange
}

/**
 * A plugin that holds a search query, and the range to search, and
 * highlights the matches: with the class `ProseMirror-search-match`, or
 * `ProseMirror-active-search-match` for the selected one (see `searchCSS`).
 * The commands of this module need it.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Option from "effect/Option"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import { getMatchStatus, replaceAll, search, SearchQuery, setSearchState } from "@thomasfosterau/effect-richtext/Search"
 * import { EditorState, type Transaction } from "@thomasfosterau/effect-richtext/State"
 *
 * const schema = DocSchema.makeUnsafe({ nodes, marks })
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "paragraph", content: [{ type: "text", text: "one two one" }] }]
 * })
 * let state = EditorState.createUnsafe({ doc, plugins: [search()] })
 * const dispatch = (tr: Transaction<typeof schema>) =>
 *   Effect.sync(() => {
 *     state = state.applyUnsafe(tr)
 *   })
 *
 * const query = new SearchQuery({ search: "one", replace: "three" })
 * state = state.applyUnsafe(setSearchState(state.tr, query))
 * assert.deepStrictEqual(getMatchStatus(state), { count: 2, current: Option.none() })
 *
 * Effect.runSync(replaceAll(state, dispatch))
 * assert.strictEqual(state.doc.textContent, "three two three")
 * ```
 *
 * @since 0.12.0
 * @category constructors
 */
export const search = (options: SearchOptions = {}): Plugin<PluginSearchState> =>
  new Plugin<PluginSearchState>({
    key: searchKey,
    state: {
      init: (_config, state) =>
        searchIn(state, {
          query: options.initialQuery ?? new SearchQuery({ search: "" }),
          range: Option.fromUndefinedOr(options.initialRange)
        }),
      apply: (tr, value, _old, state) =>
        Option.match(tr.getMeta<Update>(searchKey), {
          onSome: (update) => searchIn(state, update),
          onNone: () => {
            if (!tr.docChanged && !tr.selectionSet) return value
            // Only a filter can tell a document apart by its selection.
            if (!tr.docChanged && Option.isNone(value.query.filter)) {
              return { ...value, highlights: highlight(state, value.matches) }
            }
            const range = Option.filter(
              Option.map(value.range, ({ from, to }) => ({
                from: tr.mapping.map(from, 1),
                to: tr.mapping.map(to, -1)
              })),
              ({ from, to }) => from < to
            )
            return searchIn(state, { query: value.query, range })
          }
        })
    },
    props: {
      decorations: (state) => getMatchHighlights(state)
    }
  })

/**
 * The query being searched for, the range and the matches; `None` without
 * the `search` plugin.
 *
 * @since 0.12.0
 * @category getters
 */
export const getSearchState = (state: EditorState<any, any, any>): Option.Option<SearchState> =>
  searchKey.getState(state)

/**
 * The decorations that highlight the matches.
 *
 * @since 0.12.0
 * @category getters
 */
export const getMatchHighlights = (state: EditorState<any, any, any>): DecorationSet =>
  Option.match(searchKey.getState(state), {
    onNone: () => DecorationSet.empty,
    onSome: ({ highlights }) => highlights
  })

/**
 * How many matches there are, and which one is selected.
 *
 * @since 0.12.0
 * @category models
 */
export interface MatchStatus {
  readonly count: number
  /** The index of the selected match, from 0. */
  readonly current: Option.Option<number>
}

/**
 * How many matches there are, and which one is selected, for a "2 of 5"
 * label. A selector for `/Reactive`'s `select` and `selectAtom`:
 * `observer.select(getMatchStatus)`.
 *
 * @since 0.12.0
 * @category getters
 */
export const getMatchStatus = (state: EditorState<any, any, any>): MatchStatus => {
  const matches = Option.match(searchKey.getState(state), { onNone: () => [], onSome: (value) => value.matches })
  return { count: matches.length, current: Array.findFirstIndex(matches, (match) => isSelected(state, match)) }
}

/**
 * Make a transaction change the query and the range to search. Without
 * `range` that is the whole document.
 *
 * @since 0.12.0
 * @category transactions
 */
export const setSearchState = <Tr extends Transaction<any>>(tr: Tr, query: SearchQuery, range?: SearchRange): Tr =>
  tr.setMeta(searchKey, { query, range: Option.fromUndefinedOr(range) } satisfies Update)

/**
 * A command of this module. It works with any schema, needs no services,
 * and does nothing without the `search` plugin or a valid query.
 *
 * @since 0.12.0
 * @category models
 */
export type SearchCommand = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  dispatch?: Dispatch<Sc>,
  view?: EditorViewLike
) => Effect.Effect<boolean>

const validSearch = (state: EditorState<any, any, any>): Option.Option<SearchState> =>
  Option.filter(searchKey.getState(state), ({ query }) => query.valid)

type MatchFinder = (
  search: SearchState,
  state: EditorState<any, any, any>,
  isWrapping: boolean,
  from: number,
  to: number
) => Option.Option<SearchResult>

type FindInBounds = (
  query: SearchQuery,
  state: EditorState<any, any, any>,
  bounds: SearchRange,
  selected: SearchRange
) => Option.Option<SearchResult>

const matchFinder =
  (beyond: FindInBounds, wrapped: FindInBounds): MatchFinder =>
  ({ query, range }, state, isWrapping, from, to) => {
    const bounds = boundsOf(state, range)
    const selected = { from, to }
    return Option.orElse(beyond(query, state, bounds, selected), () =>
      isWrapping ? wrapped(query, state, bounds, selected) : Option.none()
    )
  }

const nextMatch = matchFinder(
  (query, state, bounds, { to }) => query.findNext(state, Math.max(to, bounds.from), bounds.to),
  (query, state, bounds, { from }) => query.findNext(state, bounds.from, Math.min(from, bounds.to))
)

const prevMatch = matchFinder(
  (query, state, bounds, { from }) => query.findPrev(state, Math.min(from, bounds.to), bounds.from),
  (query, state, bounds, { to }) => query.findPrev(state, bounds.to, Math.max(to, bounds.from))
)

const select = <Sc extends AnySchema>(state: EditorState<Sc, any, any>, { from, to }: SearchRange): Transaction<Sc> =>
  state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, from, to)).scrollIntoView()

const findCommand =
  (find: MatchFinder, isWrapping: boolean): SearchCommand =>
  (state, dispatch) =>
    Effect.suspend(() => {
      const { from, to } = state.selection
      const found = Option.flatMap(validSearch(state), (value) => find(value, state, isWrapping, from, to))
      if (Option.isNone(found)) return Effect.succeed(false)
      return dispatch ? Effect.as(dispatch(select(state, found.value)), true) : Effect.succeed(true)
    })

/**
 * Select the next match after the selection, or the first one after the
 * last.
 *
 * @since 0.12.0
 * @category commands
 */
export const findNext: SearchCommand = findCommand(nextMatch, true)

/**
 * Select the next match after the selection, stopping at the last.
 *
 * @since 0.12.0
 * @category commands
 */
export const findNextNoWrap: SearchCommand = findCommand(nextMatch, false)

/**
 * Select the match before the selection, or the last one before the first.
 *
 * @since 0.12.0
 * @category commands
 */
export const findPrev: SearchCommand = findCommand(prevMatch, true)

/**
 * Select the match before the selection, stopping at the first.
 *
 * @since 0.12.0
 * @category commands
 */
export const findPrevNoWrap: SearchCommand = findCommand(prevMatch, false)

const replaceMatch = <Sc extends AnySchema>(
  tr: Transaction<Sc>,
  state: EditorState<Sc, any, any>,
  query: SearchQuery,
  match: SearchResult
): void =>
  Array.reverse(query.getReplacements(state, match)).forEach(({ from, to, insert }) =>
    tr.replaceUnsafe(from, to, insert)
  )

// Replace the selected match, and select the next one or else the replacement.
const replaceSelected = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  query: SearchQuery,
  match: SearchResult,
  next: Option.Option<SearchResult>
): Transaction<Sc> => {
  const tr = state.tr
  replaceMatch(tr, state, query, match)
  const [from, to] = Option.match(next, {
    onNone: () => [match.from, tr.mapping.map(match.to, 1)] as const,
    onSome: (after) => [tr.mapping.map(after.from, 1), tr.mapping.map(after.to, -1)] as const
  })
  return tr.setSelectionUnsafe(TextSelection.createUnsafe(tr.doc, from, to)).scrollIntoView()
}

const replaceCommand =
  (isWrapping: boolean, isMoving: boolean): SearchCommand =>
  (state, dispatch) =>
    Effect.suspend(() => {
      const { from } = state.selection
      const found = Option.flatMap(validSearch(state), (value) =>
        Option.map(nextMatch(value, state, isWrapping, from, from), (match) => ({ value, match }))
      )
      if (Option.isNone(found)) return Effect.succeed(false)
      const { match, value } = found.value
      if (!isSelected(state, match)) {
        if (!isMoving) return Effect.succeed(false)
        return dispatch ? Effect.as(dispatch(select(state, match)), true) : Effect.succeed(true)
      }
      if (!dispatch) return Effect.succeed(true)
      const next = isMoving ? nextMatch(value, state, isWrapping, match.from, match.to) : Option.none()
      return Effect.as(dispatch(replaceSelected(state, value.query, match, next)), true)
    })

/**
 * Replace the selected match and select the next one, or the first one
 * after the last. When no match is selected, select the next.
 *
 * @since 0.12.0
 * @category commands
 */
export const replaceNext: SearchCommand = replaceCommand(true, true)

/**
 * Replace the selected match and select the next one, stopping at the last.
 * When no match is selected, select the next.
 *
 * @since 0.12.0
 * @category commands
 */
export const replaceNextNoWrap: SearchCommand = replaceCommand(false, true)

/**
 * Replace the selected match, if one is, and keep it selected.
 *
 * @since 0.12.0
 * @category commands
 */
export const replaceCurrent: SearchCommand = replaceCommand(false, false)

/**
 * Replace every match, in one transaction.
 *
 * @since 0.12.0
 * @category commands
 */
export const replaceAll: SearchCommand = (state, dispatch) =>
  Effect.suspend(() => {
    const value = Option.getOrUndefined(searchKey.getState(state))
    if (!value) return Effect.succeed(false)
    if (!dispatch) return Effect.succeed(true)
    const tr = state.tr
    Array.reverse(value.matches).forEach((match) => replaceMatch(tr, state, value.query, match))
    return Effect.as(dispatch(tr), true)
  })
