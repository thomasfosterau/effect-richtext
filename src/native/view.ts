import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type { Role } from "../Model.ts"

const views = new WeakMap<Schema.Constraint, Schema.Constraint>()

// The value schema of `S.Option(value)`: a declaration whose representation
// is effect's Option.
const optionValue = (schema: Schema.Constraint): Option.Option<Schema.Constraint> =>
  schema.ast._tag === "Declaration" &&
  isOptionRepresentation(schema.ast.annotations?.["representation"]) &&
  "value" in schema &&
  Schema.isSchema(schema.value)
    ? Option.some(schema.value)
    : Option.none()

const isOptionRepresentation = Schema.is(Schema.Struct({ id: Schema.Literal("effect/schema/Option") }))

const isStruct = (schema: Schema.Constraint): schema is Schema.Struct<Schema.Struct.Fields> =>
  schema.ast._tag === "Objects" && "fields" in schema

/**
 * A role view's Schema with each `Option` field, in it and its nested
 * structs, read from JSON as the value or null rather than as a tagged
 * object: the shape render JSON uses.
 *
 * @internal
 */
export const nullableView = (schema: Schema.Constraint): Schema.Constraint => {
  const known = views.get(schema)
  if (known) return known
  const out = Option.match(optionValue(schema), {
    onSome: (value): Schema.Constraint => Schema.OptionFromNullOr(nullableView(value)),
    onNone: () => (isStruct(schema) ? Schema.Struct(Record.map(schema.fields, nullableView)) : schema)
  })
  views.set(schema, out)
  return out
}

// A view value as render JSON: options as their value or null, recursively.
// Options nested in arrays and structs are typed as JSON but caught at runtime.
const plain = (value: Schema.Json | Option.Option<Schema.Json>): Schema.Json => {
  if (Option.isOption(value)) return Option.match(value, { onNone: () => null, onSome: plain })
  if (isJsonArray(value)) return value.map(plain)
  return isJsonObject(value) ? Record.map(value, plain) : value
}

const isJsonArray = (value: Schema.Json): value is Schema.JsonArray => Array.isArray(value)
const isJsonObject = (value: Schema.Json): value is Schema.JsonObject =>
  Predicate.isReadonlyObject(value) && !Array.isArray(value)

/**
 * A role view as render JSON: the shape `nullableView` describes.
 *
 * @internal
 */
export const viewJSON = (view: Role.AnyView): Schema.Json =>
  // SAFETY: views are read from attributes, which hold JSON values and options of them.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Record.map(view, (value) => plain(value as Schema.Json | Option.Option<Schema.Json>))
