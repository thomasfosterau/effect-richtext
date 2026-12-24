import * as Option from "effect/Option"
import {
  type AnySchema,
  type DocumentUrlPolicy,
  DOMSerializer,
  Fragment,
  type Node,
  safeUrlPolicy,
  sanitizeFragmentUrls,
  sanitizeUrls
} from "../Model.ts"
import { createStandaloneDocument, defaultParseLimits } from "./dom.ts"

let fallbackDocument = Option.none<Document>()

/**
 * The document given, the global one, or where there is neither the built-in one.
 *
 * @internal
 */
export const resolveDocument = (document?: Document): Document => {
  const result = document ?? ("document" in globalThis ? globalThis.document : undefined)
  if (result) return result
  const fallback = Option.getOrElse(
    fallbackDocument,
    () =>
      // SAFETY: the standalone document implements the part of `Document` that the model's serializer and parser use.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
      createStandaloneDocument(undefined, defaultParseLimits) as unknown as Document
  )
  fallbackDocument = Option.some(fallback)
  return fallback
}

/** @internal */
export interface RenderOptions<Sc extends AnySchema> {
  readonly document?: Document
  readonly serializer?: DOMSerializer<Sc>
  readonly urlPolicy?: DocumentUrlPolicy
}

/**
 * Render a node or fragment into an element: the content of a schema's
 * top node, or another node with its own element and marks.
 *
 * @internal
 */
export const render = <Sc extends AnySchema>(
  input: Node<Sc, any> | Fragment<Sc, any>,
  options: RenderOptions<Sc>
): HTMLElement => {
  const policy = options.urlPolicy ?? safeUrlPolicy
  const content = input instanceof Fragment ? sanitizeFragmentUrls(policy, input) : sanitizeUrls(policy, input)
  const document = resolveDocument(options.document)
  const container = document.createElement("div")
  if (content instanceof Fragment) {
    const first = content.firstChild
    if (Option.isNone(first)) return container
    const serializer = options.serializer ?? DOMSerializer.fromSchema(first.value.type.schema)
    serializer.serializeFragment(content, { document }, container)
  } else {
    const schema = content.type.schema
    const serializer = options.serializer ?? DOMSerializer.fromSchema(schema)
    if (content.type === schema.topNodeType) serializer.serializeFragment(content.content, { document }, container)
    else container.appendChild(serializer.serializeNode(content, { document }))
  }
  return container
}
