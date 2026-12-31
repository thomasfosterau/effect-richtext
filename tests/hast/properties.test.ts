// The attribute table against property-information's, which rehype's plugins read trees by.
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import { fromHtml } from "hast-util-from-html"
import { find, html, svg } from "property-information"
import { toAttribute, toProperty } from "../../src/hast/properties.ts"

const attributes = Array.map(Record.values(html.property), ({ attribute }) => attribute).filter(
  (attribute) => !attribute.startsWith("on")
)
const svgAttributes = Array.map(Record.values(svg.property), ({ attribute }) => attribute).filter(
  (attribute) => !attribute.startsWith("on")
)
const data = ["data-a", "data-foo-bar", "data-1", "data-a-1b", "data-foo-", "unknown", "x-y"]

// The property rehype's HTML parser gives an attribute.
const parsed = (tag: string, attribute: string, value: string) => {
  const [element] = fromHtml(`<${tag} ${attribute}="${value}">`, { fragment: true, space: "html" }).children
  assert.isDefined(element)
  return element.type === "element" ? Record.toEntries(element.properties) : []
}

describe("attributes as properties", () => {
  it.each([
    ["HTML", html, [...attributes, ...data], false],
    ["SVG", svg, svgAttributes, true]
  ] as const)("have property-information's names in %s, and come back from them", (_, schema, names, isSvg) => {
    const properties = names.map((name) => toProperty(name, "", isSvg)[0])
    assert.deepStrictEqual(
      properties,
      names.map((name) => find(schema, name).property)
    )
    assert.deepStrictEqual(
      properties.map((property) => Option.map(toAttribute(property, "x", isSvg), ([attribute]) => attribute)),
      names.map((name) => Option.some(name))
    )
  })

  it("have the values rehype's parser gives them", () => {
    const names = [...attributes.filter((attribute) => !attribute.includes(":")), ...data]
    names.forEach((name) => {
      ;["", "a", "a b", "a, b", "1", "1,2", "true", " a  b ", "a,", name].forEach((value) => {
        assert.deepStrictEqual([toProperty(name, value, false)], parsed("i", name, value), `${name}="${value}"`)
      })
    })
  })
})
