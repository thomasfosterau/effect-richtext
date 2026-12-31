/**
 * Complex editing workloads, written once against the `Lib` seam: each
 * builds its document from JSON, runs a deterministic sequence of edits
 * and returns the final document, so the same workload on two libraries
 * must return equal documents (workloads.test.ts) and can be
 * timed against each other (`run.ts`).
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import { type Append, between, deepListJSON, type Filter, type Lib, proseJSON, random, type Types } from "./lib.ts"

/**
 * One workload: runs against a library adapter and returns the final
 * document.
 *
 * @since 0.1.0
 * @category models
 */
export type Workload = <T extends Types>(A: Lib<T>) => T["node"]

const repeat = <S>(count: number, init: S, transform: (s: S, i: number) => S): S =>
  Array.reduce(
    Array.makeBy(count, (index) => index),
    init,
    transform
  )

// The start of every occurrence of `word` in the document's text.
const findAll = <T extends Types>(lib: Lib<T>, doc: T["node"], word: string): Array<number> => {
  const out: Array<number> = []
  lib.forEachText(doc, (text, pos) => {
    const parts = text.split(word)
    parts.slice(0, -1).reduce((at, part) => {
      out.push(at + part.length)
      return at + part.length + word.length
    }, pos)
  })
  return out
}

const sampleInline = <T extends Types>(lib: Lib<T>, doc: T["node"], resolve: () => number): number => {
  const pos = between(resolve, 1, lib.contentSize(doc))
  return lib.inlineAt(doc, pos) ? pos : sampleInline(lib, doc, resolve)
}

// `n` random positions inside textblocks.
const textPositions = <T extends Types>(lib: Lib<T>, doc: T["node"], count: number, seed: number): Array<number> => {
  const resolve = random(seed)
  return Array.makeBy(count, () => sampleInline(lib, doc, resolve))
}

const firstTextPosition = <T extends Types>(lib: Lib<T>, doc: T["node"], seed: number): number =>
  sampleInline(lib, doc, random(seed))

const range = (from: number, to: number): readonly [number, number] => [from, to]

const tick = (position: number): readonly [string, number] => ["tick", position]

const typeText = <T extends Types>(lib: Lib<T>, state: T["state"], text: string): T["state"] => {
  const tr = lib.tr(state)
  lib.insertText(tr, text)
  return lib.apply(state, tr)
}

const medium = (): NodeJSON => proseJSON(400)
const big = (): NodeJSON => proseJSON(2000)

// prosemirror-collab's `rebaseSteps`: undo the local steps, apply the
// remote ones, then map each local step over them and reapply it.
const collab: Workload = (lib) => {
  const base = lib.fromJSON(medium())
  const edit = (seed: number) => {
    const tr = lib.tr(lib.create(base, []))
    const transform = lib.asTransform(tr)
    textPositions(lib, base, 40, seed).forEach((textPosition) =>
      lib.replaceText(tr, "x", lib.mapPos(transform, textPosition), lib.mapPos(transform, textPosition))
    )
    return transform
  }
  const local = edit(11)
  const remote = edit(12)
  const localSteps = lib.steps(local)
  const transformResult = lib.transform(lib.transformDoc(local))
  const mapping = lib.mapping()
  const apply = (step: ReturnType<typeof lib.invert>) => {
    lib.step(transformResult, step)
    lib.appendStepMap(mapping, step, Option.none())
  }
  Array.reverse(Array.zipWith(localSteps, lib.docs(local), lib.invert)).forEach(apply)
  lib.steps(remote).forEach(apply)
  localSteps.reduce((mapFrom, step) => {
    const mirror = mapFrom - 1
    Option.map(lib.mapStep(step, mapping, mapFrom), (mapped) => {
      if (lib.maybeStep(transformResult, mapped)) lib.appendStepMap(mapping, mapped, Option.some(mirror))
    })
    return mirror
  }, localSteps.length)
  return lib.transformDoc(transformResult)
}

const history: Workload = (lib) => {
  const doc = lib.fromJSON(medium())
  const start = lib.createAt(doc, [lib.history()], firstTextPosition(lib, doc, 3))
  const typed = repeat(1500, start, (state, index) => {
    const tr = lib.tr(state)
    lib.insertText(tr, index % 7 === 0 ? " " : "a")
    lib.setTime(tr, Math.floor(index / 20) * 1000)
    return lib.apply(state, tr)
  })
  const undone = repeat(40, typed, (state) => lib.run(lib.undo, state))
  return lib.doc(repeat(40, undone, (state) => lib.run(lib.redo, state)))
}

const findReplace: Workload = (lib) => {
  const doc = lib.fromJSON(big())
  const tr = lib.tr(lib.create(doc, []))
  const transform = lib.asTransform(tr)
  findAll(lib, doc, "dolor").forEach((position) =>
    lib.replaceText(tr, "DOLOR SIT", lib.mapPos(transform, position), lib.mapPos(transform, position + 5))
  )
  return lib.transformDoc(transform)
}

const liveSearch: Workload = <T extends Types>(lib: Lib<T>) => {
  const doc = lib.fromJSON(medium())
  const matches = (data: typeof doc) =>
    lib.decorations(
      data,
      findAll(lib, data, "lorem").map((position) => range(position, position + 5)),
      "m"
    )
  const search = lib.statePlugin({
    init: matches,
    apply: (tr, set) => (lib.docChanged(tr) ? matches(lib.trDoc(tr)) : set),
    filter: Option.none<Filter<T>>(),
    append: Option.none<Append<T, T["decorations"]>>()
  })
  const start = lib.createAt(doc, [search], firstTextPosition(lib, doc, 4))
  return lib.doc(repeat(100, start, (state, index) => typeText(lib, state, index % 5 === 0 ? "lorem " : "l")))
}

