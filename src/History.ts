/**
 * An undo/redo history for the editor, ported from
 * `prosemirror-history`.
 *
 * @since 0.1.0
 */
// Ported from prosemirror-history (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import RopeSequence from "rope-sequence"
import type { AnySchema } from "./Model.ts"
import {
  type Dispatch,
  type EditorState,
  type EditorViewLike,
  Plugin,
  PluginKey,
  Selection,
  type SelectionBookmark,
  type Transaction
} from "./State.ts"
import { AddMarkStep, Mapping, RemoveMarkStep, type Step, StepMap, type Transform } from "./Transform.ts"

// ProseMirror's history isn't simply a way to roll back to a previous
// state, because ProseMirror supports applying changes without adding
// them to the history (for example during collaboration).
//
// To this end, each 'Branch' (one for the undo history and one for
// the redo history) keeps an array of 'Items', which can optionally
// hold a step (an actual undoable change), and always hold a position
// map (which is needed to move changes below them to apply to the
// current document).
//
// An item that has both a step and a selection bookmark is the start
// of an 'event' — a group of changes that will be undone or redone at
// once. (It stores only the bookmark, since that way we don't have to
// provide a document until the selection is actually applied, which
// is useful when compressing.)

// Used to schedule history compression
const max_empty_items = 500

const DEPTH_OVERFLOW = 20

interface PopResult {
  readonly remaining: Branch
  readonly transform: Transaction<any>
  readonly selection: SelectionBookmark<any>
}

/** @internal */
export class Branch {
  constructor(
    readonly items: RopeSequence<Item>,
    readonly eventCount: number
  ) {}

  // Pop the latest event off the branch's history and apply it
  // to a document transform.
  popEvent(state: EditorState<any, any, any>, preserveItems: boolean): Option.Option<PopResult> {
    if (this.eventCount === 0) return Option.none()

    // The index of the last item that starts an event.
    let end = this.items.length
    this.items.forEach(
      (item, index) => {
        if (!item.selection) return true
        end = index
        return false
      },
      this.items.length,
      0
    )

    let remap: Option.Option<Mapping> = Option.none(),
      mapFrom = 0
    if (preserveItems) {
      const mapping = this.remapping(end, this.items.length)
      remap = Option.some(mapping)
      mapFrom = mapping.maps.length
    }
    const transform = state.tr
    let popped: Option.Option<PopResult> = Option.none()
    const addAfter: Array<Item> = [],
      addBefore: Array<Item> = []

    this.items.forEach(
      (item, index) => {
        if (!item.step) {
          if (Option.isNone(remap)) {
            const mapping = this.remapping(end, index + 1)
            remap = Option.some(mapping)
            mapFrom = mapping.maps.length
          }
          mapFrom--
          addBefore.push(item)
          return true
        }

        if (Option.isSome(remap)) {
          const mapping = remap.value
          addBefore.push(new Item(item.map))
          const step = item.step.map(mapping.slice(mapFrom))
          mapFrom--
          if (Option.isSome(step) && Option.isSome(transform.maybeStep(step.value).doc)) {
            const map = transform.mapping.maps[transform.mapping.maps.length - 1]
            addAfter.push(new Item(map, undefined, undefined, addAfter.length + addBefore.length))
            mapping.appendMap(map, mapFrom)
          }
        } else {
          transform.maybeStep(item.step)
        }

        if (item.selection) {
          popped = Option.some({
            remaining: new Branch(
              this.items.slice(0, end).append(addBefore.reverse().concat(addAfter)),
              this.eventCount - 1
            ),
            transform,
            selection: Option.isSome(remap) ? item.selection.map(remap.value.slice(mapFrom)) : item.selection
          })
          return false
        }
        return true
      },
      this.items.length,
      0
    )

    return popped
  }

