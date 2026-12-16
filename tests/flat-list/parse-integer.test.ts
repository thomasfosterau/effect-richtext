// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { parseInteger } from "../../src/flat-list/utils.ts"

describe("parseInteger", () => {
  it("can parse integer string", () => {
    expect(parseInteger("0")).toBe(0)
    expect(parseInteger("1")).toBe(1)
    expect(parseInteger("-10")).toBe(-10)
    expect(parseInteger("999")).toBe(999)
  })

  it("can parse float string", () => {
    expect(parseInteger("1.1")).toBe(1)
    expect(parseInteger("1.9")).toBe(1)
    expect(parseInteger("-1.1")).toBe(-1)
    expect(parseInteger("-1.9")).toBe(-1)
    expect(parseInteger("-999.9")).toBe(-999)
  })

  it("can parse non number", () => {
    expect(parseInteger("Hello")).toBe(null)
  })

  it("can handle null and undefined", () => {
    expect(parseInteger(null)).toBe(null)
    expect(parseInteger(undefined)).toBe(null)
  })
})
