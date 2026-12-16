// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import * as Option from "effect/Option"
import { migrateDocJSON } from "@thomasfosterau/effect-richtext/FlatList"
import type { NodeJSON } from "@thomasfosterau/effect-richtext/Model"
import { getSome } from "../utils/option.ts"
import { setupTestingEditor } from "./setup.ts"

describe("migrateDocJSON", () => {
  const schema = setupTestingEditor().schema

  const checkJSON = (json: NodeJSON) => {
    const node = schema.nodeFromJSONUnsafe(json)
    node.checkUnsafe()
  }

  it("can migrate document JSON", () => {
    const input = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: {
            level: 1
          },
          content: [
            {
              type: "text",
              text: "Hello world"
            }
          ]
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              attrs: {
                closed: false,
                nested: false
              },
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "text",
                      text: "Hello"
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          type: "paragraph"
        }
      ]
    }

    const output = getSome(migrateDocJSON(input))
    checkJSON(output)
    expect(output).toMatchInlineSnapshot(`
      {
        "content": [
          {
            "attrs": {
              "level": 1,
            },
            "content": [
              {
                "text": "Hello world",
                "type": "text",
              },
            ],
            "type": "heading",
          },
          {
            "attrs": {
              "closed": false,
              "collapsed": false,
              "kind": "bullet",
              "nested": false,
            },
            "content": [
              {
                "content": [
                  {
                    "text": "Hello",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "list",
          },
          {
            "type": "paragraph",
          },
        ],
        "type": "doc",
      }
    `)

    const output2 = migrateDocJSON(output)
    expect(Option.isNone(output2)).toBe(true)
  })
})
