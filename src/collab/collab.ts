// Ported from prosemirror-collab (MIT, Marijn Haverbeke and others)
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { attempt } from "../internal/attempt.ts"
import type { AnySchema } from "../Model.ts"
import {
  type EditorState,
  isStateFailure,
  Plugin,
  PluginKey,
  StateError,
  type StateFailure,
  TextSelection,
  type Transaction
} from "../State.ts"
import { type Step, StepError, type Transform } from "../Transform.ts"

/**
 * Tells one client's steps from another's.
 *
 * @since 0.11.0
 * @category models
 */
export const ClientId = Schema.Union([Schema.String, Schema.Finite])

/**
 * @since 0.11.0
 * @category models
 */
export type ClientId = typeof ClientId.Type

/**
 * A local step the authority hasn't confirmed.
 *
 * @internal
 */
export interface Rebaseable {
  readonly step: Step<any>
  readonly inverted: Step<any>
  readonly origin: Transform<any>
}

/**
 * Undo the given steps, apply a set of other steps, then redo them.
 *
 * @internal
 */
export const rebaseSteps = (
  steps: ReadonlyArray<Rebaseable>,
  over: ReadonlyArray<Step<any>>,
  transform: Transform<any>
): ReadonlyArray<Rebaseable> => {
  Array.reverse(steps).forEach((own) => transform.stepUnsafe(own.inverted))
  over.forEach((step) => transform.stepUnsafe(step))
  const result: Array<Rebaseable> = []
  steps.forEach(({ step, origin }, index) => {
    // The inverse of this step, which it mirrors once it is applied again.
    const mirror = steps.length - index - 1
    const mapped = Option.getOrUndefined(step.map(transform.mapping.slice(mirror + 1)))
    if (!mapped || Option.isSome(transform.maybeStep(mapped).failed)) return
    transform.mapping.setMirror(mirror, transform.steps.length - 1)
    result.push({ step: mapped, inverted: mapped.invert(transform.docs[transform.docs.length - 1]), origin })
  })
  return result
}

/**
 * The plugin's state: the version last received from the authority, and
 * the local steps it hasn't confirmed.
 *
 * @internal
 */
export interface CollabState {
  readonly version: number
  readonly clientID: ClientId
  readonly unconfirmed: ReadonlyArray<Rebaseable>
}

/**
 * Options for `collab`.
 *
 * @since 0.11.0
 * @category models
 */
export interface CollabConfig {
  /** The version of the authority's document the editor starts from. Defaults to 0. */
  readonly version?: number

  /** This client's id. Defaults to a random 32-bit number. */
  readonly clientID?: ClientId
}

const collabKey = new PluginKey<CollabState>("collab")

const unconfirmedFrom = (transform: Transform<any>): ReadonlyArray<Rebaseable> =>
  transform.steps.map((step, index) => ({ step, inverted: step.invert(transform.docs[index]), origin: transform }))

const randomClientId = (): number => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]

/**
 * A plugin that tracks the local steps a central authority hasn't
 * confirmed, so they can be sent to it and rebased over other clients'
 * steps. `connect` does both against a `CollabAuthority`; to drive another
 * transport, use `sendableSteps` and `receiveTransaction`.
 *
 * @since 0.11.0
 * @category constructors
 */
export const collab = (options: CollabConfig = {}): Plugin<CollabState> => {
  const config = { version: options.version ?? 0, clientID: options.clientID ?? randomClientId() }
  return new Plugin<CollabState>({
    key: collabKey,
    config,
    state: {
      init: () => ({ ...config, unconfirmed: [] }),
      apply: (tr, value) =>
        Option.getOrElse(tr.getMeta<CollabState>(collabKey), () =>
          tr.docChanged ? { ...value, unconfirmed: [...value.unconfirmed, ...unconfirmedFrom(tr)] } : value
        )
    },
    // Tells the history not to merge steps, so that it can be rebased.
    historyPreserveItems: true
  })
}

const collabOf = (state: EditorState<any, any, any>): CollabState =>
  Option.getOrThrowWith(collabKey.getState(state), () => new StateError({ message: "The state has no collab plugin" }))

/**
 * Options for `receiveTransaction`.
 *
 * @since 0.11.0
 * @category models
 */
