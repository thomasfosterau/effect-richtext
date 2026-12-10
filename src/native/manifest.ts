import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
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
export const AttrManifest = S.Struct({
  default: S.optionalKey(S.Json),
  required: S.Boolean,
  jsonSchema: S.Json
})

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
export const RoleBindingManifest = S.Struct({
  id: S.String,
  direct: S.Boolean,
  projection: S.Literals(["identity", "custom"]),
  settable: S.Boolean
})

/**
 * A node type. `content` indexes the manifest's `contentMachines`;
 * `contentExpression` is the source expression, for reading. `marks`
 * lists the marks allowed in its content, or is null when all are.
 *
 * @since 0.6.0
 * @category schemas
 */
export const NodeManifest = S.Struct({
  name: S.String,
  kind: S.Literals(["text", "inline", "textblock", "block"]),
  inline: S.Boolean,
  groups: S.Array(S.String),
  atom: S.Boolean,
  leaf: S.Boolean,
  code: S.Boolean,
  whitespace: S.Literals(["pre", "normal"]),
  isolating: S.Boolean,
  defining: S.Boolean,
  linebreakReplacement: S.Boolean,
  content: S.Int,
  contentExpression: S.String,
  marks: S.NullOr(S.Array(S.String)),
  attrs: S.Record(S.String, AttrManifest),
  roles: S.Array(RoleBindingManifest)
})

/**
 * A mark type. `rank` orders marks in a mark set; `excludes` names the
 * marks it can't coexist with (itself included, unless it allows
 * several of its own).
 *
 * @since 0.6.0
 * @category schemas
 */
export const MarkManifest = S.Struct({
  name: S.String,
  rank: S.Int,
  groups: S.Array(S.String),
  inclusive: S.Boolean,
  spanning: S.Boolean,
  code: S.Boolean,
  excludes: S.Array(S.String),
  attrs: S.Record(S.String, AttrManifest),
  roles: S.Array(RoleBindingManifest)
})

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
export const ContentMachine = S.Struct({
  states: S.Array(
    S.Struct({
      validEnd: S.Boolean,
      next: S.Array(S.Tuple([S.String, S.Int]))
    })
  )
})

/**
 * A role used by the schema: its kind, the roles it extends, and the
 * JSON Schema of its view as render JSON carries it (`Option` fields as
 * their value or null).
 *
 * @since 0.6.0
 * @category schemas
 */
export const RoleManifest = S.Struct({
  id: S.String,
  kind: S.String,
  extends: S.Array(S.String),
  view: S.Json
})

/**
 * A document schema described as JSON, for code that can't run the
 * TypeScript schema: native renderers and editors in Swift, Kotlin or
 * C#. It says what JSON Schema can't: content expressions, mark rules,
 * node flags and roles. Nodes and marks are in schema order.
 *
 * @since 0.6.0
 * @category schemas
 */
export const SchemaManifest = S.Struct({
  format: S.Literal("effect-richtext/schema-manifest"),
  version: S.Literal(1),
  topNode: S.String,
  nodes: S.Array(NodeManifest),
  marks: S.Array(MarkManifest),
  contentMachines: S.Array(ContentMachine),
  roles: S.Array(RoleManifest)
})

/**
 * A schema manifest.
 *
 * @since 0.6.0
 * @category models
 */
export type SchemaManifest = typeof SchemaManifest.Type

type Json = S.Json
type AttrManifest = typeof AttrManifest.Type
type RoleBindingManifest = typeof RoleBindingManifest.Type
type NodeManifest = typeof NodeManifest.Type
type MarkManifest = typeof MarkManifest.Type
type ContentMachine = typeof ContentMachine.Type
type Attribute = NodeType["attrs"][string]

// A JSON Schema document, with its definitions under `$defs`.
const jsonSchemaOf = (schema: S.Constraint): Json => {
  const { definitions, schema: root } = S.toJsonSchemaDocument(schema)
  const out = Rec.isEmptyRecord(definitions) ? root : { ...root, $defs: definitions }
  // SAFETY: a JSON Schema document is JSON.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return out as Json
}

// The attribute's default as stored JSON, encoded as `toJSON` encodes it.
const encodedDefault = (attr: Attribute): Json =>
  Option.match(attr.schema, {
    onNone: () => attr.default,
    onSome: (schema) => S.encodeUnknownSync(schema)(attr.default)
  })

const attrManifest = (attr: Attribute): AttrManifest => {
  const jsonSchema = Option.match(attr.schema, { onNone: () => ({}), onSome: jsonSchemaOf })
  return attr.hasDefault
    ? { default: encodedDefault(attr), required: false, jsonSchema }
    : { required: true, jsonSchema }
}

const rolesOf = (type: NodeType | MarkType): Array<RoleBindingManifest> =>
  Rec.toEntries(type.roles).map(([id, played]) => ({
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
  marks: Option.match(type.markSet, { onNone: () => null, onSome: (set) => set.map((m) => m.name) }),
  attrs: Rec.map(type.attrs, attrManifest),
  roles: rolesOf(type)
})

const markManifest = (type: MarkType): MarkManifest => ({
  name: type.name,
  rank: type.rank,
  groups: type.groups,
  inclusive: type.spec.inclusive ?? true,
  spanning: type.spec.spanning ?? true,
  code: !!type.spec.code,
  excludes: type.excluded.map((m) => m.name),
  attrs: Rec.map(type.attrs, attrManifest),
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
  const nodeTypes = Rec.values(schema.nodes).filter(Predicate.isNotUndefined)
  const markTypes = Rec.values(schema.marks).filter(Predicate.isNotUndefined)
  // One machine per distinct expression, compiled from its first node type.
  const firsts = Arr.dedupeWith(nodeTypes, (a, b) => contentExpression(a) === contentExpression(b))
  const expressions = firsts.map(contentExpression)
  const roles = Arr.dedupeWith(
    [...nodeTypes, ...markTypes].flatMap((type) => Rec.values(type.roles).map(({ role }) => role)),
    (a, b) => a.id === b.id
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
