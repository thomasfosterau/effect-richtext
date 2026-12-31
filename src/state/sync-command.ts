import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import type { EditorViewLike } from "./plugin.ts"
import type { EditorState } from "./state.ts"
import type { Command, Transaction } from "./transaction.ts"

/**
 * A command written in ProseMirror's synchronous style: it calls
 * `dispatch` with its transactions and returns whether it applies.
 *
 * @internal
 */
export type SyncCommand = (
  state: EditorState<any, any, any>,
  dispatch?: (tr: Transaction<any>) => void,
  view?: EditorViewLike
) => boolean

/**
 * A `Command` from a synchronous body, dispatching the transactions it
 * produced in order.
 *
 * @internal
 */
export const fromSync =
  (syncCommand: SyncCommand): Command =>
  (state, dispatch, view) =>
    Effect.suspend(() => {
      const dispatched: Array<Transaction<any>> = []
      const result = syncCommand(state, dispatch && ((tr) => dispatched.push(tr)), view)
      return dispatch && Array.isReadonlyArrayNonEmpty(dispatched)
        ? Effect.as(Effect.forEach(dispatched, dispatch, { discard: true, concurrency: 1 }), result)
        : Effect.succeed(result)
    })
