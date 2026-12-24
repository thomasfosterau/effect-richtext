// Ported from prosemirror-changeset/test/test-changed-range.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Changeset from "@thomasfosterau/effect-richtext/Changeset"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { Transform } from "@thomasfosterau/effect-richtext/Transform"

const mk = (doc0: Node<any>, change: (tr: Transform<any>) => Transform<any>) => {
  const tr = change(new Transform(doc0))
  const set0 = Changeset.make<string>(doc0)
  return { doc0, tr, set0, set: set0.addSteps(tr.doc, tr.mapping.maps, "a") }
}

describe("Changeset.changedRange", () => {
  it("returns null for identical sets", () => {
    const { set, doc0, tr } = mk(doc(p("foo")), (tr) =>
      tr
        .replaceWithUnsafe(2, 3, schema.textUnsafe("aaaa"))
        .replaceWithUnsafe(1, 1, schema.textUnsafe("xx"))
        .deleteUnsafe(5, 7)
    )
    assert.deepStrictEqual(set.changedRange(set), Option.none())
    assert.deepStrictEqual(
      set.changedRange(Changeset.make<string>(doc0).addSteps(tr.doc, tr.mapping.maps, "a")),
      Option.none()
    )
  })

  it("returns only the changed range in simple cases", () => {
    const { set0, set, tr } = mk(doc(p("abcd")), (tr) => tr.replaceWithUnsafe(2, 4, schema.textUnsafe("u")))
    assert.deepStrictEqual(set0.changedRange(set, tr.mapping.maps), Option.some({ from: 2, to: 3 }))
  })

  it("expands to cover updated spans", () => {
    const { doc0, set0, set, tr } = mk(doc(p("abcd")), (tr) =>
      tr.replaceWithUnsafe(2, 2, schema.textUnsafe("c")).deleteUnsafe(3, 5)
    )
    const set1 = Changeset.make<string>(doc0).addSteps(tr.docs[1], [tr.mapping.maps[0]], "a")
    assert.deepStrictEqual(set0.changedRange(set1, [tr.mapping.maps[0]]), Option.some({ from: 2, to: 3 }))
    assert.deepStrictEqual(set1.changedRange(set, [tr.mapping.maps[1]]), Option.some({ from: 2, to: 3 }))
  })

  it("detects changes in deletions", () => {
    const { set } = mk(doc(p("abc")), (tr) => tr.deleteUnsafe(2, 3))
    assert.deepStrictEqual(set.changedRange(set.map(() => "b")), Option.some({ from: 2, to: 2 }))
  })

  it("sees a change past the end of the other set", () => {
    const { set, set0 } = mk(doc(p("abcd")), (tr) => tr.insertUnsafe(5, schema.textUnsafe("x")))
    assert.deepStrictEqual(set.changedRange(set0), Option.some({ from: 5, to: 6 }))
  })
})

describe("ChangeJSON", () => {
  const Changes = Schema.Array(Changeset.ChangeJSON(Schema.String))

  it("restores a changeset that keeps tracking", () => {
    const { doc0, set, tr } = mk(doc(p("abcd")), (start) => start.deleteUnsafe(2, 4))
    const changes = Schema.decodeSync(Changes)(Schema.encodeSync(Changes)(set.changes))
    const next = new Transform(tr.doc).insertUnsafe(2, schema.textUnsafe("bc"))
    const restored = Changeset.make(doc0, { changes })
    assert.deepStrictEqual(restored.addSteps(next.doc, next.mapping.maps, "b").changes, [])
  })

  it("refuses spans that don't cover the change", () => {
    const change = { fromA: 1, toA: 3, fromB: 1, toB: 1, deleted: [{ length: 1, data: "a" }], inserted: [] }
    assert.isTrue(Option.isNone(Schema.decodeOption(Changes)([change])))
  })
})
