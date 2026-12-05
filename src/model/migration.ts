/**
 * Versioned document JSON and the steps that migrate it, built on
 * Effect Schema.
 *
 * A consumer owns its document version: an integer it bumps whenever
 * the stored shape of its composed schema changes. Each bump comes with
 * a `Step`, an Effect Schema transformation from the previous version's
 * JSON to the new one's. `versioned` chains the steps in front of the
 * current document codec, so a document stored at any version still in
 * the chain decodes to the current shape. Steps are plain values: an
 * extension (or this library, for its generic nodes) exports the
 * `Rewrite`s for its own nodes, and the consumer folds them into the
 * step for its next version.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Schema from "effect/Schema"
 * import { DocFromJSON, Migration } from "@thomasfosterau/effect-richtext/Model"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * // Version 2 renamed the `para` node to `paragraph`.
 * const documents = Migration.versioned({
 *   version: 2,
 *   steps: [Migration.step(2, Migration.renameNode("para", "paragraph"))],
 *   document: DocFromJSON(schema)
 * })
 *
 * const old = { version: 1, doc: { type: "doc", content: [{ type: "para", content: [{ type: "text", text: "Hi" }] }] } }
 * const doc = Schema.decodeUnknownSync(documents.codec)(old)
 * assert.strictEqual(doc.textContent, "Hi")
 * assert.deepStrictEqual(Schema.encodeSync(documents.codec)(doc), {
 *   version: 2,
 *   doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] }
 * })
 * ```
 *
 * @since 0.5.0
 */
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import { SchemaDefinitionError } from "./errors.ts"
import { NodeJSONSchema } from "./json.ts"
import type { MarkJSON } from "./mark.ts"
import type { NodeJSON } from "./node.ts"

/**
 * A rewrite of one node's JSON, applied to every node of a document
 * (children first). Return the node unchanged when the rewrite does
 * not apply to it.
 *
 * @since 0.5.0
 * @category models
 */
export type Rewrite = (node: NodeJSON) => NodeJSON

/**
 * The step from version `version - 1` to `version`: an Effect Schema
 * that decodes a document's JSON at the previous version to its JSON
 * at `version`. Steps only decode; documents are always written at the
 * current version.
 *
 * @since 0.5.0
 * @category models
 */
export interface Step {
  /** The version this step migrates to. */
  readonly version: number
  readonly schema: S.Codec<NodeJSON, NodeJSON>
}

const isRewrite = (value: Rewrite | S.Codec<NodeJSON, NodeJSON>): value is Rewrite => !S.isSchema(value)

/**
 * The step to `version`, from an Effect Schema transformation of the
 * previous version's document JSON, or from rewrites applied to every
 * node in turn (children first). Rewrites from several extensions can
 * be combined into one step.
 *
 * @since 0.5.0
 * @category constructors
 */
export const step = (version: number, ...parts: ReadonlyArray<Rewrite | S.Codec<NodeJSON, NodeJSON>>): Step => {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new SchemaDefinitionError({
      message: `A migration step's version must be a positive integer, got ${version}`
    })
  }
  const schemas = parts.map((part) => (isRewrite(part) ? rewriteSchema(part) : part))
  const schema = Arr.reduce(schemas, NodeJSONSchema, (acc, next) => acc.pipe(S.decodeTo(next)))
  return { version, schema }
}

const forbidden = SchemaGetter.forbidden<NodeJSON, NodeJSON>(() => "Documents are encoded at the current version only")

function rewriteSchema(rewrite: Rewrite): S.Codec<NodeJSON, NodeJSON> {
  return NodeJSONSchema.pipe(
    S.decodeTo(NodeJSONSchema, {
      decode: SchemaGetter.transform((json: NodeJSON) => rewriteTree(json, rewrite)),
      encode: forbidden
    })
  )
}

/**
 * Apply `rewrite` to every node of `json`, children first.
 *
 * @since 0.5.0
 * @category combinators
 */
export const rewriteTree = (json: NodeJSON, rewrite: Rewrite): NodeJSON =>
  rewrite(json.content ? { ...json, content: json.content.map((child) => rewriteTree(child, rewrite)) } : json)

/**
 * A rewrite that renames node type `from` to `to`.
 *
 * @since 0.5.0
 * @category rewrites
 */
export const renameNode =
  (from: string, to: string): Rewrite =>
  (node) =>
    node.type === from ? { ...node, type: to } : node