  // Create a new branch with the given transform added.
  addTransform(
    transform: Transform<any>,
    selection: Option.Option<SelectionBookmark<any>>,
    histOptions: HistoryConfig,
    preserveItems: boolean
  ): Branch {
    const newItems: Array<Item> = []
    let eventCount = this.eventCount
    let oldItems = this.items,
      lastItem =
        preserveItems || !oldItems.length ? Option.none<Item>() : Option.some(oldItems.get(oldItems.length - 1))

    transform.steps.forEach((transformStep, index) => {
      const step = transformStep.invert(transform.docs[index])
      let item = new Item(transform.mapping.maps[index], step, Option.getOrUndefined(selection))
      const merged = Option.flatMap(lastItem, (last) => last.merge(item))
      if (Option.isSome(merged)) {
        item = merged.value
        if (index) newItems.pop()
        else oldItems = oldItems.slice(0, oldItems.length - 1)
      }
      newItems.push(item)
      if (Option.isSome(selection)) {
        eventCount++
        selection = Option.none()
      }
      if (!preserveItems) lastItem = Option.some(item)
    })
    const overflow = eventCount - histOptions.depth
    if (overflow > DEPTH_OVERFLOW) {
      oldItems = cutOffEvents(oldItems, overflow)
      eventCount -= overflow
    }
    return new Branch(oldItems.append(newItems), eventCount)
  }

  remapping(from: number, to: number): Mapping {
    const maps = new Mapping()
    this.items.forEach(
      (item, index) => {
        const mirrorPos =
          item.mirrorOffset != null && index - item.mirrorOffset >= from
            ? maps.maps.length - item.mirrorOffset
            : undefined
        maps.appendMap(item.map, mirrorPos)
      },
      from,
      to
    )
    return maps
  }

  addMaps(array: ReadonlyArray<StepMap>): Branch {
    if (this.eventCount === 0) return this
    return new Branch(this.items.append(array.map((map) => new Item(map))), this.eventCount)
  }

  // When the collab module receives remote changes, the history has
  // to know about those, so that it can adjust the steps that were
  // rebased on top of the remote changes, and include the position
  // maps for the remote changes in its array of items.
  rebased(rebasedTransform: Transform<any>, rebasedCount: number): Branch {
    if (!this.eventCount) return this

    // Never rebase more items than the branch holds; a larger count used
    // to corrupt the history (prosemirror-history 1.5.1).
    const count = Math.min(this.items.length, rebasedCount)
    const rebasedItems: Array<Item> = [],
      start = this.items.length - count

    const mapping = rebasedTransform.mapping
    let newUntil = rebasedTransform.steps.length
    let eventCount = this.eventCount
    this.items.forEach((item) => {
      if (item.selection) eventCount--
    }, start)

    let iRebased = count
    this.items.forEach((item) => {
      const mirror = mapping.getMirror(--iRebased)
      if (Option.isNone(mirror)) return
      const pos = mirror.value
      newUntil = Math.min(newUntil, pos)
      const map = mapping.maps[pos]
      if (item.step) {
        const step = rebasedTransform.steps[pos].invert(rebasedTransform.docs[pos])
        const selection = item.selection && item.selection.map(mapping.slice(iRebased + 1, pos))
        if (selection) eventCount++
        rebasedItems.push(new Item(map, step, selection))
      } else {
        rebasedItems.push(new Item(map))
      }
    }, start)

    const newMaps = mapping.maps.slice(count, newUntil).map((map) => new Item(map))
    const items = this.items.slice(0, start).append(newMaps).append(rebasedItems)
    let branch = new Branch(items, eventCount)

    if (branch.emptyItemCount() > max_empty_items) {
      branch = branch.compress(this.items.length - rebasedItems.length)
    }
    return branch
  }

  emptyItemCount(): number {
    let count = 0
    this.items.forEach((item) => {
      if (!item.step) count++
    })
    return count
  }

