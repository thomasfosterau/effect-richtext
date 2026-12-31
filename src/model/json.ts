/**
 * JSON (de)serialization of documents, including Effect `Schema` codecs
 * derived from a document schema.
 *
 * @since 0.1.0
 */
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import * as SchemaIssue from "effect/SchemaIssue"
import { showJson } from "../internal/json.ts"
import { decodeAttrs } from "./attrsCodec.ts"
import { isModelError, JSONError } from "./errors.ts"
import { Fragment } from "./fragment.ts"
import { Mark } from "./mark.ts"
import { Node, type NodeJSON } from "./node.ts"
import { Slice } from "./replace.ts"
import type { AnySchema, Attrs } from "./schema.ts"
import { type DocumentUrlPolicy, findDisallowedUrl, safeUrlPolicy, sanitizeUrls } from "./url_policy.ts"

const fail = (message: string): never => {
  throw new JSONError({ message })
}

// The JSON attributes decoded by their Schemas; none when the JSON has
// no attributes. `kind` and `name` only label error messages, so no label
// string is built per node.
const decodeAttrsOrFail = (
  defs: Parameters<typeof decodeAttrs>[0],
  attrs: unknown,
  kind: string,
  name: string
): Option.Option<Attrs> => {
  if (attrs == null) return Option.none()
  if (!Predicate.isObject(attrs)) return fail(`Invalid attributes for ${kind} ${name}`)
  const decoded = Result.try(() => decodeAttrs(defs, attrs))
  if (Result.isSuccess(decoded)) return Option.some(decoded.success)
  const failure = decoded.failure
  if (isModelError(failure)) throw failure
  return fail(
    `Invalid attributes for ${kind} ${name}: ${Predicate.hasProperty(failure, "message") ? String(failure.message) : String(failure)}`
  )
}

/** @internal */
export function markFromJSON<Sc extends AnySchema>(schema: Sc, json: any): Mark<Sc> {
  if (!Predicate.isObjectOrArray(json)) fail("Invalid input for Mark.fromJSON")
  const type = schema.marks[json.type]
  if (!type) return fail(`There is no mark type ${json.type} in this schema`)
  // Decoded attributes skip the Schema guard (the decode validated them).
  return type.createDecodedUnsafe(decodeAttrsOrFail(type.attrs, json.attrs, "mark", json.type))
}

/** @internal */
export function nodeFromJSON<Sc extends AnySchema>(schema: Sc, json: any): Node<Sc> {
  if (!Predicate.isObjectOrArray(json)) fail("Invalid input for Node.fromJSON")
  if (json.marks && !Array.isArray(json.marks)) fail("Invalid mark data for Node.fromJSON")
  const marks: ReadonlyArray<Mark<Sc>> = json.marks
    ? json.marks.map((mark: unknown) => markFromJSON(schema, mark))
    : Mark.none
  if (json.type === "text") {
    if (!Predicate.isString(json.text)) fail("Invalid text node in JSON")
    if (!json.text) fail("Empty text nodes are not allowed")
    return schema.textUnsafe(json.text, marks)
  }
  const content = fragmentFromJSON(schema, json.content)
  const type = schema.nodes[json.type]
  if (!type) return fail("Unknown node type: " + json.type)
  // `any`, because `type` was looked up in `schema`, so the node belongs to
  // `Sc`; whether an assertion needs a lint directive for that varies with the
  // order the compiler checks files in.
  const node: any = type.createDecodedUnsafe(
    decodeAttrsOrFail(type.attrs, json.attrs, "node", json.type),
    content,
    marks
  )
  return node
}

/** @internal */
export function fragmentFromJSON<Sc extends AnySchema>(schema: Sc, value: any): Fragment<Sc> {
  if (!value) return Fragment.empty
  if (!Array.isArray(value)) fail("Invalid input for Fragment.fromJSON")
  return Fragment.fromArray(value.map((node: unknown) => nodeFromJSON(schema, node)))
}

/** @internal */
export function sliceFromJSON<Sc extends AnySchema>(schema: Sc, value: any): Slice<Sc> {
  return Slice.fromJSONUnsafe(schema, value)
}

/**
 * An Effect `Schema` for the JSON shape of a node, as `Node.toJSON`
 * produces and `Node.fromJSON` reads (ProseMirror's format). It checks
 * the structure only; `NodeFromJSON` / `DocFromJSON` also check the node
 * types, content and attributes against a document schema. Derive a JSON
 * Schema from it for stores and APIs that hold documents.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Schema from "effect/Schema"
 * import { NodeJSONSchema } from "@thomasfosterau/effect-richtext/Model"
 *
 * assert.ok(Schema.is(NodeJSONSchema)({ type: "paragraph", content: [{ type: "text", text: "Hi" }] }))
 * assert.ok(!Schema.is(NodeJSONSchema)({ content: [] }))
 *
 * const document = Schema.toJsonSchemaDocument(NodeJSONSchema)
 * assert.ok("NodeJSON" in document.definitions)
 * ```
 *
 * @since 0.2.2
 * @category schemas
 */