const mappedDecorations: Workload = <T extends Types>(lib: Lib<T>) => {
  const doc = lib.fromJSON(big())
  const highlight = lib.statePlugin({
    init: (data) =>
      lib.decorations(
        data,
        findAll(lib, data, "sit").map((position) => range(position, position + 3)),
        "h"
      ),
    apply: (tr, set) => lib.mapDecorations(set, tr),
    filter: Option.none<Filter<T>>(),
    append: Option.none<Append<T, T["decorations"]>>()
  })
  const start = lib.createAt(doc, [highlight], firstTextPosition(lib, doc, 6))
  return lib.doc(repeat(300, start, (state) => typeText(lib, state, "s")))
}

// Every fifth plugin appends a transaction whenever its step count hits a
// multiple of 50.
const pluginHeavy: Workload = <T extends Types>(lib: Lib<T>) => {
  const doc = lib.fromJSON(medium())
  const appendTick = (position: number) => (trs: ReadonlyArray<T["transaction"]>, count: number) =>
    trs.some((tr) => lib.docChanged(tr)) && count % 50 === 0 ? Option.some(tick(position)) : Option.none()
  const plugins = Array.makeBy(25, (index) =>
    lib.statePlugin({
      init: () => 0,
      apply: (tr, count) => (lib.docChanged(tr) ? count + lib.stepCount(tr) : count),
      filter: Option.some(() => true),
      append: index % 5 === 0 ? Option.some(appendTick(index)) : Option.none<Append<T, number>>()
    })
  )
  const start = lib.createAt(doc, plugins, firstTextPosition(lib, doc, 7))
  return lib.doc(repeat(300, start, (state) => typeText(lib, state, "p")))
}

const deepLists: Workload = (lib) => {
  const doc = lib.fromJSON(deepListJSON(7, 3))
  const targets = textPositions(lib, doc, 200, 8)
  const end = targets.reduce(
    (state, target, index) => {
      const pos = Math.min(target, lib.contentSize(lib.doc(state)) - 2)
      return lib.run(index % 2 === 0 ? lib.sinkListItem : lib.liftListItem, lib.select(state, pos, pos))
    },
    lib.create(doc, [])
  )
  return lib.doc(end)
}

const markChurn: Workload = (lib) => {
  const doc = lib.fromJSON(big())
  const transformResult = lib.transform(doc)
  const em = lib.mark("em")
  findAll(lib, doc, "amet")
    .slice(0, 1500)
    .forEach((position, index) =>
      index % 2 === 0
        ? lib.addMark(transformResult, position, position + 4, em)
        : lib.removeMark(transformResult, position, position + 4, em)
    )
  lib.clearMarks(transformResult, 0, lib.contentSize(lib.transformDoc(transformResult)))
  return lib.transformDoc(transformResult)
}

const snapshot: Workload = (lib) => {
  const doc = lib.fromJSON(big())
  const start = lib.create(doc, [lib.history()])
  const tr = lib.tr(start)
  lib.replaceText(tr, "x", 5, 5)
  return lib.doc(lib.roundTrip(lib.apply(start, tr), [lib.history()]))
}

const commandStream: Workload = (lib) => {
  const resolve = random(13)
  const end = repeat(600, lib.create(lib.fromJSON(medium()), []), (state) => {
    const doc = lib.doc(state)
    const size = lib.contentSize(doc)
    const from = between(resolve, 1, size)
    const to = resolve() < 0.7 ? from : between(resolve, 1, size)
    if (!lib.inlineAt(doc, from) || !lib.inlineAt(doc, to)) return state
    const selected = lib.select(state, from, to)
    return Option.match(Array.get(lib.commands, between(resolve, 0, lib.commands.length)), {
      onNone: () => selected,
      onSome: (command) => lib.run(command, selected)
    })
  })
  return lib.doc(end)
}

const blockMoves: Workload = (lib) => {
  const resolve = random(21)
  return repeat(300, lib.fromJSON(big()), (doc) => {
    const index = between(resolve, 0, lib.childCount(doc) - 2)
    const pos = repeat(index, 0, (at, innerIndex) => at + lib.nodeSize(lib.child(doc, innerIndex)))
    const node = lib.child(doc, index)
    const next = lib.child(doc, index + 1)
    const transformResult = lib.transform(doc)
    lib.delete(transformResult, pos, pos + lib.nodeSize(node))
    lib.insert(transformResult, pos + lib.nodeSize(next), node)
    return lib.transformDoc(transformResult)
  })
}

/**
 * The workloads, by name.
 *
 * @since 0.1.0
 * @category workloads
 */
export const workloads: ReadonlyArray<readonly [name: string, run: Workload]> = [
  ["collab: rebase 40 local steps over 40 remote steps (400 blocks)", collab],
  ["history: 1500 keystrokes in 75 groups, undo 40, redo 40 (400 blocks)", history],
  ["find & replace: every 'dolor' in one transaction (2000 blocks)", findReplace],
  ["live search: rebuild ~2k match decorations per keystroke, 100 keys (400 blocks)", liveSearch],
  ["mapped decorations: ~5k inline decorations through 300 keystrokes (2000 blocks)", mappedDecorations],
  ["plugin-heavy state: 25 plugins with appendTransaction, 300 keystrokes (400 blocks)", pluginHeavy],
  ["deep lists: 200 sink/lift list item commands at depth 7", deepLists],
  ["mark churn: toggle em on 1500 words in one transform, then strip all marks (2000 blocks)", markChurn],
  ["state snapshot: toJSON and fromJSON with history (2000 blocks)", snapshot],
  ["command stream: 600 commands on random selections (400 blocks)", commandStream],
  ["block moves: 300 cut-and-paste block moves (2000 blocks)", blockMoves]
]