/**
 * A rewrite that renames mark type `from` to `to` wherever it occurs.
 *
 * @since 0.5.0
 * @category rewrites
 */
export const renameMark = (from: string, to: string): Rewrite =>
  mapMarks((mark) => (mark.type === from ? { ...mark, type: to } : mark))

/**
 * A rewrite that maps the marks of every node.
 *
 * @since 0.5.0
 * @category rewrites
 */
export const mapMarks =
  (f: (mark: MarkJSON) => MarkJSON): Rewrite =>
  (node) =>
    node.marks ? { ...node, marks: node.marks.map(f) } : node

/**
 * A rewrite that maps the attributes of nodes of type `type`. `f`
 * gets the stored attributes (an empty object when there are none) and
 * returns the new ones; an empty result drops the `attrs` key.
 *
 * @since 0.5.0
 * @category rewrites
 */
export const mapAttrs =
  (type: string, f: (attrs: AttrsJSON) => AttrsJSON): Rewrite =>
  (node) => {
    if (node.type !== type) return node
    const { attrs: _old, ...rest } = node
    const attrs = f(node.attrs ?? {})
    return Rec.isEmptyRecord(attrs) ? rest : { ...rest, attrs }
  }

/**
 * A node's stored attributes.
 *
 * @since 0.5.0
 * @category models
 */
export type AttrsJSON = NonNullable<NodeJSON["attrs"]>

/**
 * The document JSON as stored with its version.
 *
 * @since 0.5.0
 * @category models
 */
export interface VersionedJSON {
  readonly version: number
  readonly doc: NodeJSON
}

/**
 * A versioned document codec: see `versioned`.
 *
 * @since 0.5.0
 * @category models
 */
export interface Versioned<A> {
  /** The current version. */
  readonly version: number
  /** The oldest version the steps still read. */
  readonly oldest: number
  /**
   * Decodes `{ version, doc }` at any version from `oldest` to
   * `version`, and encodes at the current version.
   */
  readonly codec: S.Codec<A, VersionedJSON>
  /**
   * The codec for documents stored at `version`, for stores that keep
   * the version beside the document. Only the current version's codec
   * encodes.
   */
  readonly at: (version: number) => Option.Option<S.Codec<A, NodeJSON>>
}

/**
 * Pair a document codec (such as `DocFromJSON(schema)` or
 * `DocJSONSchema(schema)`) with its version and the steps that migrate
 * older documents to it.
 *
 * `steps` must be consecutive and end at `version`: the last one
 * migrates to `version`, the one before to `version - 1`, and so on.
 * The oldest readable version is the one before the first step. To stop
 * reading the oldest version (expand, then contract), drop the first
 * step.
 *
 * Throws a `SchemaDefinitionError` when the steps don't line up.
 *
 * @since 0.5.0
 * @category constructors
 */
export const versioned = <A>(options: {
  readonly version: number
  readonly steps: ReadonlyArray<Step>
  readonly document: S.Codec<A, NodeJSON>
}): Versioned<A> => {
  const { document, steps, version } = options
  const oldest = version - steps.length
  steps.forEach((s, i) => {
    if (s.version !== oldest + i + 1) {
      throw new SchemaDefinitionError({
        message: `Migration steps must be consecutive and end at version ${version}: expected a step to ${oldest + i + 1}, got one to ${s.version}`
      })
    }
  })
  if (oldest < 0) throw new SchemaDefinitionError({ message: `More migration steps than versions up to ${version}` })
  // The codec for each readable version, oldest first.
  const codecs = Arr.makeBy(steps.length + 1, (i) =>
    Arr.reduceRight(steps.slice(i), document, (acc: S.Codec<A, NodeJSON>, s) => s.schema.pipe(S.decodeTo(acc)))
  )
  const at = (v: number): Option.Option<S.Codec<A, NodeJSON>> =>
    Predicate.isNumber(v) && Number.isInteger(v) ? Arr.get(codecs, v - oldest) : Option.none()
  const members = codecs.map((codec, i) => S.Struct({ version: S.Literal(oldest + i), doc: codec }))
  const envelope = members.length > 1 ? S.Union(members) : members[0]
  const codec = envelope.pipe(
    S.decodeTo(S.toType(document), {
      decode: SchemaGetter.transform((stored: { readonly doc: A }) => stored.doc),
      encode: SchemaGetter.transform((doc: A) => ({ version, doc }))
    })
  )
  return { version, oldest, codec, at }
}
