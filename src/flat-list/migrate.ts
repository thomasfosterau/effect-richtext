// Ported from prosemirror-flat-list (MIT, ocavue).
import * as Option from "effect/Option"
import type { NodeJSON } from "../Model.ts"
import type { ListKind } from "./schema.ts"

const listKinds = new Map<string, ListKind>([
  ["bullet_list", "bullet"],
  ["bulletList", "bullet"],
  ["ordered_list", "ordered"],
  ["orderedList", "ordered"],
  ["task_list", "task"],
  ["taskList", "task"]
])

const itemTypes = new Set(["list_item", "listItem", "taskListItem"])

function migrateNodes(nodes: ReadonlyArray<NodeJSON>): [Array<NodeJSON>, boolean] {
  const content: Array<NodeJSON> = []
  let updated = false
  for (const node of nodes) {
    const kind = listKinds.get(node.type)
    if (kind) {
      updated = true
      for (const child of node.content ?? []) content.push(migrateNode(child, kind)[0])
    } else {
      content.push(node)
    }
  }
  return [content, updated]
}

function migrateNode(node: NodeJSON, kind?: ListKind): [NodeJSON, boolean] {
  if (itemTypes.has(node.type)) {
    const { content, ...rest } = node
    return [
      {
        ...rest,
        type: "list",
        attrs: { collapsed: Boolean(node.attrs?.closed), ...node.attrs, kind: kind ?? "bullet" },
        ...(content && { content: migrateNodes(content)[0] })
      },
      true
    ]
  }
  if (node.content) {
    const [content, updated] = migrateNodes(node.content)
    return [{ ...node, content }, updated]
  }
  return [node, false]
}

/**
 * Migrate a document's JSON from nested lists (`bullet_list`,
 * `ordered_list` and `task_list` around `list_item`s, in snake or camel
 * case) to flat `list` nodes. `None` when the document has no such
 * lists.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { migrateDocJSON } from "@thomasfosterau/effect-richtext/FlatList"
 *
 * const migrated = migrateDocJSON({
 *   type: "doc",
 *   content: [{ type: "bullet_list", content: [{ type: "list_item", content: [{ type: "paragraph" }] }] }]
 * })
 * assert.deepStrictEqual(Option.getOrThrow(migrated).content?.[0], {
 *   type: "list",
 *   attrs: { collapsed: false, kind: "bullet" },
 *   content: [{ type: "paragraph" }]
 * })
 * ```
 *
 * @since 0.7.0
 * @category migrations
 */
export const migrateDocJSON = (docJSON: NodeJSON): Option.Option<NodeJSON> => {
  const [migrated, updated] = migrateNode(docJSON)
  return updated ? Option.some(migrated) : Option.none()
}
