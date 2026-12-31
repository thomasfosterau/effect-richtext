// The package root and the `exports` map: every module is a namespace of
// the root, and each deprecated lowercase subpath points at its module.
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import * as Root from "@thomasfosterau/effect-richtext"
import pkg from "../package.json" with { type: "json" }

const subpaths = Record.keys(pkg.exports)

const modules = Array.filter(subpaths, (key) => /^\.\/[A-Z]/.test(key))

describe("package root", () => {
  it("leaves out only the modules that register state on import or need an optional peer", () => {
    const names = Array.map(modules, (key) => key.slice(2))
    const missing = Array.difference(names, Record.keys(Root))
    assert.deepStrictEqual(Array.sort(missing, Order.String), [
      "Annotation",
      "GapCursor",
      "HtmlParser",
      "Pandoc",
      "Svelte",
      "Tables",
      "TestBuilder"
    ])
  })
})

describe("exports map", () => {
  it("points each deprecated lowercase subpath at its PascalCase module", () => {
    const deprecated = Array.filter(subpaths, (key) => /^\.\/[a-z]/.test(key) && !key.startsWith("./compat/"))
    const aliased = Array.filter(deprecated, (key) => key !== "./package.json")
    // Modules added after 0.2 have no lowercase alias.
    const newer = [
      "./Annotation",
      "./Autocomplete",
      "./BlockId",
      "./CodeHighlight",
      "./Collab",
      "./EffectMarkdown",
      "./Embed",
      "./FlatList",
      "./Hast",
      "./HtmlParser",
      "./Maths",
      "./Changeset",
      "./Search",
      "./TextProjection",
      "./Mdast",
      "./Native",
      "./Pandoc",
      "./PortableText",
      "./Svelte",
      "./Tables",
      "./UrlPolicy"
    ]
    assert.strictEqual(aliased.length, modules.length - newer.length)
    const pascal = Array.map(aliased, (key) =>
      Option.map(
        Array.findFirst(modules, (module) => module.toLowerCase() === key.replaceAll("-", "")),
        (module) => pkg.exports[module]
      )
    )
    assert.deepStrictEqual(
      pascal,
      Array.map(aliased, (key) => Option.some(pkg.exports[key]))
    )
  })
})