  // Compressing a branch means rewriting it to push the air (map-only
  // items) out. During collaboration, these naturally accumulate
  // because each remote change adds one. The `upto` argument is used
  // to ensure that only the items below a given level are compressed,
  // because `rebased` relies on a clean, untouched set of items in
  // order to associate old items with rebased steps.
  compress(upto = this.items.length): Branch {
    const remap = this.remapping(0, upto)
    let mapFrom = remap.maps.length
    const items: Array<Item> = []
    let events = 0
    this.items.forEach(
      (item, index) => {
        if (index >= upto) {
          items.push(item)
          if (item.selection) events++
        } else if (item.step) {
          const step = Option.getOrNull(item.step.map(remap.slice(mapFrom))),
            map = step && step.getMap()
          mapFrom--
          if (map) remap.appendMap(map, mapFrom)
          if (step && map) {
            const selection = item.selection && item.selection.map(remap.slice(mapFrom))
            if (selection) events++
            const newItem = new Item(map.invert(), step, selection),
              last = items.length - 1
            const merged = items.length ? items[last].merge(newItem) : Option.none()
            if (Option.isSome(merged)) items[last] = merged.value
            else items.push(newItem)
          }
        } else if (item.map) {
          mapFrom--
        }
      },
      this.items.length,
      0
    )
    return new Branch(RopeSequence.from(items.reverse()), events)
  }

  static empty = new Branch(RopeSequence.empty, 0)
}

function cutOffEvents(items: RopeSequence<Item>, count: number): RopeSequence<Item> {
  let cutPoint = 0
  items.forEach((item, index) => {
    if (item.selection && count-- === 0) {
      cutPoint = index
      return false
    }
    return undefined
  })
  return items.slice(cutPoint)
}

/** @internal */
export class Item {
  constructor(
    // The (forward) step map for this item.
    readonly map: StepMap,
    // The inverted step
    readonly step?: Step<any>,
    // If this is non-null, this item is the start of a group, and
    // this selection is the starting selection for the group (the one
    // that was active before the first step was applied)
    readonly selection?: SelectionBookmark<any>,
    // If this item is the inverse of a previous mapping on the stack,
    // this points at the inverse's offset
    readonly mirrorOffset?: number
  ) {}

  merge(other: Item): Option.Option<Item> {
    if (!this.step || !other.step || other.selection) return Option.none()
    return Option.map(other.step.merge(this.step), (step) => new Item(step.getMap().invert(), step, this.selection))
  }
}

/**
 * The value of the state field that tracks undo/redo history for that
 * state. Will be stored in the plugin state when the history plugin is
 * active. Its contents are opaque.
 *
 * @since 0.1.0
 * @category models
 */
export class HistoryState {
  /** @internal */
  constructor(
    /** @internal */
    readonly done: Branch,
    /** @internal */
    readonly undone: Branch,
    /** @internal */
    readonly prevRanges: Option.Option<ReadonlyArray<number>>,
    /** @internal */
    readonly prevTime: number,
    /** @internal */
    readonly prevComposition: number
  ) {}
}

interface HistoryMeta {
  readonly redo: boolean
  readonly historyState: HistoryState
}

// Whether `tr` carries a truthy metadata value under `key`.
const hasMeta = (tr: Transaction<any>, key: Parameters<Transaction<any>["getMeta"]>[0]): boolean =>
  Option.exists(tr.getMeta(key), Boolean)

// Whether `tr` opts out of history with an `"addToHistory": false` meta.
const skipsHistory = (tr: Transaction<any>): boolean =>
  Option.getOrUndefined(tr.getMeta<boolean>("addToHistory")) === false

