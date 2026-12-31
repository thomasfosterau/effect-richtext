import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { toggleMark } from "@thomasfosterau/effect-richtext/Commands"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { NodeSelection, Plugin, TextSelection } from "@thomasfosterau/effect-richtext/State"
import {
  blockquote,
  br,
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
import { Decoration, DecorationSet } from "@thomasfosterau/effect-richtext/View"
import * as Y from "yjs"
import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
import { type Mapping, readContent } from "../src/codec.ts"
import { toAbsolute, toRelative } from "../src/positions.ts"
import { makeEditors, type Peer } from "./editors.ts"

const expectAll = (peers: ReadonlyArray<Peer>, expected: Node<any>) =>
  Effect.forEach(
    peers,
    ({ view, fragment }) =>
      Effect.gen(function* () {
        assert.strictEqual(view.state.doc.toString(), expected.toString())
        assert.strictEqual((yield* Yjs.fromFragment(schema, fragment)).toString(), expected.toString())
      }),
    { concurrency: 1, discard: true }
  )

const firstText = ({ fragment }: Peer): Y.XmlText => {
  const text = fragment.firstChild instanceof Y.XmlElement ? fragment.firstChild.firstChild : undefined
  assert(text instanceof Y.XmlText)
  return text
}

// Every editor appends a last paragraph; the document must not get one from each.
const trailing = new Plugin({
  appendTransaction: (_, __, state) =>
    Option.exists(state.doc.lastChild, (last) => last.type.name === "paragraph")
      ? Option.none()
      : Option.some(state.tr.insertUnsafe(state.doc.content.size, p()))
})

describe("sync", () => {
  it.effect("shows the fragment's content, and later changes to it", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("hello")) })
      const [one, two] = peers
      yield* expectAll(peers, doc(p("hello")))
      one.type("!", 6)
      two.type("> ", 1)
      yield* expectAll(peers, doc(p("> hello!")))
    })
  )

  it.effect("converges when three editors change the document at once", () =>
    Effect.gen(function* () {
      const { offline, peers } = yield* makeEditors(3, { doc: doc(p("one"), p("two"), p("three")) })
      const [firstPeer, secondPeer, thirdPeer] = peers
      offline(() => {
        firstPeer.type("A", 4)
        firstPeer.view.dispatchUnsafe(firstPeer.view.state.tr.splitUnsafe(3))
        secondPeer.view.dispatchUnsafe(secondPeer.view.state.tr.addMark(6, 9, schema.marks.strong.createUnsafe()))
        thirdPeer.view.dispatchUnsafe(thirdPeer.view.state.tr.deleteUnsafe(10, 17).insertTextUnsafe("C", 9))
      })
      yield* expectAll(peers, doc(p("on"), p("eA"), p(strong("two"), "C")))
    })
  )

  it.effect("keeps what two editors type at once in an empty paragraph", () =>
    Effect.gen(function* () {
      const { offline, peers } = yield* makeEditors(2, { doc: doc(p()) })
      const [one, two] = peers
      offline(() => {
        one.type("one")
        two.type("two")
      })
      yield* expectAll(peers, doc(p("onetwo")))
      // The paragraph now has two shared texts: changes across them stay whole.
      offline(() => {
        one.type("X", 4)
        two.view.dispatchUnsafe(two.view.state.tr.deleteUnsafe(3, 5))
      })
      yield* expectAll(peers, doc(p("onXwo")))
    })
  )

  it.effect("doesn't split characters that share a surrogate", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("a😀b")) })
      const [one] = peers
      one.view.dispatchUnsafe(one.view.state.tr.insertTextUnsafe("😁", 2, 4))
      yield* expectAll(peers, doc(p("a😁b")))
    })
  )

  it.effect("leaves an empty shared document empty until someone types", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2)
      assert.deepStrictEqual(
        peers.map(({ fragment }) => fragment.length),
        [0, 0]
      )
      peers[1].type("a")
      yield* expectAll(peers, doc(p("a")))
    })
  )

  it.effect("changes only the text that changed, so decorations elsewhere stay", () =>
    Effect.gen(function* () {
      const highlight = new Plugin<DecorationSet>({
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, set) =>
            Option.isSome(tr.getMeta("highlight"))
              ? DecorationSet.create(tr.doc, [Decoration.inline(1, 6, { class: "hit" })])
              : set.map(tr.mapping, tr.doc)
        }
      })
      const { peers } = yield* makeEditors(2, {
        doc: doc(p("hello world"), p("x")),
        plugins: ({ doc: ydoc }) => [Yjs.sync(ydoc.getXmlFragment(Yjs.defaultField)), highlight]
      })
      const [one, two] = peers
      one.view.dispatchUnsafe(one.view.state.tr.setMeta("highlight", true))
      two.type("big ", 7)
      two.type("y", 18)
      const found = Option.map(highlight.getState(one.view.state), (set) =>
        set.find().map(({ from, to }) => [from, to])
      )
      assert.deepStrictEqual(found, Option.some([[1, 6]]))
    })
  )

  it.effect("keeps the selection on the content it was on, and pending marks", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("hello"), p("a", img())) })
      const [one, two] = peers
      const select = (selection: TextSelection<any> | NodeSelection<any>) =>
        one.view.dispatchUnsafe(one.view.state.tr.setSelectionUnsafe(selection))
      select(TextSelection.createUnsafe(one.view.state.doc, 5, 2))
      two.type(">>", 1)
      assert.deepStrictEqual([one.view.state.selection.anchor, one.view.state.selection.head], [7, 4])

      select(TextSelection.createUnsafe(one.view.state.doc, 7))
      assert.isTrue(one.run(toggleMark(schema.marks.strong)))
      two.type("<", 1)
      one.type("B")
      yield* expectAll(peers, doc(p("<>>hell", strong("B"), "o"), p("a", img())))

      select(NodeSelection.createUnsafe(one.view.state.doc, 13))
      two.view.dispatchUnsafe(two.view.state.tr.insertUnsafe(0, h1("title")))
      const { selection } = one.view.state
      assert.isTrue(selection instanceof NodeSelection && selection.node.type.name === "image")
    })
  )

  it.effect("doesn't write what plugins append to others' changes", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(3, {
        doc: doc(p("a")),
        plugins: ({ doc: ydoc }) => [Yjs.sync(ydoc.getXmlFragment(Yjs.defaultField)), trailing]
      })
      const { view } = peers[0]
      view.dispatchUnsafe(view.state.tr.insertUnsafe(3, h1("end")))
      yield* expectAll(peers, doc(p("a"), h1("end"), p()))
    })
  )

  it.effect("removes content the schema refuses, but keeps text whose marks it doesn't know", () =>
    Effect.gen(function* () {
      const { peers } = yield* makeEditors(2, { doc: doc(p("a")) })
      const [one] = peers
      one.shared.doc.transact(() => {
        firstText(one).format(0, 1, { sparkle: {} })
        one.fragment.insert(1, [new Y.XmlElement("unknown")])
      })
      assert.strictEqual(one.fragment.length, 1)
      assert.isTrue(peers.every(({ view }) => view.state.doc.eq(doc(p("a")))))
      // Editing around the unknown mark leaves it for the clients that know it.
      one.type("b", 2)
      assert.deepStrictEqual(firstText(peers[1]).toDelta(), [{ insert: "ab", attributes: { sparkle: {} } }])
    })
  )

  it("maps every position to a relative one and back", () => {
    const node = doc(h1("ab"), blockquote(p("a", em("b"), img(), "c"), p()), ul(li(p("x"), p(br()))), p())
    const fragment = Yjs.toYDoc(node).getXmlFragment(Yjs.defaultField)
    const mapping: Mapping = new WeakMap()
    readContent({ schema, mapping, onInvalid: () => {}, onInvalidMark: () => {} }, fragment)
    const back = Array.from({ length: node.content.size + 1 }, (_, pos) =>
      toAbsolute(fragment, toRelative(fragment, pos, mapping), mapping)
    )
    assert.deepStrictEqual(
      back,
      back.map((_, pos) => Option.some(pos))
    )
  })
})
