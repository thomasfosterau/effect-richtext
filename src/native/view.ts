import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import type { Role } from "../Model.ts"

const views = new WeakMap<S.Constraint, S.Constraint>()

// The value schema of `S.Option(value)`: a declaration whose representation
// is effect's Option.
const optionValue = (schema: S.Constraint): Option.Option<S.Constraint> =>
  schema.ast._tag === "Declaration" &&
  isOptionRepresentation(schema.ast.annotations?.["representation"]) &&
  "value" in schema &&
  S.isSchema(schema.value)
    ? Option.some(schema.value)
    : Option.none()

const isOptionRepresentation = S.is(S.Struct({ id: S.Literal("effect/schema/Option") }))

const isStruct = (schema: S.Constraint): schema is S.Struct<S.Struct.Fields> =>
  schema.ast._tag === "Objects" && "fields" in schema

/**
 * A role view's Schema with each `Option` field, in it and its nested
 * structs, read from JSON as the value or null rather than as a tagged
 * object: the shape render JSON uses.
 *
 * @internal
 */
export const nullableView = (schema: S.Constraint): S.Constraint => {
  const known = views.get(schema)
  if (known) return known
  const out = Option.match(optionValue(schema), {
    onSome: (value): S.Constraint => S.OptionFromNullOr(nullableView(value)),
    onNone: () => (isStruct(schema) ? S.Struct(Rec.map(schema.fields, nullableView)) : schema)
  })
  views.set(schema, out)
  return out
}

// A view value as render JSON: options as their value or null, recursively.
// Options nested in arrays and structs are typed as JSON but caught at runtime.
const plain = (value: S.Json | Option.Option<S.Json>): S.Json => {
  if (Option.isOption(value)) return Option.match(value, { onNone: () => null, onSome: plain })
  if (isJsonArray(value)) return value.map(plain)
  return isJsonObject(value) ? Rec.map(value, plain) : value
}

const isJsonArray = (value: S.Json): value is S.JsonArray => Arr.isArray(value)
const isJsonObject = (value: S.Json): value is S.JsonObject => Predicate.isReadonlyObject(value) && !Arr.isArray(value)

/**
 * A role view as render JSON: the shape `nullableView` describes.
 *
 * @internal
 */
export const viewJSON = (view: Role.AnyView): S.Json =>
  // SAFETY: views are read from attributes, which hold JSON values and options of them.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Rec.map(view, (value) => plain(value as S.Json | Option.Option<S.Json>))
