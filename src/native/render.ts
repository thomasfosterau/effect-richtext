import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type * as Schema from "effect/Schema"
import {
  type DocumentUrlPolicy,
  isUrlAllowed,
  type Mark,
  type MarkJSON,
  type Node,
  type NodeJSON,
  safeUrlPolicy
} from "../Model.ts"
import { viewJSON } from "./view.ts"

/**
 * The role views of a node or mark in render JSON, by role id: every
 * role its type plays, directly or through a role extending it.
 *
 * @since 0.6.0
 * @category models
 */
export type RoleViewsJSON = Readonly<Record<string, Schema.Json>>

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

/**
 * Options for `renderJSON`.
 *
 * @since 0.9.0
 * @category models
 */
export interface RenderOptions {
  /** The `href`s a `link` view and the `src`s an `image` view keep. Defaults to `UrlPolicy.safe`. */
  readonly urlPolicy?: DocumentUrlPolicy
}

// The view's URL field, set to null when the policy rejects it.
const isJsonObject = (json: Schema.Json): json is Record.ReadonlyRecord<string, Schema.Json> =>
  Predicate.isObject(json) && !Array.isArray(json)

const withUrl = (view: Schema.Json, field: string, policy: DocumentUrlPolicy, kind: "link" | "image"): Schema.Json => {
  if (!isJsonObject(view)) return view
  const url = view[field]
  return Predicate.isString(url) && !isUrlAllowed(policy, url, kind)
    ? Record.map(view, (value: Schema.Json, key) => (key === field ? null : value))
    : view
}

const rolesOf = (carrier: Node | Mark, policy: DocumentUrlPolicy): Option.Option<RoleViewsJSON> =>
  Record.isEmptyRecord(carrier.type.roles)
    ? Option.none()
    : Option.some(
        Record.map(carrier.type.roles, (played, id) => {
          const view = viewJSON(played.get(carrier.attrs))
          return id === "link"
            ? withUrl(view, "href", policy, "link")
            : id === "image"
              ? withUrl(view, "src", policy, "image")
              : view
        })
      )

const withRoles = <J extends object>(
  json: J,
  carrier: Node | Mark,
  policy: DocumentUrlPolicy
): J & { readonly roles?: RoleViewsJSON } =>
  Option.match(rolesOf(carrier, policy), { onNone: () => json, onSome: (roles) => ({ ...json, roles }) })

/**
 * A document's JSON for rendering outside TypeScript: `toJSON` plus,
 * on each node and mark whose type plays roles, `roles`, mapping each
 * role id to its view as JSON (`Option` fields as their value or
 * null). Native code can then render a type it doesn't know by name
 * through a role it does, without running the binding's projection.
 * A derived copy: drop every `roles` key to get the stored JSON back,
 * and never store it.
 *
 * A `link` view's `href` and an `image` view's `src` that the URL policy
 * rejects are `null` in the copy, so a renderer that reads roles never
 * opens or loads them. Native renderers check stored JSON themselves.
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
export const renderJSON = (node: Node, options: RenderOptions = {}): RenderNodeJSON =>
  render(node, options.urlPolicy ?? safeUrlPolicy)

const render = (node: Node, policy: DocumentUrlPolicy): RenderNodeJSON => {
  const { content: _content, marks: _marks, ...head } = node.toJSON()
  const out: { -readonly [K in keyof RenderNodeJSON]: RenderNodeJSON[K] } = withRoles(head, node, policy)
  if (node.childCount) {
    const content: Array<RenderNodeJSON> = []
    node.forEach((child) => content.push(render(child, policy)))
    out.content = content
  }
  if (node.marks.length) out.marks = node.marks.map((mark) => withRoles(mark.toJSON(), mark, policy))
  return out
}
