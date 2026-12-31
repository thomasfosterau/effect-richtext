// Random edits by three editors, some of them at once: whatever they do, the
// editors must end up with the document the shared types hold.
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import { lift, setBlockType, toggleMark, wrapIn } from "@thomasfosterau/effect-richtext/Commands"
import { wrapInList } from "@thomasfosterau/effect-richtext/SchemaList"
import { TextSelection } from "@thomasfosterau/effect-richtext/State"
import {
  blockquote,
  code_block,
  doc,
  em,
  h1,
  img,
  li,
  p,
  schema,
  strong,
  ul
} from "@thomasfosterau/effect-richtext/TestBuilder"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import { makeEditors, type Peer } from "./editors.ts"

// mulberry32
const makeRandom = (seed: number) => {
  let state = seed
  return (below: number): number => {
    state = (state + 0x6d2b79f5) | 0
    let product = Math.imul(state ^ (state >>> 15), 1 | state)
    product = (product + Math.imul(product ^ (product >>> 7), 61 | product)) ^ product
    return Math.floor((((product ^ (product >>> 14)) >>> 0) / 4294967296) * below)
  }
}

const start = doc(
  h1("Title"),
  p("some ", em("text"), img(), " here"),
  ul(li(p("one")), li(p("two"), blockquote(p("quoted")))),
  code_block("code"),
  p()
)

const { nodes, marks } = schema

const commands = [
  toggleMark(marks.strong),
  toggleMark(marks.code),
  toggleMark(marks.link, { href: "x" }),
  setBlockType(nodes.heading, { level: 2 }),
  setBlockType(nodes.code_block),
  setBlockType(nodes.paragraph),
  wrapIn(nodes.blockquote),
  wrapInList(nodes.ordered_list, { order: 3 }),
  lift,
  Yjs.undoCommand,
  Yjs.redoCommand
]

const edit = (peer: Peer, random: (below: number) => number): void => {
  const { view } = peer
  const { size } = view.state.doc.content
  const $anchor = view.state.doc.resolveUnsafe(random(size + 1))
  const $head = random(3) ? view.state.doc.resolveUnsafe(Math.min(size, $anchor.pos + random(12))) : $anchor
  view.dispatchUnsafe(view.state.tr.setSelectionUnsafe(TextSelection.between($anchor, $head)))
  const { tr } = view.state
  const action = random(10)
  if (action < 4) view.dispatchUnsafe(tr.insertTextUnsafe("abcd".slice(0, 1 + random(4))))
  else if (action < 5) view.dispatchUnsafe(tr.deleteSelection())
  else if (action < 6) view.dispatchUnsafe(tr.deleteSelection().splitUnsafe(tr.selection.from))
  else if (action < 7) view.dispatchUnsafe(tr.replaceSelectionWith(random(2) ? img() : p("new ", strong("block"))))
  else peer.run(commands[random(commands.length)])
}

const converges = Effect.fnUntraced(function* (seed: number) {
  const random = makeRandom(seed)
  const { offline, peers } = yield* makeEditors(3, { doc: start })
  yield* Effect.forEach(
    Array.range(0, 7),
    (round) =>
      Effect.gen(function* () {
        offline(() => peers.forEach((peer) => Array.range(0, random(4)).forEach(() => edit(peer, random))))
        edit(peers[random(3)], random)
        const shared = yield* Yjs.fromFragment(schema, peers[0].fragment)
        yield* shared.check()
        peers.forEach(({ view }, index) => {
          assert.strictEqual(
            view.state.doc.toString(),
            shared.toString(),
            `seed ${seed}, round ${round}, editor ${index}`
          )
        })
      }),
    { concurrency: 1, discard: true }
  )
})

const runs = 15

describe("random edits", () => {
  it.effect(
    "converge",
    () =>
      Effect.forEach(Array.range(1, runs), (seed) => Effect.scoped(converges(seed)), {
        concurrency: 1,
        discard: true
      }),
    60_000
  )
})
