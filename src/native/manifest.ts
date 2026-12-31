import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import { identity } from "effect/Function"
import { type AnySchema, Content, type ContentMatch, type MarkType, type NodeType, type Role } from "../Model.ts"
import { nullableView } from "./view.ts"

/**
 * An attribute of a node or mark type: its default, when it has one,
 * and the JSON Schema of its stored JSON.
 *
 * @since 0.6.0
 * @category schemas
 */
export const AttrManifest = Schema.Struct({
  default: Schema.optionalKey(Schema.Json),
  required: Schema.Boolean,
  jsonSchema: Schema.Json
})

/**
 * An attribute, as `AttrManifest` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type AttrManifest = typeof AttrManifest.Type

/**
 * How a type plays a role. `direct`: the spec names the role, rather
 * than a role extending it. `projection`: `identity` when the
 * attributes are the view, so native code can read them as is;
 * `custom` when only the TypeScript binding knows the projection (read
 * the view from render JSON). `settable`: the binding can write a view
 * back as attributes.
 *
 * @since 0.6.0
 * @category schemas
 */
export const RoleBindingManifest = Schema.Struct({
  id: Schema.String,
  direct: Schema.Boolean,
  projection: Schema.Literals(["identity", "custom"]),
  settable: Schema.Boolean
})

/**
 * A role's binding, as `RoleBindingManifest` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type RoleBindingManifest = typeof RoleBindingManifest.Type

/**
 * A node type. `content` indexes the manifest's `contentMachines`;
 * `contentExpression` is the source expression, for reading. `marks`
 * lists the marks allowed in its content, or is null when all are.
 *
 * @since 0.6.0
 * @category schemas
 */
export const NodeManifest = Schema.Struct({
  name: Schema.String,
  kind: Schema.Literals(["text", "inline", "textblock", "block"]),
  inline: Schema.Boolean,
  groups: Schema.Array(Schema.String),
  atom: Schema.Boolean,
  leaf: Schema.Boolean,
  code: Schema.Boolean,
  whitespace: Schema.Literals(["pre", "normal"]),
  isolating: Schema.Boolean,
  defining: Schema.Boolean,
  linebreakReplacement: Schema.Boolean,
  content: Schema.Int,
  contentExpression: Schema.String,
  marks: Schema.NullOr(Schema.Array(Schema.String)),
  attrs: Schema.Record(Schema.String, AttrManifest),
  roles: Schema.Array(RoleBindingManifest)
})

/**
 * A node type, as `NodeManifest` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type NodeManifest = typeof NodeManifest.Type

/**
 * A mark type. `rank` orders marks in a mark set; `excludes` names the
 * marks it can't coexist with (itself included, unless it allows
 * several of its own).
 *
 * @since 0.6.0
 * @category schemas
 */
export const MarkManifest = Schema.Struct({
  name: Schema.String,
  rank: Schema.Int,
  groups: Schema.Array(Schema.String),
  inclusive: Schema.Boolean,
  spanning: Schema.Boolean,
  code: Schema.Boolean,
  excludes: Schema.Array(Schema.String),
  attrs: Schema.Record(Schema.String, AttrManifest),
  roles: Schema.Array(RoleBindingManifest)
})

/**
 * A mark type, as `MarkManifest` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type MarkManifest = typeof MarkManifest.Type

/**
 * A content expression compiled to a deterministic automaton. State 0
 * is the start; `next` lists, in order, the node type each edge
 * accepts and the state it leads to; content is valid when it ends in
 * a state with `validEnd`. The order of `next` is the order in which
 * ProseMirror fills required content.
 *
 * @since 0.6.0
 * @category schemas
 */
export const ContentMachine = Schema.Struct({
  states: Schema.Array(
    Schema.Struct({
      validEnd: Schema.Boolean,
      next: Schema.Array(Schema.Tuple([Schema.String, Schema.Int]))
    })
  )
})

/**
 * A content machine, as `ContentMachine` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type ContentMachine = typeof ContentMachine.Type

/**
 * A role used by the schema: its kind, the roles it extends, and the
 * JSON Schema of its view as render JSON carries it (`Option` fields as
 * their value or null).
 *
 * @since 0.6.0
 * @category schemas
 */
export const RoleManifest = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  extends: Schema.Array(Schema.String),
  view: Schema.Json
})

/**
 * A role, as `RoleManifest` decodes it.
 *
 * @since 0.6.0
 * @category models
 */
export type RoleManifest = typeof RoleManifest.Type

/**
 * A document schema described as JSON, for code that can't run the
 * TypeScript schema: native renderers and editors in Swift, Kotlin or
 * C#. It says what JSON Schema can't: content expressions, mark rules,
 * node flags and roles. Nodes and marks are in schema order.
 *
 * @since 0.6.0
 * @category schemas
 */
export const SchemaManifest = Schema.Struct({
  format: Schema.Literal("effect-richtext/schema-manifest"),
  version: Schema.Literal(1),
  topNode: Schema.String,
  nodes: Schema.Array(NodeManifest),
  marks: Schema.Array(MarkManifest),
  contentMachines: Schema.Array(ContentMachine),
  roles: Schema.Array(RoleManifest)
})

/**
 * A schema manifest.
 *
 * @since 0.6.0
 * @category models
 */
