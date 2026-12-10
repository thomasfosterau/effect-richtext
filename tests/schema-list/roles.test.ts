// The list nodes play the core catalog's list roles.
import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { Role } from "@thomasfosterau/effect-richtext/Model"
import { li, ol, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { getSome } from "../utils/option.ts"

describe("list roles", () => {
  it("reads an ordered list's order as the start of its view, and writes it back", () => {
    assert.deepStrictEqual(Role.get(ol({ order: 3 }, li(p("x"))), Role.orderedList), Option.some({ start: 3 }))
    const built = getSome(Role.buildUnsafe(schema, Role.orderedList, { start: 4 }))
    assert.strictEqual(built.type.name, "ordered_list")
    assert.strictEqual(built.attrs.order, 4)
  })
})
