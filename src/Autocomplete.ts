/**
 * Trigger-based autocomplete: typing a trigger such as `@` or `[[`
 * opens a query that tracks the text typed after it, which a UI can
 * show suggestions for and replace with a node or text.
 *
 * The plugin only tracks the query, decorates its range, and hands the
 * menu keys to the UI while a query is open; the search and the menu
 * are the UI's. Read the open query with `getQuery` (as a stream with
 * `/Reactive`'s `select(getQuery, queryEquivalence)`), position a menu
 * from `view.coordsAtPos(query.from)` or the decorated range, and
 * replace the query with `replaceQuery`.
 *
 * ```ts skip-type-checking
 * const plugins = [
 *   autocomplete({
 *     triggers: [charTrigger("mention", "@"), trigger("note", /\[\[([^\]\n]*)$/)],
 *     onKey: ({ key, query }) => menu.handleKey(key, query)
 *   })
 * ]
 * ```
 *
 * @since 0.5.0
 */
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import type { AnySchema } from "./Model.ts"
import { type Command, type EditorState, Plugin, PluginKey, type Transaction } from "./State.ts"
import type { ContentInput, ReplaceFailure } from "./Transform.ts"
import { Decoration, DecorationSet, type EditorView } from "./View.ts"

/**
 * A trigger: `pattern` is matched against the text before the cursor
 * in its textblock, and must end at the cursor (end it with `$`). The
 * whole match is the query's range; its first capture group, if any,
 * is the query text.
 *
 * @since 0.5.0
 * @category models
 */
export interface Trigger {
  readonly name: string
  readonly pattern: RegExp
}

/**
 * Make a trigger from a name and a pattern (see `Trigger`).
 *
 * @since 0.5.0
 * @category constructors
 */
export const trigger = (name: string, pattern: RegExp): Trigger => ({ name, pattern })

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * A trigger for a character sequence such as `@`, `#` or `[[`, which
 * opens at the start of a textblock or after whitespace. The query is
 * the text after it, up to the cursor; it may not contain whitespace
 * unless `allowSpaces` is set, nor a line break.
 *
 * @since 0.5.0
 * @category constructors
 */
export const charTrigger = (name: string, chars: string, options: { readonly allowSpaces?: boolean } = {}): Trigger => {
  const escaped = escapeRegExp(chars)
  const body = options.allowSpaces ? `[^\\n\\ufffc]*` : `[^\\s\\ufffc]*`
  return { name, pattern: new RegExp(`(?<=^|\\s)${escaped}(${body})$`) }
}

/**
 * An open query: the trigger that opened it, the document range it
 * covers (trigger included), and the text typed after the trigger.
 *
 * @since 0.5.0
 * @category models
 */
export interface Query {
  readonly trigger: string
  readonly from: number
  readonly to: number
  readonly text: string
}

/**
 * Whether two queries are the same, for `/Reactive`'s `select`.
 *
 * @since 0.5.0
 * @category equivalence
 */
export const queryEquivalence = (self: Option.Option<Query>, that: Option.Option<Query>): boolean =>
  Option.isNone(self)
    ? Option.isNone(that)
    : Option.isSome(that) &&
      self.value.trigger === that.value.trigger &&
      self.value.from === that.value.from &&
      self.value.to === that.value.to &&
      self.value.text === that.value.text

/**
 * The keys handed to the UI while a query is open.
 *
 * @since 0.5.0
 * @category models
 */
export type MenuKey = "ArrowUp" | "ArrowDown" | "Enter" | "Tab" | "Escape"

const isMenuKey = (key: string): key is MenuKey =>
  key === "ArrowUp" || key === "ArrowDown" || key === "Enter" || key === "Tab" || key === "Escape"

/**
 * Options for `autocomplete`.
 *
 * @since 0.5.0
 * @category models
 */
export interface AutocompleteOptions<Sc extends AnySchema = AnySchema> {
  readonly triggers: ReadonlyArray<Trigger>
  /**
   * Called for the menu keys while a query is open. Return true when
   * the UI handled the key (the editor then ignores it). An unhandled
   * Escape closes the query.
   */
  readonly onKey?: (event: {
    readonly key: MenuKey
    readonly query: Query
    readonly view: EditorView<Sc, any, any>
  }) => boolean
  /** Whether queries open inside code (`code` nodes or marks). Defaults to false. */
  readonly inCode?: boolean
  /** How many characters before the cursor triggers look at. Defaults to 200. */
  readonly lookBehind?: number
  /** The class of the decoration on an open query's range. Defaults to `"autocomplete-query"`. */
  readonly className?: string
}

/**
 * The autocomplete plugin's state.
 *
 * @since 0.5.0
 * @category models
 */
