/**
 * Structural Effect `Schema`s for a document schema's JSON, typed by
 * node and mark name.
 *
 * @since 0.5.0
 */
import * as Array from "effect/Array"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import type { NoKeys } from "../internal/types.ts"
import type { MarkJSON } from "./mark.ts"
import type { NodeJSON } from "./node.ts"
import type { ContentMatch } from "./content.ts"
import { SchemaDefinitionError } from "./errors.ts"
import type {
  AnySchema,
  AttributeDefinition,
  AttrsInputOfSpec,
  AttrsOptional,
  Attribute,
  ChildNames,
  MarkNames,
  MarkSpecOf,
  MarkType,
  NodeNames,
  NodeSpecOf,
  NodeType
} from "./schema.ts"

type Simplify<A> = { [K in keyof A]: A[K] }

type AttrsField<Spec> = keyof AttrsInputOfSpec<Spec> extends never
  ? NoKeys
  : AttrsOptional<Spec> extends true
    ? { readonly attrs?: AttrsInputOfSpec<Spec> }
    : { readonly attrs: AttrsInputOfSpec<Spec> }

/**
 * The JSON of a mark of type `M` in schema `Sc`, with its attributes
 * typed (as decoded by their Schemas).
 *
 * @since 0.5.0
 * @category type-level
 */
export type TypedMarkJSON<Sc, M extends string = MarkNames<Sc>> =
  string extends MarkNames<Sc>
    ? MarkJSON
    : M extends any
      ? Simplify<{ readonly type: M } & AttrsField<MarkSpecOf<Sc, M>>>
      : never

/**
 * The JSON of a node of type `N` in schema `Sc`, typed by name: its
 * attributes (as decoded by their Schemas), the node types its content
 * expression allows as children, and the schema's marks.
 *
 * @since 0.5.0
 * @category type-level
 */
export type TypedNodeJSON<Sc, N extends string = NodeNames<Sc>> =
  string extends NodeNames<Sc>
    ? NodeJSON
    : N extends "text"
      ? { readonly type: "text"; readonly text: string; readonly marks?: ReadonlyArray<TypedMarkJSON<Sc>> }
      : N extends any
        ? Simplify<
            {
              readonly type: N
              readonly content?: ReadonlyArray<TypedNodeJSON<Sc, ChildNames<Sc, N>>>
              readonly marks?: ReadonlyArray<TypedMarkJSON<Sc>>
            } & AttrsField<NodeSpecOf<Sc, N>>
          >
        : never

/**
 * The name of a schema's top node type, when its specs say statically:
 * `"doc"` when the schema has a `doc` node, else any node name.
 *
 * @since 0.5.0
 * @category type-level
 */
export type TopNodeName<Sc> = "doc" extends NodeNames<Sc> ? "doc" : NodeNames<Sc>

/**
 * The typed JSON of a schema's top node: see `TypedNodeJSON`.
 *
 * @since 0.5.0
 * @category type-level
 */
export type TypedDocJSON<Sc> = TypedNodeJSON<Sc, TopNodeName<Sc>>

// The JSON types `validate` type names stand for.
const validateTypeSchemas: ReadonlyArray<readonly [string, Schema.Top]> = [
  ["string", Schema.String],
  ["number", Schema.Finite],
  ["boolean", Schema.Boolean],
  ["null", Schema.Null],
  ["object", Schema.Union([Schema.Record(Schema.String, Schema.Unknown), Schema.Array(Schema.Unknown)])]
]

function attributeSchema(attr: Attribute, definition: Option.Option<AttributeDefinition>): Schema.Top {
  if (Option.isSome(attr.schema)) return attr.schema.value
  const validate = Option.flatMap(definition, (def) =>
    Schema.isSchema(def) ? Option.none() : Option.liftPredicate(def.validate, Predicate.isString)
  )
  if (Option.isSome(validate)) {
    const names = validate.value.split("|")
    const members = validateTypeSchemas.filter(([type]) => names.includes(type)).map(([, schema]) => schema)
    // A type name outside JSON's (`undefined`, `bigint`, …) leaves the value unchecked here; `Node.check` checks it.
    if (members.length === names.length) return members.length === 1 ? members[0] : Schema.Union(members)
  }
  return Schema.Unknown
}

// The `type` of each node or mark in a list that the struct schemas have
// already decoded, read for the content and mark set checks.
const typeNames = (items: ReadonlyArray<unknown>): ReadonlyArray<string> =>
  items.map((json) => (Predicate.hasProperty(json, "type") && Predicate.isString(json.type) ? json.type : ""))

// The `attrs` field of a node or mark type's JSON schema; none when the
// type has no attributes.
interface AttrsFieldSchema {
  readonly attrs?: Schema.Top
}