// Record a transformation in undo history.
function applyTransaction(
  history: HistoryState,
  state: EditorState<any, any, any>,
  tr: Transaction<any>,
  options: HistoryConfig
): HistoryState {
  const historyTr = Option.getOrUndefined(tr.getMeta<HistoryMeta>(historyKey))
  if (historyTr) return historyTr.historyState

  if (hasMeta(tr, closeHistoryKey)) history = new HistoryState(history.done, history.undone, Option.none(), 0, -1)

  const appended = Option.getOrUndefined(tr.getMeta<Transaction<any>>("appendedTransaction"))
  const rebased = Option.filter(tr.getMeta<number>("rebased"), Boolean)

  if (Array.isReadonlyArrayEmpty(tr.steps)) {
    return history
  } else if (appended && hasMeta(appended, historyKey)) {
    if (Option.exists(appended.getMeta<HistoryMeta>(historyKey), (meta) => meta.redo)) {
      return new HistoryState(
        history.done.addTransform(tr, Option.none(), options, mustPreserveItems(state)),
        history.undone,
        Option.some(rangesFor(tr.mapping.maps)),
        history.prevTime,
        history.prevComposition
      )
    } else {
      return new HistoryState(
        history.done,
        history.undone.addTransform(tr, Option.none(), options, mustPreserveItems(state)),
        Option.none(),
        history.prevTime,
        history.prevComposition
      )
    }
  } else if (!skipsHistory(tr) && !(appended && skipsHistory(appended))) {
    // Group transforms that occur in quick succession into one event.
    const composition = Option.getOrUndefined(tr.getMeta<number>("composition"))
    const newGroup =
      history.prevTime === 0 ||
      (!appended &&
        history.prevComposition !== composition &&
        (history.prevTime < (tr.time || 0) - options.newGroupDelay || !isAdjacentTo(tr, history.prevRanges)))
    const prevRanges = appended ? mapRanges(history.prevRanges, tr.mapping) : Option.some(rangesFor(tr.mapping.maps))
    return new HistoryState(
      history.done.addTransform(
        tr,
        newGroup ? Option.some(state.selection.getBookmark()) : Option.none(),
        options,
        mustPreserveItems(state)
      ),
      Branch.empty,
      prevRanges,
      tr.time,
      composition == null ? history.prevComposition : composition
    )
  } else if (Option.isSome(rebased)) {
    // Used by the collab module to tell the history that some of its
    // content has been rebased.
    return new HistoryState(
      history.done.rebased(tr, rebased.value),
      history.undone.rebased(tr, rebased.value),
      mapRanges(history.prevRanges, tr.mapping),
      history.prevTime,
      history.prevComposition
    )
  } else {
    return new HistoryState(
      history.done.addMaps(tr.mapping.maps),
      history.undone.addMaps(tr.mapping.maps),
      mapRanges(history.prevRanges, tr.mapping),
      history.prevTime,
      history.prevComposition
    )
  }
}

function isAdjacentTo(transform: Transform<any>, ranges: Option.Option<ReadonlyArray<number>>): boolean {
  if (Option.isNone(ranges)) return false
  const prevRanges = ranges.value
  if (!transform.docChanged) return true
  const pairs = Array.chunksOf(prevRanges, 2)
  let adjacent = false
  transform.mapping.maps[0].forEach((start, end) => {
    if (pairs.some(([from, to]) => start <= to && end >= from)) adjacent = true
  })
  return adjacent
}

// The changed ranges of the last map that changed anything.
const rangesFor = (maps: ReadonlyArray<StepMap>): Array<number> =>
  Array.findFirst(Array.reverse(maps), (map) => {
    const ranges: Array<number> = []
    map.forEach((_from, _to, from, to) => ranges.push(from, to))
    return Array.isArrayNonEmpty(ranges) ? Option.some(ranges) : Option.none()
  }).pipe(Option.getOrElse((): Array<number> => []))

const mapRanges = (
  ranges: Option.Option<ReadonlyArray<number>>,
  mapping: Mapping
): Option.Option<ReadonlyArray<number>> =>
  Option.map(ranges, (prev) =>
    Array.flatMap(Array.chunksOf(prev, 2), ([start, end]) => {
      const from = mapping.map(start, 1),
        to = mapping.map(end, -1)
      return from <= to ? [from, to] : []
    })
  )

// Where the last range that a step changes ends, in the document before it.
const endOfStep = (step: Step<any>, map: StepMap): Option.Option<number> => {
  let end: Option.Option<number> =
    step instanceof AddMarkStep || step instanceof RemoveMarkStep ? Option.some(step.to) : Option.none()
  map.forEach((_, oldEnd) => {
    end = Option.some(oldEnd)
  })
  return end
}

