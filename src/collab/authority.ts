import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as SubscriptionRef from "effect/SubscriptionRef"
import type { AnySchema, Node } from "../Model.ts"
import { StepFromJSON, type StepJSON, Transform } from "../Transform.ts"
import { ClientId } from "./collab.ts"

/**
 * Steps were submitted, or changes asked for, at a version that isn't the
 * authority's. A client that is behind receives the changes it is missing
 * and submits again.
 *
 * @since 0.11.0
 * @category errors
 */
export class VersionConflict extends Schema.TaggedError<VersionConflict, { readonly brand: unique symbol }>()(
  "VersionConflict",
  {
    message: Schema.String,
    /** The authority's version. */
    version: Schema.Int
  }
) {}

/**
 * Submitted steps that can't be read, or don't apply to the authority's
 * document. None of them were accepted.
 *
 * @since 0.11.0
 * @category errors
 */
export class InvalidSteps extends Schema.TaggedError<InvalidSteps, { readonly brand: unique symbol }>()(
  "InvalidSteps",
  {
    message: Schema.String
  }
) {}

// Plain JSON, so that messages can be encoded for any transport.
const StepJSONSchema = Schema.StructWithRest(Schema.Struct({ stepType: Schema.String }), [
  Schema.Record(Schema.String, Schema.Unknown)
])

/**
 * Accepted steps, in order, with the id of the client that made each.
 *
 * @since 0.11.0
 * @category models
 */
export const Changes = Schema.Struct({
  steps: Schema.Array(StepJSONSchema),
  clientIDs: Schema.Array(ClientId)
})

/**
 * @since 0.11.0
 * @category models
 */
export type Changes = typeof Changes.Type

/**
 * The messages a transport carries between a client and an authority. A
 * client sends `Submit` and `Subscribe`; `Submit` is answered with
 * `Submitted`, `VersionConflict` or `InvalidSteps`, and `Subscribe` with
 * `Changes` as they happen, or a `VersionConflict`.
 *
 * @since 0.11.0
 * @category schemas
 */
export const CollabMessage = Schema.Union([
  Schema.TaggedStruct("Submit", { version: Schema.Int, steps: Schema.Array(StepJSONSchema), clientID: ClientId }),
  Schema.TaggedStruct("Subscribe", { version: Schema.Int }),
  Schema.TaggedStruct("Submitted", {}),
  Schema.TaggedStruct("Changes", Changes.fields),
  VersionConflict,
  InvalidSteps
])

/**
 * @since 0.11.0
 * @category schemas
 */
export type CollabMessage = typeof CollabMessage.Type

/**
 * The central authority of a collaborative document: it puts every
 * client's steps in one order. It knows nothing of the transport, so a
 * server implements it over its storage, and a client over a connection to
 * that server (`CollabMessage` describes what the two exchange).
 *
 * @since 0.11.0
 * @category services
 */
export interface Authority {
  /**
   * Accept steps made at `version`, all or none. Fails with a
   * `VersionConflict` when another client's steps came first.
   */
  readonly submit: (
    version: number,
    steps: ReadonlyArray<StepJSON>,
    clientID: ClientId
  ) => Effect.Effect<void, VersionConflict | InvalidSteps>

  /**
   * The steps accepted since `version`, then each later batch as it is
   * accepted. Fails when the authority hasn't reached `version`, as after
   * losing its log.
   */
  readonly changesSince: (version: number) => Stream.Stream<Changes, VersionConflict>
}

interface Entry {
  readonly step: StepJSON
  readonly clientID: ClientId
}

interface Accepted {
  readonly doc: Node<any>
  readonly version: number
}

const conflict = (version: number, current: number) =>
  new VersionConflict({ message: `Version ${version} is not the authority's version, ${current}`, version: current })

const invalid = (error: { readonly message: string }) => new InvalidSteps({ message: error.message })

/**
 * An authority that keeps its document and step log in memory, for tests,
 * demos and single-process servers. The log grows for as long as the
 * authority lives.
 *
 * @since 0.11.0
 * @category constructors
 */
export const makeMemory = Effect.fn("CollabAuthority.makeMemory")(function* (
  doc: Node<any>
): Effect.fn.Return<Authority> {
  const decode = Schema.decodeUnknownEffect(Schema.Array(StepFromJSON<AnySchema>(doc.type.schema)))
  // Only appended to, so readers slice it up to a version they have seen.
  const log: Array<Entry> = []
  const accepted = yield* SubscriptionRef.make<Accepted>({ doc, version: 0 })

  const submit: Authority["submit"] = Effect.fn("CollabAuthority.submit")(function* (version, steps, clientID) {
    yield* SubscriptionRef.updateEffect(
      accepted,
      Effect.fnUntraced(function* (current) {
        if (version !== current.version) return yield* conflict(version, current.version)
        const decoded = yield* Effect.mapError(decode(steps), invalid)
        const transform = new Transform(current.doc)
        yield* Effect.forEach(decoded, (step) => transform.step(step), { concurrency: 1, discard: true }).pipe(
          Effect.mapError(invalid)
        )
        yield* Effect.mapError(transform.doc.check(), invalid)

        log.push(...Array.map(steps, (step) => ({ step, clientID })))
        return { doc: transform.doc, version: log.length }
      })
    )
  })

  const changesSince: Authority["changesSince"] = (version) =>
    Stream.unwrap(
      Effect.map(SubscriptionRef.get(accepted), (current) =>
        version < 0 || version > current.version
          ? Stream.fail(conflict(version, current.version))
          : SubscriptionRef.changes(accepted).pipe(
              Stream.mapAccum(
                () => version,
                (seen, next) => {
                  const entries = log.slice(seen, next.version)
                  return [Math.max(seen, next.version), Array.isReadonlyArrayEmpty(entries) ? [] : [entries]] as const
                }
              ),
              Stream.map((entries) => ({
                steps: Array.map(entries, (entry) => entry.step),
                clientIDs: Array.map(entries, (entry) => entry.clientID)
              }))
            )
      )
    )

  return { submit, changesSince }
})

/**
 * The authority service.
 *
 * @since 0.11.0
 * @category services
 */
export class CollabAuthority extends Context.Service<CollabAuthority, Authority>()(
  "effect-richtext/Collab/CollabAuthority"
) {
  /**
   * An authority kept in memory, starting from a document at version 0.
   *
   * @since 0.11.0
   */
  static readonly layerMemory = (doc: Node<any>): Layer.Layer<CollabAuthority> =>
    Layer.effect(CollabAuthority, makeMemory(doc))
}