function attrsField(type: NodeType | MarkType): AttrsFieldSchema {
  const entries = Record.toEntries(type.attrs)
  if (!entries.length) return {}
  const fields = Record.fromEntries(
    entries.map(([name, attr]) => {
      const schema = attributeSchema(attr, Option.fromUndefinedOr(type.spec.attrs?.[name]))
      return [name, attr.hasDefault ? Schema.optionalKey(schema) : schema]
    })
  )
  const struct = Schema.Struct(fields)
  return { attrs: entries.every(([, attr]) => attr.hasDefault) ? Schema.optionalKey(struct) : struct }
}

class Builder {
  readonly nodeSchemas = MutableHashMap.empty<string, Schema.Top>()
  readonly markSchemas = MutableHashMap.empty<string, Schema.Top>()
  readonly marks: ReadonlyArray<MarkType>

  constructor(readonly schema: AnySchema) {
    this.marks = Record.values(schema.marks).filter(Predicate.isNotUndefined)
  }

  markSchema(type: MarkType): Schema.Top {
    return cachedIn(this.markSchemas, type.name, () =>
      Schema.Struct({ type: Schema.Literal(type.name), ...attrsField(type) }).annotate({
        identifier: `MarkJSON.${type.name}`
      })
    )
  }

  // The `marks` field of a node whose parent allows `allowed`.
  marksField(allowed: ReadonlyArray<MarkType>): Schema.Top {
    const items = allowed.length ? Schema.Union(allowed.map((type) => this.markSchema(type))) : Schema.Never
    return Schema.optionalKey(
      Schema.Array(items).check(
        Schema.makeFilter(
          (marks: ReadonlyArray<unknown>) =>
            this.validMarkSet(typeNames(marks)) ||
            `marks must be known, in schema order and none excluding another; got [${typeNames(marks).join(", ")}]`,
          {
            title: "a mark set",
            description: "marks in schema order, none excluding another"
          }
        )
      )
    )
  }

  validMarkSet(names: ReadonlyArray<string>): boolean {
    const types = names.map((name) => Record.get(this.schema.marks, name))
    return types.every((type, index) => {
      if (Option.isNone(type)) return false
      if (index === 0) return true
      return Option.exists(
        types[index - 1],
        (prev) => prev.rank < type.value.rank && !prev.excludes(type.value) && !type.value.excludes(prev)
      )
    })
  }

  // The identifier of a node type's JSON schema inside a parent that allows
  // `allowed`: the bare name in the usual case (no marks on a block node,
  // every mark on an inline one), else qualified by the marks.
  identifier(type: NodeType, allowed: ReadonlyArray<MarkType>): string {
    const base = `NodeJSON.${type.name}`
    const all = allowed.length === this.marks.length
    if (type.isInline ? all : !allowed.length) return base
    if (!allowed.length) return `${base}.unmarked`
    return all ? `${base}.marked` : `${base}.${allowed.map((mark) => mark.name).join("+")}`
  }

  nodeSchema(type: NodeType, allowed: ReadonlyArray<MarkType>): Schema.Top {
    const id = this.identifier(type, allowed)
    return cachedIn(this.nodeSchemas, id, () =>
      Schema.suspend(() => this.buildNode(type, allowed)).annotate({ identifier: id })
    )
  }

  buildNode(type: NodeType, allowed: ReadonlyArray<MarkType>): Schema.Top {
    const marks = this.marksField(allowed)
    if (type.isText) return Schema.Struct({ type: Schema.Literal("text"), text: Schema.NonEmptyString, marks })
    const childMarks = this.marks.filter((mark) => type.allowsMarkType(mark))
    const members = childTypes(type).map((child) => this.nodeSchema(child, childMarks))
    // A leaf's `content` may only be empty.
    const item = members.length > 1 ? Schema.Union(members) : (members[0] ?? Schema.Never)
    return Schema.Struct({
      type: Schema.Literal(type.name),
      ...attrsField(type),
      content: Schema.optionalKey(Schema.Array(item)),
      marks
    }).check(
      Schema.makeFilter(
        (node: { readonly content?: ReadonlyArray<unknown> }) => this.contentIssue(type, typeNames(node.content ?? [])),
        {
          title: `${type.name} content`,
          description: `content matching ${type.name}'s content expression`
        }
      )
    )
  }

  // `true` when `children` match the type's content expression, else an
  // issue that says where the match failed and what could have come there.
  // A fold, because recursing once per child overflows the stack on a node
  // with thousands of children.
  contentIssue(type: NodeType, children: ReadonlyArray<string>): true | Schema.FilterIssue {
    const start: Result.Result<ContentMatch, Schema.FilterIssue> = Result.succeed(type.contentMatch)
    const matched = Array.reduce(children, start, (state, name, index) =>
      Result.flatMap(state, (match) =>
        Result.fromOption(
          Option.flatMap(Record.get(this.schema.nodes, name), (child) => match.matchType(child)),
          () => ({
            path: ["content", index],
            issue: `${type.name} can't hold ${name || "this node"} here; ${expected(match, true)}`
          })
        )
      )
    )
    return Result.match(matched, {
      onFailure: (issue) => issue,
      onSuccess: (match) =>
        match.validEnd || {
          path: ["content"],
          issue: `${type.name}: content ends too early after ${children.length} children; ${expected(match, false)}`
        }
    })
  }
}

