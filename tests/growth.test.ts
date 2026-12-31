import { assert, describe, it } from "vite-plus/test"
import { allGrammars, tokenize } from "@thomasfosterau/effect-richtext/CodeHighlight"
import { gfmParser, gfmSerializer } from "@thomasfosterau/effect-richtext/Markdown"
import * as Maths from "@thomasfosterau/effect-richtext/Maths"
import { growth, LINEAR } from "./utils/growth.ts"

const SIZE = 4000
const repeat = (text: string, length: number) => text.repeat(Math.ceil(length / text.length))

// Coverage on a busy machine is many times slower.
describe("time grows with the input, not its square", { timeout: 30_000 }, () => {
  it.each(["frac", "1", "\\alpha ", "\\begin{matrix}a&b\\\\c\\end{matrix}"])("TeX read and printed: %s", (text) => {
    assert.isBelow(
      growth((count) => Maths.toTex(Maths.parseTexUnsafe(repeat(text, count))), 2 * SIZE),
      LINEAR
    )
  })

  it.each(["--c--", "/[", "/[/]", "a:b(", "a b", "<!", "'", "$a", "r#"])("highlighted code: %s", (text) => {
    assert.isBelow(
      growth((count) => allGrammars.forEach((grammar) => tokenize(grammar, repeat(text, count))), SIZE),
      LINEAR
    )
  })

  it.each(["foo.com ", "a@b.co ", "[^a", "[^a]: b\n\n", "- [x] a\n", "|a|\n|-|\n"])(
    "GFM read and written: %s",
    (text) => {
      const parser = gfmParser()
      assert.isBelow(
        growth((count) => gfmSerializer.serializeUnsafe(parser.parseUnsafe(repeat(text, count))), 2 * SIZE),
        LINEAR
      )
    }
  )
})