export type SchemaManifest = typeof SchemaManifest.Type

type Json = Schema.Json
type Attribute = NodeType["attrs"][string]

// A JSON Schema document, with its definitions under `$defs`.
const jsonSchemaOf = (schema: Schema.Constraint): Json => {
  const { definitions, schema: root } = Schema.toJsonSchemaDocument(schema)
  const out = Record.isEmptyRecord(definitions) ? root : { ...root, $defs: definitions }
  // SAFETY: a JSON Schema document is JSON.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return out as Json
}

// The attribute's default as stored JSON, encoded as `toJSON` encodes it.
const encodedDefault = (attr: Attribute): Json =>
  Option.match(attr.schema, {
    onNone: () => attr.default,
    onSome: (schema) => Schema.encodeUnknownSync(schema)(attr.default)
  })

const attrManifest = (attr: Attribute): AttrManifest => {
  const jsonSchema = Option.match(attr.schema, { onNone: () => ({}), onSome: jsonSchemaOf })
  return attr.hasDefault
    ? { default: encodedDefault(attr), required: false, jsonSchema }
    : { required: true, jsonSchema }
}

const rolesOf = (type: NodeType | MarkType): Array<RoleBindingManifest> =>
  Record.toEntries(type.roles).map(([id, played]) => ({
    id,
    direct: played.direct,
    projection: played.get === identity ? "identity" : "custom",
    settable: Option.isSome(played.set)
  }))

// A content automaton as a table of states, numbered in depth-first order
// from the start state.
const machineOf = (start: ContentMatch): ContentMachine => {
  const states: Array<ContentMatch> = []
  const visit = (match: ContentMatch): void => {
    if (states.includes(match)) return
    states.push(match)
    match.next.forEach(({ next }) => visit(next))
  }
  visit(start)
  return {
    states: states.map((match) => ({
      validEnd: match.validEnd,
      next: match.next.map(({ type, next }) => [type.name, states.indexOf(next)] as const)
    }))
  }
}

const contentExpression = (type: NodeType): string =>
  type.spec.content === undefined ? "" : Content.format(type.spec.content)

const nodeKind = (type: NodeType): NodeManifest["kind"] =>
  type.isText ? "text" : type.isInline ? "inline" : type.isTextblock ? "textblock" : "block"

const nodeManifest = (type: NodeType, content: number): NodeManifest => ({
  name: type.name,
  kind: nodeKind(type),
  inline: type.isInline,
  groups: type.groups,
  atom: type.isAtom,
  leaf: type.isLeaf,
  code: !!type.spec.code,
  whitespace: type.whitespace,
  isolating: !!type.spec.isolating,
  defining: !!(type.spec.defining ?? type.spec.definingForContent),
  linebreakReplacement: !!type.spec.linebreakReplacement,
  content,
  contentExpression: contentExpression(type),
  marks: Option.match(type.markSet, { onNone: () => null, onSome: (set) => set.map((markType) => markType.name) }),
  attrs: Record.map(type.attrs, attrManifest),
  roles: rolesOf(type)
})

const markManifest = (type: MarkType): MarkManifest => ({
  name: type.name,
  rank: type.rank,
  groups: type.groups,
  inclusive: type.spec.inclusive ?? true,
  spanning: type.spec.spanning ?? true,
  code: !!type.spec.code,
  excludes: type.excluded.map((markType) => markType.name),
  attrs: Record.map(type.attrs, attrManifest),
  roles: rolesOf(type)
})

/**
 * Describe a document schema as a `SchemaManifest`, with the roles its
 * types play. Node types with the same content expression share one
 * content machine.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { manifest } from "@thomasfosterau/effect-richtext/Native"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const described = manifest(schema)
 * const paragraph = described.nodes.find((node) => node.name === "paragraph")
 * assert.strictEqual(paragraph?.contentExpression, "inline*")
 * assert.ok(described.roles.some((role) => role.id === "heading"))
 * ```
 *
 * @since 0.6.0
 * @category constructors
 */
export const manifest = (schema: AnySchema): SchemaManifest => {
  const nodeTypes = Record.values(schema.nodes).filter(Predicate.isNotUndefined)
  const markTypes = Record.values(schema.marks).filter(Predicate.isNotUndefined)
  // One machine per distinct expression, compiled from its first node type.
  const firsts = Array.dedupeWith(nodeTypes, (left, right) => contentExpression(left) === contentExpression(right))
  const expressions = firsts.map(contentExpression)
  const roles = Array.dedupeWith(
    [...nodeTypes, ...markTypes].flatMap((type) => Record.values(type.roles).map(({ role }) => role)),
    (left, right) => left.id === right.id
  )
  return {
    format: "effect-richtext/schema-manifest",
    version: 1,
    topNode: schema.topNodeType.name,
    nodes: nodeTypes.map((type) => nodeManifest(type, expressions.indexOf(contentExpression(type)))),
    marks: markTypes.map(markManifest),
    contentMachines: firsts.map((type) => machineOf(type.contentMatch)),
    roles: roles.map((role: Role.Any) => ({
      id: role.id,
      kind: role.kind,
      extends: role.parents.map((parent) => parent.role.id),
      view: jsonSchemaOf(nullableView(role.view))
    }))
  }
}
