import { assert, describe, it } from "@effect/vitest"
import * as Arr from "effect/Array"
import * as R from "effect/Record"
import * as Result from "effect/Result"
import { defaultMarkdownParser, makeSchema, MarkdownParser, schema } from "@thomasfosterau/effect-richtext/Markdown"
import { DOMSerializer, linkUrlSchemes } from "@thomasfosterau/effect-richtext/Model"
import { renderJSON } from "@thomasfosterau/effect-richtext/Native"
import MarkdownIt from "markdown-it"

const rolesOf = (json: ReturnType<typeof renderJSON>): Array<string> => [
  ...R.keys(json.roles ?? {}),
  ...(json.marks ?? []).flatMap((mark) => R.keys(mark.roles ?? {})),
  ...(json.content ?? []).flatMap(rolesOf)
]

// Whether a heading of `level` loads.
const loads = (level: number) =>
  Result.isSuccess(
    Result.try(() => schema.nodeFromJSONUnsafe({ type: "doc", content: [{ type: "heading", attrs: { level } }] }))
  )

describe("Markdown schema", () => {
  it("plays the shared roles", () => {
    const doc = defaultMarkdownParser.parseUnsafe(
      "# T\n\n> q\n\n---\n\n```ts\nx\n```\n\n1. a\n\n* b\n\n[l](https://e.x) *e* **s** `c` ![i](i.png)  \nz"
    )
    const roles = rolesOf(renderJSON(doc))
    const missing = Arr.filter(
      [
        "heading",
        "blockquote",
        "horizontal_rule",
        "code_block",
        "ordered_list",
        "bullet_list",
        "list_item",
        "paragraph",
        "link",
        "emphasis",
        "strong",
        "code",
        "image",
        "hard_break"
      ],
      (role) => !roles.includes(role)
    )
    assert.deepStrictEqual(missing, [])
  })

  it("reads a code block's language from its info string", () => {
    const json = renderJSON(defaultMarkdownParser.parseUnsafe("```ts title=x\na\n```"))
    assert.deepStrictEqual(json.content?.[0]?.roles, { code_block: { language: "ts" } })
  })

  it("rejects heading levels outside 1 to 6", () => {
    assert.deepStrictEqual(Arr.map([1, 6, 0, 7, -2], loads), [true, true, false, false, false])
  })

  it("takes its own URL policies", () => {
    const custom = makeSchema({ link: { allowedSchemes: [...linkUrlSchemes, "tel"] } })
    const parser = new MarkdownParser(
      custom,
      new MarkdownIt("commonmark", { html: false }),
      defaultMarkdownParser.tokens
    )
    const doc = parser.parseUnsafe("[call](tel:123)")
    const html = DOMSerializer.fromSchema(custom).serializeFragment(doc.content, { document })
    const div = document.createElement("div")
    div.appendChild(html)
    assert.include(div.innerHTML, 'href="tel:123"')
    const plain = DOMSerializer.fromSchema(schema).serializeFragment(schema.nodeFromJSONUnsafe(doc.toJSON()).content, {
      document
    })
    div.replaceChildren(plain)
    assert.notInclude(div.innerHTML, "tel:")
  })
})
