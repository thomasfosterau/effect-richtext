import { assert, describe, it } from "@effect/vitest"
import { defaultMarkdownParser, defaultMarkdownSerializer } from "@thomasfosterau/effect-richtext/Markdown"

describe("Markdown that reads back as the document it was written from", () => {
  it.each([
    ["emphasis against other emphasis and a letter", "**b***c*d", "**&#98;**_&#99;_&#100;"],
    ["the same before a hard break", "**b***c*d\\\ne", "**&#98;**_&#99;_&#100;\\\n&#101;"],
    ["a control character against emphasis", "&#42;*\u0007*", "&#42;*\u0007*"],
    ["an underscore beside another", "**`a`**_#\\_\\_b)_\\\nc", "**`a`**_#\\_\\_b)_\\\nc"],
    ["underscores within a word", "a__b", "a__b"],
    ["a quote in a tight item", "* a\n  > b\n* c", "* a\n  > b\n* c"],
    ["code and a heading in a tight item", "* a\n  ```\n  b\n  ```\n  c\n  # d", "* a\n  ```\n  b\n  ```\n  c\n  # d"],
    ["a quote after a list in a tight item", "* a\n  * b\n  > c", "* a\n  * b\n  > c"],
    ["lists that hold nothing", "* + *", "* + * "],
    ["a line of equals signs", "a\\\n\\=", "a\\\n\\="]
  ])("%s", (_, source, written) => {
    const doc = defaultMarkdownParser.parseUnsafe(source)
    assert.strictEqual(defaultMarkdownSerializer.serializeUnsafe(doc), written)
    const again = defaultMarkdownParser.parseUnsafe(written)
    assert.deepStrictEqual(again.toJSON(), doc.toJSON())
  })
})
