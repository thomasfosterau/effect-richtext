import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import type * as Scope from "effect/Scope"
import { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"

/**
 * A shared document, and who is in it.
 *
 * @since 0.1.0
 * @category models
 */
export interface SharedDocument {
  readonly doc: Y.Doc
  readonly awareness: Awareness
}

/**
 * Yjs's options for a `Y.Doc`.
 *
 * @since 0.1.0
 * @category models
 */
export type DocumentOptions = NonNullable<ConstructorParameters<typeof Y.Doc>[0]>

/**
 * Make a `Y.Doc` and its awareness, destroyed when the scope closes.
 *
 * @since 0.1.0
 * @category constructors
 */
export const makeDocument = (options: DocumentOptions = {}): Effect.Effect<SharedDocument, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const doc = new Y.Doc(options)
      return { doc, awareness: new Awareness(doc) }
    }),
    // Which destroys the awareness too.
    ({ doc }) => Effect.sync(() => doc.destroy())
  )

/**
 * A shared document, as a service. A provider (y-websocket, y-webrtc,
 * Hocuspocus, or your own) connects its `doc` and `awareness` to the other
 * clients, and `connect` to an editor.
 *
 * @example
 * ```ts
 * import * as Effect from "effect/Effect"
 * import * as Layer from "effect/Layer"
 * import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
 *
 * // Relays updates to another document, as a provider would over a network.
 * const Provider = Layer.effectDiscard(
 *   Effect.gen(function* () {
 *     const { doc } = yield* Yjs.YjsDocument
 *     const relay = (update: Uint8Array) => void update
 *     yield* Effect.acquireRelease(
 *       Effect.sync(() => doc.on("update", relay)),
 *       () => Effect.sync(() => doc.off("update", relay))
 *     )
 *   })
 * )
 *
 * const live = Layer.provideMerge(Provider, Yjs.YjsDocument.layer())
 * Effect.runSync(Effect.scoped(Layer.build(live)))
 * ```
 *
 * @since 0.1.0
 * @category services
 */
export class YjsDocument extends Context.Service<YjsDocument, SharedDocument>()("effect-richtext-yjs/YjsDocument") {
  /**
   * A layer that makes the document, and destroys it when its scope closes.
   *
   * @since 0.1.0
   */
  static readonly layer = (options: DocumentOptions = {}): Layer.Layer<YjsDocument> =>
    Layer.effect(YjsDocument, makeDocument(options))
}