export const NodeJSONSchema: Schema.Codec<NodeJSON> = Schema.suspend(() =>
  Schema.Struct({
    type: Schema.String,
    attrs: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    content: Schema.optionalKey(Schema.Array(NodeJSONSchema)),
    marks: Schema.optionalKey(
      Schema.Array(
        Schema.Struct({
          type: Schema.String,
          attrs: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown))
        })
      )
    ),
    text: Schema.optionalKey(Schema.String)
  }).annotate({ identifier: "NodeJSON" })
)

const wrap = <A>(transform: () => A): Effect.Effect<A, SchemaIssue.Issue> =>
  Effect.try({
    try: transform,
    catch: (entry) =>
      new SchemaIssue.InvalidValue({
        message: Predicate.hasProperty(entry, "message") ? String(entry.message) : String(entry)
      })
  })

/**
 * An Effect `Schema` that decodes the JSON representation of a node
 * into a `Node` of the given document schema (validating structure,
 * content, and attributes), and encodes nodes back to JSON.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import * as Schema from "effect/Schema"
 * import { NodeFromJSON } from "@thomasfosterau/effect-richtext/Model"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const codec = NodeFromJSON(schema)
 * const json = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] }
 *
 * const doc = Schema.decodeUnknownSync(codec)(json)
 * assert.strictEqual(doc.textContent, "Hi")
 * assert.deepStrictEqual(Schema.encodeSync(codec)(doc), json)
 *
 * // Invalid documents fail in the error channel.
 * const result = Effect.runSync(
 *   Effect.result(Schema.decodeUnknownEffect(codec)({ type: "doc", content: [{ type: "nope" }] }))
 * )
 * assert.strictEqual(result._tag, "Failure")
 * ```
 *
 * @since 0.1.0
 * @category schemas
 */
export const NodeFromJSON = <Sc extends AnySchema>(schema: Sc): Schema.Codec<Node<Sc>, NodeJSON> => {
  const target = Schema.declare(
    (input: unknown): input is Node<Sc> => input instanceof Node && input.type.schema === schema,
    {
      title: "Node"
    }
  )
  return NodeJSONSchema.pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transformEffect((json: NodeJSON) =>
        wrap(() => {
          const node = nodeFromJSON(schema, json)
          node.checkUnsafe()
          return node
        })
      ),
      encode: SchemaGetter.transform((node: Node<Sc>) => node.toJSON())
    })
  )
}

/**
 * Options for `DocFromJSON`.
 *
 * @since 0.9.0
 * @category schemas
 */
export interface DocFromJSONOptions {
  /**
   * The URLs a decoded document may hold in its links and images.
   * Defaults to `safeUrlPolicy`; pass `unrestrictedUrlPolicy` to admit
   * every URL.
   */
  readonly urlPolicy?: DocumentUrlPolicy
  /**
   * What to do with a URL the policy refuses: drop the link mark (keeping
   * its text) or the link or image node (`"strip"`, the default), or fail
   * the decode with the URL's path (`"fail"`).
   */
  readonly onDisallowed?: "strip" | "fail"
}

/**
 * Strip the URLs a policy refuses from a decoded node, or throw a
 * `JSONError`, as the options say.
 *
 * @internal
 */
export const applyUrlPolicy = <N extends Node<any, any>>(node: N, options: DocFromJSONOptions): N => {
  const policy = options.urlPolicy ?? safeUrlPolicy
  if (options.onDisallowed !== "fail") return sanitizeUrls(policy, node)
  Option.map(findDisallowedUrl(policy, node), ({ kind, path, url }) =>
    fail(`Disallowed ${kind} URL ${showJson(url)} at ${path.join(".")}`)
  )
  return node
}

/**
 * An Effect `Schema` for the top-level document of a schema: like
 * `NodeFromJSON`, but also requires the decoded node to be of the
 * schema's top node type, and applies a URL policy to the links and
 * images it holds (by default `safeUrlPolicy`, stripping what it refuses;
 * see `DocFromJSONOptions`).
 *
 * @since 0.1.0
 * @category schemas
 */
export const DocFromJSON = <Sc extends AnySchema>(
  schema: Sc,
  options: DocFromJSONOptions = {}
): Schema.Codec<Node<Sc>, NodeJSON> => {
  const target = Schema.declare(
    (input: unknown): input is Node<Sc> => input instanceof Node && input.type === schema.topNodeType,
    {
      title: "Document"
    }
  )
  return NodeJSONSchema.pipe(
    Schema.decodeTo(target, {
      decode: SchemaGetter.transformEffect((json: NodeJSON) =>
        wrap(() => {
          const node = nodeFromJSON(schema, json)
          if (node.type !== schema.topNodeType) {
            fail(`Expected a ${schema.topNodeType.name} node, got ${node.type.name}`)
          }
          const checked = applyUrlPolicy(node, options)
          checked.checkUnsafe()
          return checked
        })
      ),
      encode: SchemaGetter.transform((node: Node<Sc>) => node.toJSON())
    })
  )
}