// What a content match could take next: its node types, and the end when
// `end` is set and the match may end there.
const expected = (match: ContentMatch, end: boolean): string => {
  const names = Array.dedupe(match.next.map((edge) => edge.type.name))
  const options = end && match.validEnd ? [...names, "the end"] : names
  return options.length ? `expected ${options.join(" or ")}` : "expected nothing"
}

function cachedIn(
  cache: MutableHashMap.MutableHashMap<string, Schema.Top>,
  key: string,
  make: () => Schema.Top
): Schema.Top {
  return Option.getOrElse(MutableHashMap.get(cache, key), () => {
    const made = make()
    MutableHashMap.set(cache, key, made)
    return made
  })
}

// The node types a node type's content expression can contain, in schema
// order, so that the union's members (and the JSON Schema) are stable.
function childTypes(type: NodeType): ReadonlyArray<NodeType> {
  const seen: Array<ContentMatch> = []
  const found: Array<NodeType> = []
  const visit = (match: ContentMatch): void => {
    if (seen.includes(match)) return
    seen.push(match)
    match.next.forEach(({ next, type: child }) => {
      found.push(child)
      visit(next)
    })
  }
  visit(type.contentMatch)
  return Record.values(type.schema.nodes).filter((node): node is NodeType => node !== undefined && found.includes(node))
}

function builderFor(schema: AnySchema): Builder {
  // Only this function writes `docJSONBuilder`, with a builder for this schema.
  const cached = schema.cached.docJSONBuilder
  if (cached instanceof Builder && cached.schema === schema) return cached
  const builder = new Builder(schema)
  schema.cached.docJSONBuilder = builder
  return builder
}

/**
 * A structural Effect `Schema` for the JSON of a node of type `name`
 * in a document schema, typed by node and mark name (see
 * `DocJSONSchema`).
 *
 * @since 0.5.0
 * @category schemas
 */
export const NodeJSONSchemaOf = <Sc extends AnySchema, const N extends NodeNames<Sc>>(
  schema: Sc,
  name: N
): Schema.Codec<TypedNodeJSON<Sc, N>, NodeJSON> => {
  const type = schema.nodes[name]
  if (!type) throw new SchemaDefinitionError({ message: `Unknown node type: ${name}` })
  const builder = builderFor(schema)
  // SAFETY: the schema built from the node type's spec has the shape `TypedNodeJSON` computes from it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
  return builder.nodeSchema(type, builder.marks) as unknown as Schema.Codec<TypedNodeJSON<Sc, N>, NodeJSON>
}

/**
 * A structural Effect `Schema` for the JSON of a document schema's top
 * node, derived from its specs: each node and mark is typed by name,
 * attribute values are checked (and decoded) by their attribute
 * Schemas, content must match each node's content expression (order,
 * repetition, non-emptiness), and each node's marks must be allowed by
 * its parent and form a valid mark set.
 *
 * It stays JSON: it decodes to the same shape with typed attributes,
 * not to a `Node` (for that, use `DocFromJSON`). Unknown object keys are
 * dropped when decoding, unless the parse options say
 * `onExcessProperty: "error"`. The schema is built lazily on first use
 * and cached per document schema. It can be turned into a JSON Schema
 * with `Schema.toJsonSchemaDocument`, where each node type is a
 * definition (`NodeJSON.paragraph`); the content and mark set checks
 * are not expressible there and are left to the decode.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Schema from "effect/Schema"
 * import { DocJSONSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const DocJSON = DocJSONSchema(schema)
 * const is = Schema.is(DocJSON)
 *
 * assert.ok(is({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] }))
 * // A paragraph can't hold a paragraph, and a doc needs at least one block.
 * assert.ok(!is({ type: "doc", content: [{ type: "paragraph", content: [{ type: "paragraph" }] }] }))
 * assert.ok(!is({ type: "doc", content: [] }))
 *
 * const document = Schema.toJsonSchemaDocument(DocJSON)
 * assert.ok("NodeJSON.paragraph" in document.definitions)
 * ```
 *
 * @since 0.5.0
 * @category schemas
 */
export const DocJSONSchema = <Sc extends AnySchema>(schema: Sc): Schema.Codec<TypedDocJSON<Sc>, NodeJSON> => {
  const builder = builderFor(schema)
  // SAFETY: the schema built from the top node type's spec has the shape `TypedDocJSON` computes from it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
  return builder.nodeSchema(schema.topNodeType, []) as unknown as Schema.Codec<TypedDocJSON<Sc>, NodeJSON>
}