export interface AutocompleteState {
  readonly query: Option.Option<Query>
  // The start of a query closed with Escape, which stays closed while
  // the same query goes on.
  readonly dismissed: Option.Option<number>
}

const key = new PluginKey<AutocompleteState>("autocomplete")

/**
 * The open query in a state, if any.
 *
 * @since 0.5.0
 * @category selectors
 */
export const getQuery = (state: EditorState<any, any, any>): Option.Option<Query> =>
  Option.flatMap(key.getState(state), (autocompleteState) => autocompleteState.query)

const closeMeta = "close"

function findQuery(state: EditorState<any, any, any>, options: AutocompleteOptions<any>): Option.Option<Query> {
  const { $from, empty } = state.selection
  if (!empty || !$from.parent.isTextblock) return Option.none()
  if (!options.inCode && ($from.parent.type.spec.code || $from.marks().some((mark) => mark.type.spec.code))) {
    return Option.none()
  }
  const offset = $from.parentOffset
  const start = Math.max(0, offset - (options.lookBehind ?? 200))
  const before = $from.parent.textBetween(start, offset, undefined, "￼")
  return Option.firstSomeOf(
    options.triggers.map((target) =>
      Option.map(Option.fromNullishOr(target.pattern.exec(before)), (match) => ({
        trigger: target.name,
        from: $from.pos - match[0].length,
        to: $from.pos,
        text: match[1] ?? ""
      }))
    )
  )
}

function applyState(
  tr: Transaction<any>,
  prev: AutocompleteState,
  state: EditorState<any, any, any>,
  options: AutocompleteOptions<any>
): AutocompleteState {
  const found = findQuery(state, options)
  if (Option.isNone(found)) return { query: Option.none(), dismissed: Option.none() }
  const closed = Option.isSome(tr.getMeta(key))
  const dismissed = closed
    ? Option.some(found.value.from)
    : Option.map(prev.dismissed, (pos) => tr.mapping.map(pos, -1))
  if (Option.exists(dismissed, (pos) => pos === found.value.from)) return { query: Option.none(), dismissed }
  return { query: found, dismissed: Option.none() }
}

/**
 * Create the autocomplete plugin.
 *
 * @since 0.5.0
 * @category constructors
 */
export const autocomplete = <Sc extends AnySchema = AnySchema>(
  options: AutocompleteOptions<Sc>
): Plugin<AutocompleteState, Sc> => {
  const className = options.className ?? "autocomplete-query"
  return new Plugin<AutocompleteState, Sc>({
    key,
    state: {
      init: (_config, state) => ({ query: findQuery(state, options), dismissed: Option.none() }),
      apply: (tr, prev, _old, state) => applyState(tr, prev, state, options)
    },
    props: {
      decorations(state) {
        return Option.match(getQuery(state), {
          onNone: () => DecorationSet.empty,
          onSome: (query) =>
            DecorationSet.create(state.doc, [
              Decoration.inline(query.from, query.to, { class: className, "data-trigger": query.trigger })
            ])
        })
      },
      handleKeyDown(view, event) {
        const query = getQuery(view.state)
        if (Option.isNone(query) || !isMenuKey(event.key)) return false
        if (options.onKey?.({ key: event.key, query: query.value, view })) return true
        if (event.key !== "Escape") return false
        return Effect.as(view.dispatch(view.state.tr.setMeta(key, closeMeta)), true)
      }
    }
  })
}

/**
 * A command that closes the open query without changing the document.
 * The same query stays closed until the cursor leaves it.
 *
 * @since 0.5.0
 * @category commands
 */
export const closeQuery: Command = (state, dispatch) =>
  Effect.gen(function* () {
    if (Option.isNone(getQuery(state))) return false
    if (dispatch) yield* dispatch(state.tr.setMeta(key, closeMeta))

    return true
  })

/**
 * A command that replaces the open query (trigger included) with
 * `content`: a string is inserted as text with the marks at the query,
 * and nodes as they are. `suffix` text (such as a space) is inserted
 * after it. Does nothing without an open query.
 *
 * @since 0.5.0
 * @category commands
 */
export const replaceQuery =
  <Sc extends AnySchema>(
    content: string | ContentInput<Sc>,
    options: { readonly suffix?: string } = {}
  ): Command<Sc, ReplaceFailure> =>
  (state, dispatch) =>
    Effect.gen(function* () {
      const query = getQuery(state)
      if (Option.isNone(query)) return false
      if (!dispatch) return true
      const { from, to } = query.value
      const tr: Transaction<Sc> = Predicate.isString(content)
        ? yield* state.tr.insertText(content, from, to)
        : yield* state.tr.replaceWith(from, to, content)
      const end = tr.mapping.map(to)
      if (options.suffix) yield* tr.insertText(options.suffix, end)
      yield* dispatch(tr.scrollIntoView())

      return true
    })