// A selection (valid in `state.doc`) at the end of the first change that has
// a position, or else the state's own. Steps before that one move nothing.
const selectionFromChanges = <Sc extends AnySchema>(state: EditorState<Sc, any, any>, tr: Transform<Sc>) =>
  Option.match(
    Array.findFirst(tr.steps, (step, index) => endOfStep(step, tr.mapping.maps[index] ?? StepMap.empty)),
    {
      onNone: () => state.selection,
      onSome: (pos) => Selection.near(state.doc.resolveUnsafe(pos))
    }
  )

// Apply the latest event from one branch to the document and shift the event
// onto the other branch.
function histTransaction<Sc extends AnySchema>(
  history: HistoryState,
  state: EditorState<Sc, any, any>,
  redo: boolean
): Option.Option<Transaction<Sc>> {
  const preserveItems = mustPreserveItems(state)
  const plugin = Option.getOrUndefined(historyKey.get(state))
  // Unreachable: callers only get here after reading the plugin's state.
  if (!plugin) return Option.none()
  // SAFETY: the history plugin's spec holds its config.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const histOptions = plugin.spec.config as HistoryConfig
  const popped = (redo ? history.undone : history.done).popEvent(state, preserveItems)
  if (Option.isNone(popped)) return Option.none()
  const pop = popped.value

  const selection = pop.selection.resolve(pop.transform.doc)
  const added = (redo ? history.done : history.undone).addTransform(
    pop.transform,
    Option.some(selectionFromChanges(state, pop.transform).getBookmark()),
    histOptions,
    preserveItems
  )

  const newHist = new HistoryState(redo ? added : pop.remaining, redo ? pop.remaining : added, Option.none(), 0, -1)
  return Option.some(pop.transform.setSelectionUnsafe(selection).setMeta(historyKey, { redo, historyState: newHist }))
}

let cachedPreserveItems = false,
  cachedPreserveItemsPlugins: ReadonlyArray<Plugin<any, any, any, any>> = []
// Check whether any plugin in the given state has a
// `historyPreserveItems` property in its spec, in which case we must
// preserve steps exactly as they came in, so that they can be
// rebased.
function mustPreserveItems(state: EditorState<any, any, any>): boolean {
  const plugins = state.plugins
  if (cachedPreserveItemsPlugins !== plugins) {
    cachedPreserveItemsPlugins = plugins
    cachedPreserveItems = plugins.some((plugin) => Boolean(plugin.spec.historyPreserveItems))
  }
  return cachedPreserveItems
}

/**
 * Set a flag on the given transaction that will prevent further steps
 * from being appended to an existing history event (so that they
 * require a separate undo command to undo).
 *
 * @since 0.1.0
 * @category transactions
 */
export const closeHistory = <Sc extends AnySchema>(tr: Transaction<Sc>): Transaction<Sc> =>
  tr.setMeta(closeHistoryKey, true)

const historyKey = new PluginKey<HistoryState>("history")

interface HistoryConfig {
  readonly depth: number
  readonly newGroupDelay: number
}
const closeHistoryKey = new PluginKey("closeHistory")

/**
 * Options for the history plugin.
 *
 * @since 0.1.0
 * @category models
 */
export interface HistoryOptions {
  /**
   * The amount of history events that are collected before the oldest
   * events are discarded. Defaults to 100.
   */
  readonly depth?: number

  /**
   * The delay between changes after which a new group should be
   * started. Defaults to 500 (milliseconds). Note that when changes
   * aren't adjacent, a new group is always started.
   */
  readonly newGroupDelay?: number
}

/**
 * A command provided by this module. It works with any schema and
 * needs no services.
 *
 * @since 0.1.0
 * @category models
 */
export type HistoryCommand = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  dispatch?: Dispatch<Sc>,
  view?: EditorViewLike
) => Effect.Effect<boolean>

