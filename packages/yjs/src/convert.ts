import * as Effect from "effect/Effect"
import type { AnySchema, Node, NodeType } from "@thomasfosterau/effect-richtext/Model"
import * as Y from "yjs"
import { createChildren, nodeChildren, readContent } from "./codec.ts"
import { YjsError } from "./errors.ts"
import { updateContent } from "./update.ts"

/**
 * The name of the fragment that holds a document, unless another is given:
 * `prosemirror`, as in y-prosemirror.
 *
 * @since 0.1.0
 * @category conversion
 */
export const defaultField = "prosemirror"

/**
 * Write a document's content into a fragment, which is made when none is
 * given. Of a fragment that has content, only what differs is changed.
 *
 * A fragment has no attributes, so the document node's own are not kept.
 *
 * @since 0.1.0
 * @category conversion
 */
export const toFragment = (doc: Node<any>, fragment: Y.XmlFragment = new Y.XmlFragment()): Y.XmlFragment => {
  if (fragment.doc) fragment.doc.transact(() => updateContent(fragment, doc, new WeakMap()))
  else fragment.insert(0, createChildren(nodeChildren(doc), new WeakMap()))
  return fragment
}

/**
 * A new `Y.Doc` that holds a document.
 *
 * Make one only once for each shared document: Yjs takes two made from the
 * same document for different content, and keeps both.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { schema } from "@thomasfosterau/effect-richtext/SchemaBasic"
 * import * as Yjs from "@thomasfosterau/effect-richtext-yjs"
 *
 * const doc = schema.nodeUnsafe("doc", undefined, [
 *   schema.nodeUnsafe("paragraph", undefined, [schema.textUnsafe("Hello")])
 * ])
 * const read = Effect.runSync(Yjs.fromYDoc(schema, Yjs.toYDoc(doc)))
 * assert.ok(read.eq(doc))
 * ```
 *
 * @since 0.1.0
 * @category conversion
 */
export const toYDoc = (doc: Node<any>, field: string = defaultField): Y.Doc => {
  const ydoc = new Y.Doc()
  toFragment(doc, ydoc.getXmlFragment(field))
  return ydoc
}

const fail = (error: YjsError): never => {
  throw error
}

/**
 * Read a document from a fragment, failing when its content doesn't fit the
 * schema. What the schema requires at the start or end of the document but
 * the fragment lacks is added, so an empty fragment is an empty document.
 *
 * Links and images keep the URLs other clients gave them. To refuse unsafe
 * ones, decode the result's JSON with `DocFromJSON`.
 *
 * @since 0.1.0
 * @category conversion
 */
export const fromFragment = <Sc extends AnySchema>(
  schema: Sc,
  fragment: Y.XmlFragment
): Effect.Effect<Node<Sc>, YjsError> => {
  const top: NodeType<any> = schema.topNodeType
  return Effect.try({
    try: () =>
      readContent(
        { schema, mapping: new WeakMap(), onInvalid: (_, error) => fail(error), onInvalidMark: fail },
        fragment
      ),
    catch: (error) => (error instanceof YjsError ? error : new YjsError({ message: String(error) }))
  }).pipe(
    Effect.flatMap((content) => top.createAndFill(undefined, content)),
    Effect.mapError((error) => new YjsError({ message: error.message }))
  )
}

/**
 * Read a document from a `Y.Doc`; see `fromFragment`.
 *
 * @since 0.1.0
 * @category conversion
 */
export const fromYDoc = <Sc extends AnySchema>(
  schema: Sc,
  ydoc: Y.Doc,
  field: string = defaultField
): Effect.Effect<Node<Sc>, YjsError> => Effect.suspend(() => fromFragment(schema, ydoc.getXmlFragment(field)))