export interface ReceiveOptions {
  /**
   * Keep a text cursor before content that another client inserts at it,
   * rather than after. Defaults to `false`, as in ProseMirror, though
   * people usually prefer `true`.
   */
  readonly mapSelectionBackward?: boolean
}

/**
 * Like `receiveTransaction`, but throws its errors.
 *
 * @since 0.11.0
 * @category syncing
 */
export const receiveTransactionUnsafe = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  steps: ReadonlyArray<Step<Sc>>,
  clientIDs: ReadonlyArray<ClientId>,
  options: ReceiveOptions = {}
): Transaction<Sc> => {
  const current = collabOf(state)
  const version = current.version + steps.length

  // The steps that originated here come first: they are now confirmed.
  // Compared as strings, since a transport may not keep a number a number.
  const foreign = clientIDs.findIndex((id) => String(id) !== String(current.clientID))
  const ours = foreign < 0 ? clientIDs.length : foreign
  const theirs = steps.slice(ours)
  const pending = current.unconfirmed.slice(ours)
  const tr = state.tr
  if (Array.isReadonlyArrayEmpty(theirs)) return tr.setMeta(collabKey, { ...current, version, unconfirmed: pending })

  const unconfirmed = rebaseSteps(pending, theirs, tr)
  if (options.mapSelectionBackward && state.selection instanceof TextSelection) {
    const { anchor, head } = state.selection
    tr.mapSelectionToUnsafe(
      TextSelection.between(
        tr.doc.resolveUnsafe(tr.mapping.map(anchor, -1)),
        tr.doc.resolveUnsafe(tr.mapping.map(head, -1)),
        -1
      )
    )
  }
  return tr
    .setMeta("rebased", pending.length)
    .setMeta("addToHistory", false)
    .setMeta(collabKey, { ...current, version, unconfirmed })
}

/**
 * The transaction that applies steps received from the authority, in the
 * order it accepted them, with the id of the client each came from. This
 * client's own steps are recognized and confirmed; the rest of its
 * unconfirmed steps are rebased over the others.
 *
 * Fails with a `StepError` when a step doesn't apply to the authority's
 * document as this client knows it, and a `StateError` when the state has
 * no `collab` plugin.
 *
 * @since 0.11.0
 * @category syncing
 */
export const receiveTransaction = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>,
  steps: ReadonlyArray<Step<Sc>>,
  clientIDs: ReadonlyArray<ClientId>,
  options: ReceiveOptions = {}
): Effect.Effect<Transaction<Sc>, StepError | StateFailure> =>
  attempt(
    () => receiveTransactionUnsafe(state, steps, clientIDs, options),
    (input): input is StepError | StateFailure => input instanceof StepError || isStateFailure(input)
  )

/**
 * The local steps to send to the authority.
 *
 * @since 0.11.0
 * @category models
 */
export interface SendableSteps<Sc extends AnySchema = AnySchema> {
  /** The version of the authority's document the steps apply to. */
  readonly version: number
  readonly steps: ReadonlyArray<Step<Sc>>
  readonly clientID: ClientId
  /**
   * The transaction that made each step, for its time and metadata. The
   * steps may have been rebased since; these are as they were dispatched.
   */
  readonly origins: ReadonlyArray<Transaction<Sc>>
}

/**
 * The steps the authority hasn't confirmed, or `none` when there are none
 * to send.
 *
 * @since 0.11.0
 * @category syncing
 */
export const sendableSteps = <Sc extends AnySchema>(
  state: EditorState<Sc, any, any>
): Option.Option<SendableSteps<Sc>> => {
  const { version, unconfirmed, clientID } = collabOf(state)
  if (Array.isReadonlyArrayEmpty(unconfirmed)) return Option.none()
  return Option.some({
    version,
    steps: Array.map(unconfirmed, (own) => own.step),
    clientID,
    // SAFETY: the plugin records only transactions, in `apply`.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unsafe-class-instance-assignment
    origins: Array.map(unconfirmed, (own) => own.origin as Transaction<Sc>)
  })
}

/**
 * The version of the authority's document this state has caught up with.
 * Throws a `StateError` when the state has no `collab` plugin.
 *
 * @since 0.11.0
 * @category syncing
 */
export const getVersion = (state: EditorState<any, any, any>): number => collabOf(state).version
