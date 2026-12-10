import * as Option from "effect/Option"
import * as Rec from "effect/Record"
import type * as S from "effect/Schema"
import type { Mark, MarkJSON, Node, NodeJSON } from "../Model.ts"
import { viewJSON } from "./view.ts"

/**
 * The role views of a node or mark in render JSON, by role id: every
 * role its type plays, directly or through a role extending it.
 *
 * @since 0.6.0
 * @category models
 */
export type RoleViewsJSON = Readonly<Record<string, S.Json>>

/**
 * A mark in render JSON: its stored JSON plus `roles`, when its type
 * plays any.
 *
 * @since 0.6.0
 * @category models
 */
export interface RenderMarkJSON extends MarkJSON {
  readonly roles?: RoleViewsJSON
}

/**
 * A node in render JSON: its stored JSON plus `roles`, when its type
 * plays any, with its content and marks in render JSON too.
 *
 * @since 0.6.0
 * @category models
 */
export interface RenderNodeJSON extends Omit<NodeJSON, "content" | "marks"> {
  readonly roles?: RoleViewsJSON
  readonly content?: ReadonlyArray<RenderNodeJSON>
  readonly marks?: ReadonlyArray<RenderMarkJSON>
}

const rolesOf = (carrier: Node | Mark): Option.Option<RoleViewsJSON> =>
  Rec.isEmptyRecord(carrier.type.roles)
    ? Option.none()
    : Option.some(Rec.map(carrier.type.roles, (played) => viewJSON(played.get(carrier.attrs))))

const withRoles = <J extends object>(json: J, carrier: Node | Mark): J & { readonly roles?: RoleViewsJSON } =>
  Option.match(rolesOf(carrier), { onNone: () => json, onSome: (roles) => ({ ...json, roles }) })

/**
 * A document's JSON for rendering outside TypeScript: `toJSON` plus,
 * on each node and mark whose type plays roles, `roles`, mapping each
 * role id to its view as JSON (`Option` fields as their value or
 * null). Native code can then render a type it doesn't know by name
 * through a role it does, without running the binding's projection.
 * A derived copy: drop every `roles` key to get the stored JSON back,
 * and never store it.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { renderJSON } from "@thomasfosterau/effect-richtext/Native"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const doc = schema.nodeFromJSONUnsafe({
 *   type: "doc",
 *   content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Hi" }] }]
 * })
 * assert.deepStrictEqual(renderJSON(doc).content?.[0]?.roles, { heading: { level: 2 } })
 * ```
 *
 * @since 0.6.0
 * @category conversions
 */
export const renderJSON = (node: Node): RenderNodeJSON => {
  const { content: _content, marks: _marks, ...head } = node.toJSON()
  const out: { -readonly [K in keyof RenderNodeJSON]: RenderNodeJSON[K] } = withRoles(head, node)
  if (node.childCount) {
    const content: Array<RenderNodeJSON> = []
    node.forEach((child) => content.push(renderJSON(child)))
    out.content = content
  }
  if (node.marks.length) out.marks = node.marks.map((mark) => withRoles(mark.toJSON(), mark))
  return out
}
