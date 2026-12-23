/**
 * A `prosemirror-collab`-compatible module over
 * `@thomasfosterau/effect-richtext/Collab`.
 *
 * Ported API surface from prosemirror-collab (MIT, Marijn Haverbeke and others).
 *
 * @since 0.11.0
 */
import * as Option from "effect/Option"
import * as C from "../Collab.ts"
import type * as S from "../State.ts"
import { CORE, guard, unwrap, unwrapArray, wrap } from "./internal/core.ts"
import type { EditorState, Plugin, Transaction } from "./state.ts"
import type { Step, Transform } from "./transform.ts"

interface Rebaseable {
  readonly step: Step
  readonly inverted: Step
  readonly origin: Transform
}

/** @internal */
export const rebaseSteps = (
  steps: ReadonlyArray<Rebaseable>,
  over: ReadonlyArray<Step>,
  transform: Transform
): ReadonlyArray<Rebaseable> =>
  guard(() =>
    C.rebaseSteps(
      steps.map(({ step, inverted, origin }) => ({
        step: unwrap(step),
        inverted: unwrap(inverted),
        origin: unwrap(origin)
      })),
      unwrapArray(over),
      transform[CORE]
    ).map(({ step, inverted, origin }) => ({ step: wrap(step), inverted: wrap(inverted), origin: wrap(origin) }))
  )

/**
 * Create a plugin that enables the collaborative editing framework for
 * the editor.
 *
 * @since 0.11.0
 * @category constructors
 */
export const collab = (config: { version?: number; clientID?: number | string } = {}): Plugin => wrap(C.collab(config))

/**
 * Create a transaction that represents a set of new steps received from
 * the authority. Applying this transaction moves the state forward to
 * adjust to the authority's view of the document.
 *
 * @since 0.11.0
 * @category syncing
 */
export const receiveTransaction = (
  state: EditorState,
  steps: ReadonlyArray<Step>,
  clientIDs: ReadonlyArray<string | number>,
  options: { mapSelectionBackward?: boolean } = {}
): Transaction => guard(() => wrap(C.receiveTransactionUnsafe(state[CORE], unwrapArray(steps), clientIDs, options)))

/**
 * The editor's unconfirmed steps, which need to be sent to the central
 * authority, or null when there is nothing to send.
 *
 * @since 0.11.0
 * @category syncing
 */
export const sendableSteps = (
  state: EditorState
): {
  version: number
  steps: ReadonlyArray<Step>
  clientID: number | string
  origins: ReadonlyArray<Transaction>
} | null =>
  guard(() =>
    Option.match(C.sendableSteps(state[CORE]), {
      onNone: () => null,
      onSome: ({ version, steps, clientID, origins }) => ({
        version,
        steps: steps.map((step): Step => wrap(step)),
        clientID,
        origins: origins.map((origin: S.Transaction): Transaction => wrap(origin))
      })
    })
  )

/**
 * The version up to which the collab plugin has synced with the central
 * authority.
 *
 * @since 0.11.0
 * @category syncing
 */
export const getVersion = (state: EditorState): number => guard(() => C.getVersion(state[CORE]))