/**
 * Returns a plugin that enables the undo history for an editor. The
 * plugin will track undo and redo stacks, which can be used with the
 * `undo` and `redo` commands.
 *
 * You can set an `"addToHistory"` metadata property of `false` on a
 * transaction to prevent it from being rolled back by undo.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { history, redo, undo } from "@thomasfosterau/effect-richtext/History"
 * import { EditorState, type Transaction } from "@thomasfosterau/effect-richtext/State"
 * import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * let state = EditorState.createUnsafe({ schema, doc: doc(p("")), plugins: [history()] })
 * const dispatch = (tr: Transaction<typeof schema>) =>
 *   Effect.sync(() => {
 *     state = state.applyUnsafe(tr)
 *   })
 *
 * state = state.applyUnsafe(state.tr.insertTextUnsafe("Hello"))
 * assert.strictEqual(state.doc.textContent, "Hello")
 *
 * Effect.runSync(undo(state, dispatch))
 * assert.strictEqual(state.doc.textContent, "")
 *
 * Effect.runSync(redo(state, dispatch))
 * assert.strictEqual(state.doc.textContent, "Hello")
 * ```
 *
 * @since 0.1.0
 * @category constructors
 */
export const history = (config: HistoryOptions = {}): Plugin<HistoryState> => {
  const options: HistoryConfig = {
    depth: config.depth || 100,
    newGroupDelay: config.newGroupDelay || 500
  }

  return new Plugin<HistoryState>({
    key: historyKey,

    state: {
      init() {
        return new HistoryState(Branch.empty, Branch.empty, Option.none(), 0, -1)
      },
      apply(tr, hist, state) {
        return applyTransaction(hist, state, tr, options)
      }
    },

    config: options,

    props: {
      handleDOMEvents: {
        beforeinput(view, inputEvent) {
          const inputType = inputEvent.inputType
          const command = inputType === "historyUndo" ? undo : inputType === "historyRedo" ? redo : null
          if (!command || !view.editable) return false
          inputEvent.preventDefault()
          return command(view.state, view.dispatch)
        }
      }
    }
  })
}

const buildCommand =
  (redo: boolean, scroll: boolean): HistoryCommand =>
  (state, dispatch) =>
    Effect.suspend(() => {
      const hist = Option.getOrUndefined(historyKey.getState(state))
      if (!hist || (redo ? hist.undone : hist.done).eventCount === 0) return Effect.succeed(false)
      if (dispatch) {
        const tr = histTransaction(hist, state, redo)
        if (Option.isSome(tr)) return Effect.as(dispatch(scroll ? tr.value.scrollIntoView() : tr.value), true)
      }
      return Effect.succeed(true)
    })

/**
 * A command that undoes the last change, if any.
 *
 * @since 0.1.0
 * @category commands
 */
export const undo: HistoryCommand = buildCommand(false, true)

/**
 * A command that redoes the last undone change, if any.
 *
 * @since 0.1.0
 * @category commands
 */
export const redo: HistoryCommand = buildCommand(true, true)

/**
 * A command that undoes the last change. Doesn't scroll the selection
 * into view.
 *
 * @since 0.1.0
 * @category commands
 */
export const undoNoScroll: HistoryCommand = buildCommand(false, false)

/**
 * A command that redoes the last undone change. Doesn't scroll the
 * selection into view.
 *
 * @since 0.1.0
 * @category commands
 */
export const redoNoScroll: HistoryCommand = buildCommand(true, false)

/**
 * The amount of undoable events available in a given state.
 *
 * @since 0.1.0
 * @category getters
 */
export const undoDepth = (state: EditorState<any, any, any>): number => {
  const hist = Option.getOrUndefined(historyKey.getState(state))
  return hist ? hist.done.eventCount : 0
}

/**
 * The amount of redoable events available in a given editor state.
 *
 * @since 0.1.0
 * @category getters
 */
export const redoDepth = (state: EditorState<any, any, any>): number => {
  const hist = Option.getOrUndefined(historyKey.getState(state))
  return hist ? hist.undone.eventCount : 0
}

/**
 * Returns true if the given transaction was generated by the history
 * plugin.
 *
 * @since 0.1.0
 * @category guards
 */
export const isHistoryTransaction = (tr: Transaction<any>): boolean => Option.isSome(tr.getMeta(historyKey))
