import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Queue from "effect/Queue"
import * as Schema from "effect/Schema"
import type * as Scope from "effect/Scope"
import * as Stream from "effect/Stream"
import type { AnySchema } from "../Model.ts"
import { StateError, type StateFailure } from "../State.ts"
import { type StepError, StepFromJSON } from "../Transform.ts"
import type { EditorView } from "../View.ts"
import type { Authority, InvalidSteps, VersionConflict } from "./authority.ts"
import { getVersion, receiveTransaction, type ReceiveOptions, sendableSteps } from "./collab.ts"

/**
 * Why a connected editor stopped syncing: the authority refused its steps,
 * or sent changes the editor can't apply.
 *
 * @since 0.11.0
 * @category errors
 */
export type SyncError = InvalidSteps | VersionConflict | Schema.SchemaError | StepError | StateFailure

/**
 * Options for `connect`.
 *
 * @since 0.11.0
 * @category models
 */
export interface ConnectOptions extends ReceiveOptions {
  readonly authority: Authority

  /**
   * Called when syncing stops for good. The editor keeps working, but its
   * document no longer follows the authority's, so load it afresh.
   * Defaults to logging the error.
   */
  readonly onError?: (error: SyncError) => Effect.Effect<void>
}

/**
 * Keep an editor in sync with an authority until the scope closes: local
 * steps are submitted as they are made, and other clients' steps applied
 * as they arrive. The view's state needs the `collab` plugin, with the
 * version of the authority's document it was loaded from.
 *
 * @since 0.11.0
 * @category syncing
 */
export const connect = Effect.fn("Collab.connect")(function* <Sc extends AnySchema>(
  view: EditorView<Sc, any, any>,
  options: ConnectOptions
): Effect.fn.Return<void, never, Scope.Scope> {
  const { authority } = options
  const decode = Schema.decodeUnknownEffect(Schema.Array(StepFromJSON(view.state.schema)))

  // Holds an item whenever the state changed since the last look at it.
  const updated = yield* Effect.acquireRelease(Queue.sliding<void>(1), Queue.shutdown)
  yield* Effect.acquireRelease(
    Effect.sync(() => view.subscribe(() => Queue.offerUnsafe(updated, undefined))),
    (unsubscribe) => Effect.sync(unsubscribe)
  )
  Queue.offerUnsafe(updated, undefined)

  const receive = authority.changesSince(getVersion(view.state)).pipe(
    Stream.runForEach(({ steps, clientIDs }) =>
      Effect.gen(function* () {
        const decoded = yield* decode(steps)
        // The state may have changed while decoding, so it is read here.
        const version = getVersion(view.state) + steps.length
        yield* view.dispatch(yield* receiveTransaction(view.state, decoded, clientIDs, options))
        yield* getVersion(view.state) === version
          ? Effect.void
          : new StateError({ message: "The editor didn't apply the authority's changes" })
      })
    )
  )

  // The version at which the last submission was accepted. Its steps stay
  // unconfirmed until they come back in the changes, and aren't sent again.
  let accepted = -1
  const send = Queue.take(updated).pipe(
    Effect.andThen(Effect.suspend(() => Effect.succeed(sendableSteps(view.state)))),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: ({ version, steps, clientID }) =>
          version === accepted
            ? Effect.void
            : authority
                .submit(
                  version,
                  Array.map(steps, (step) => step.toJSON()),
                  clientID
                )
                .pipe(
                  Effect.andThen(Effect.sync(() => (accepted = version))),
                  // The missing changes are on their way, and prompt another try.
                  Effect.catchTag("VersionConflict", () => Effect.void)
                )
      })
    ),
    Effect.forever
  )

  yield* Effect.raceFirst(receive, send).pipe(
    Effect.catch((error: SyncError) => (options.onError ?? Effect.logError)(error)),
    Effect.forkScoped
  )
})
