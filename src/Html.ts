/**
 * Small helpers converting between documents and HTML strings, built
 * on the model's `DOMParser` and `DOMSerializer`.
 *
 * In the browser the global `document` is used. Where there is none
 * (Node, Cloudflare Workers, Deno), the helpers use a small built-in
 * DOM (`makeDocument`), so serializing and parsing need no DOM
 * library. To use another DOM implementation, pass its `document` in
 * the options, or use the Effect variants (`serialize`, `parse`,
 * `parseSlice`), which read the document from the `HtmlEnvironment`
 * service.
 *
 * @since 0.1.0
 */
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { createStandaloneDocument, defaultParseLimits } from "./html/dom.ts"
import { attempt } from "./internal/attempt.ts"
import {
  type AnySchema,
  DOMParser,
  type DocumentUrlPolicy,
  DOMSerializer,
  Fragment,
  isModelError,
  type ModelError,
  type Node,
  type ParseOptions,
  safeUrlPolicy,
  sanitizeFragmentUrls,
  sanitizeSliceUrls,
  sanitizeUrls,
  type Slice
} from "./Model.ts"

/**
 * Raised (as a defect) when no DOM `document` is available. The
 * helpers now fall back to `makeDocument`, so it is no longer raised.
 *
 * @deprecated The helpers fall back to the built-in DOM instead.
 * @since 0.1.0
 * @category errors
 */
export class MissingDocumentError extends Schema.TaggedError<MissingDocumentError, { readonly brand: unique symbol }>()(
  "MissingDocumentError",
  {
    message: Schema.String
  }
) {}

/**
 * Create a standalone HTML `Document` that needs no browser or DOM
 * library: enough of the DOM for the model's `DOMSerializer` and
 * `DOMParser`, including `innerHTML` in both directions and
 * `matches` / `querySelector` for parse rules. The helpers in this
 * module use one when there is no global `document`.
 *
 * Its HTML parser handles the implied end tags of paragraphs, list
 * items, headings and table parts, but not the standard's error
 * recovery for misnested formatting elements or content outside table
 * cells; CSS selectors support type, class, id and attribute
 * selectors, `:not()`, the child-position pseudo-classes and all four
 * combinators. Inline styles keep their declarations as written,
 * without the browser's expansion of shorthands.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { fromHTMLUnsafe, makeDocument, toHTML } from "@thomasfosterau/effect-richtext/Html"
 * import { doc, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * const document = makeDocument()
 * const start = doc(p("Hello ", strong("world")))
 *
 * const html = toHTML(start, { document })
 * assert.strictEqual(html, "<p>Hello <strong>world</strong></p>")
 * assert.ok(fromHTMLUnsafe(schema, html, { document }).eq(start))
 * ```
 *
 * @since 0.5.0
 * @category constructors
 */
export const makeDocument = (options: StandaloneDocumentOptions = {}): Document =>
  // SAFETY: the standalone document implements the part of `Document` that the model's serializer and parser use.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, effect/avoid-any, effect/no-chained-type-assertions
  createStandaloneDocument(undefined, {
    maxDepth: options.maxDepth ?? defaultParseLimits.maxDepth,
    maxAttributes: options.maxAttributes ?? defaultParseLimits.maxAttributes
  }) as unknown as Document

/**
 * Options for `makeDocument`: bounds on what its HTML parser builds, so
 * that hostile HTML parsed on a server costs time in proportion to its
 * length.
 *
 * @since 0.7.0
 * @category models
 */
export interface StandaloneDocumentOptions {
  /**
   * The deepest an element can be nested. An element opened deeper is
   * kept, but what follows it becomes its sibling rather than its child,
   * as in browsers' parsers. Defaults to 512.
   */
  readonly maxDepth?: number
  /**
   * The most attributes kept on one element; later ones are dropped. Defaults to 1024.
   */
  readonly maxAttributes?: number
}

/**
 * Something that can parse an HTML string into a document, like the
 * browser's `window.DOMParser`.
 *
 * @since 0.1.0
 * @category models
 */
export interface HTMLStringParser {
  readonly parseFromString: (string: string, type: DOMParserSupportedType) => Document
}

/**
 * Options for `toHTML` and `serialize`.
 *
 * @since 0.1.0
 * @category models
 */
export interface ToHTMLOptions<Sc extends AnySchema = AnySchema> {
  /** The DOM document used to create nodes. Defaults to the global `document`. */
  readonly document?: Document
  /** The serializer to use. Defaults to `DOMSerializer.fromSchema(schema)`. */
  readonly serializer?: DOMSerializer<Sc>
  /**
   * The URLs the HTML may hold in links and images (nodes and marks
   * that play `Role.link` or `Role.image`). Defaults to `safeUrlPolicy`:
   * a link mark it refuses is dropped (its text kept), and a link or
   * image node removed. Pass `unrestrictedUrlPolicy` to keep every URL.
   */
  readonly urlPolicy?: DocumentUrlPolicy
}

/**
 * Options for `fromHTML`, `sliceFromHTML`, `parse` and `parseSlice`.
 * The model's `ParseOptions` are passed through to the parser.
 *
 * @since 0.1.0
 * @category models
 */
export interface FromHTMLOptions<Sc extends AnySchema = AnySchema> extends ParseOptions<Sc> {
  /**
   * The DOM document used to create an inert HTML document to parse
   * into. Defaults to the global `document`. Ignored when `htmlParser`
   * is given.
   */
  readonly document?: Document
  /** An HTML string parser, such as an instance of the browser's `DOMParser`. */
  readonly htmlParser?: HTMLStringParser
  /** The parser to use. Defaults to `DOMParser.fromSchema(schema)`. */
  readonly parser?: DOMParser<Sc>
  /**
   * The URLs the HTML may hold in links and images (nodes and marks
   * that play `Role.link` or `Role.image`). Defaults to `safeUrlPolicy`:
   * a link mark it refuses is dropped (its text kept), and a link or
   * image node removed. Pass `unrestrictedUrlPolicy` to keep every URL.
   */
  readonly urlPolicy?: DocumentUrlPolicy
}

let fallbackDocument = Option.none<Document>()

const resolveDocument = (document?: Document): Document => {
  const result = document ?? ("document" in globalThis ? globalThis.document : undefined)
  if (result) return result
  const fallback = Option.getOrElse(fallbackDocument, makeDocument)
  fallbackDocument = Option.some(fallback)
  return fallback
}

/**
 * Serialize a node or fragment to an HTML string. When given the top
 * node of its schema (usually `doc`), its content is serialized;
 * other nodes are serialized including their own wrapper element (and
 * marks).
 *
 * Throws a `DOMSpecError` for invalid `toDOM` output specs (a
 * programming error).
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { fromHTMLUnsafe, toHTML } from "@thomasfosterau/effect-richtext/Html"
 * import { doc, p, schema, strong } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * // Outside a browser, the built-in DOM is used.
 * const start = doc(p("Hello ", strong("world")))
 *
 * const html = toHTML(start)
 * assert.strictEqual(html, "<p>Hello <strong>world</strong></p>")
 * assert.ok(fromHTMLUnsafe(schema, html).eq(start))
 * ```
 *
 * @since 0.1.0
 * @category serialization
 */
export const toHTML = <Sc extends AnySchema>(
  input: Node<Sc, any> | Fragment<Sc, any>,
  options: ToHTMLOptions<Sc> = {}
): string => {
  const policy = options.urlPolicy ?? safeUrlPolicy
  const content = input instanceof Fragment ? sanitizeFragmentUrls(policy, input) : sanitizeUrls(policy, input)
  const document = resolveDocument(options.document)
  const container = document.createElement("div")
  if (content instanceof Fragment) {
    const first = content.firstChild
    if (Option.isNone(first)) return ""
    const schema = first.value.type.schema
    const serializer = options.serializer ?? DOMSerializer.fromSchema(schema)
    serializer.serializeFragment(content, { document }, container)
  } else {
    const schema = content.type.schema
    const serializer = options.serializer ?? DOMSerializer.fromSchema(schema)
    if (content.type === schema.topNodeType) serializer.serializeFragment(content.content, { document }, container)
    else container.appendChild(serializer.serializeNode(content, { document }))
  }
  return container.innerHTML
}

const parseDOM = (html: string, options: FromHTMLOptions<any>): HTMLElement => {
  if (options.htmlParser) return options.htmlParser.parseFromString(html, "text/html").body
  // Parse into an inert document, so that scripts and resources in the
  // HTML aren't run or loaded.
  const inert = resolveDocument(options.document).implementation.createHTMLDocument("")
  inert.body.innerHTML = html
  return inert.body
}

/**
 * Like `fromHTML`, but throws a `ModelError` when the content can't be
 * parsed into a valid document.
 *
 * @since 0.1.0
 * @category parsing
 */
export const fromHTMLUnsafe = <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: FromHTMLOptions<Sc> = {}
): Node<Sc> =>
  sanitizeUrls(
    options.urlPolicy ?? safeUrlPolicy,
    (options.parser ?? DOMParser.fromSchema(schema)).parseUnsafe(parseDOM(html, options), options)
  )

/**
 * Parse an HTML string into a document for the given schema.
 *
 * @since 0.1.0
 * @category parsing
 */
export const fromHTML = <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: FromHTMLOptions<Sc> = {}
): Effect.Effect<Node<Sc>, ModelError> => attempt(() => fromHTMLUnsafe(schema, html, options), isModelError)

/**
 * Like `sliceFromHTML`, but throws a `ModelError` on failure.
 *
 * @since 0.1.0
 * @category parsing
 */
export const sliceFromHTMLUnsafe = <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: FromHTMLOptions<Sc> = {}
): Slice<Sc> =>
  sanitizeSliceUrls(
    options.urlPolicy ?? safeUrlPolicy,
    (options.parser ?? DOMParser.fromSchema(schema)).parseSliceUnsafe(parseDOM(html, options), options)
  )

/**
 * Parse an HTML string into a slice that is open at the sides (see
 * `DOMParser.parseSlice`), as for pasted content.
 *
 * @since 0.1.0
 * @category parsing
 */
export const sliceFromHTML = <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: FromHTMLOptions<Sc> = {}
): Effect.Effect<Slice<Sc>, ModelError> => attempt(() => sliceFromHTMLUnsafe(schema, html, options), isModelError)

/**
 * A service providing the DOM `document` used to serialize and parse
 * HTML.
 *
 * @since 0.1.0
 * @category services
 */
export class HtmlEnvironment extends Context.Service<
  HtmlEnvironment,
  {
    readonly document: Document
  }
>()("effect-richtext/html/HtmlEnvironment") {
  /**
   * A layer providing the given document.
   *
   * @since 0.1.0
   */
  static readonly layer = (document: Document): Layer.Layer<HtmlEnvironment> =>
    Layer.succeed(HtmlEnvironment, { document })

  /**
   * A layer reading `globalThis.document` when built, or a document
   * from `makeDocument` where there is no global document.
   *
   * @since 0.1.0
   */
  static readonly layerGlobal: Layer.Layer<HtmlEnvironment> = Layer.effect(
    HtmlEnvironment,
    Effect.sync(() => ({ document: resolveDocument() }))
  )

  /**
   * A layer providing a new document from `makeDocument`, for
   * serializing and parsing without a DOM.
   *
   * @since 0.5.0
   */
  static readonly layerStandalone: Layer.Layer<HtmlEnvironment> = Layer.effect(
    HtmlEnvironment,
    Effect.sync(() => ({ document: makeDocument() }))
  )
}

/**
 * Serialize a node or fragment to an HTML string (see `toHTML`), using
 * the `HtmlEnvironment`'s document.
 *
 * @since 0.1.0
 * @category serialization
 */
export const serialize = Effect.fn("html.serialize")(function* <Sc extends AnySchema>(
  content: Node<Sc, any> | Fragment<Sc, any>,
  options: Omit<ToHTMLOptions<Sc>, "document"> = {}
): Effect.fn.Return<string, never, HtmlEnvironment> {
  const { document } = yield* HtmlEnvironment
  return yield* Effect.sync(() => toHTML(content, { ...options, document }))
})

/**
 * Parse an HTML string into a document (see `fromHTML`), using the
 * `HtmlEnvironment`'s document.
 *
 * @since 0.1.0
 * @category parsing
 */
export const parse = Effect.fn("html.parse")(function* <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: Omit<FromHTMLOptions<Sc>, "document"> = {}
): Effect.fn.Return<Node<Sc>, ModelError, HtmlEnvironment> {
  const { document } = yield* HtmlEnvironment
  return yield* fromHTML(schema, html, { ...options, document })
})

/**
 * Parse an HTML string into an open slice (see `sliceFromHTML`), using
 * the `HtmlEnvironment`'s document.
 *
 * @since 0.1.0
 * @category parsing
 */
export const parseSlice = Effect.fn("html.parseSlice")(function* <Sc extends AnySchema>(
  schema: Sc,
  html: string,
  options: Omit<FromHTMLOptions<Sc>, "document"> = {}
): Effect.fn.Return<Slice<Sc>, ModelError, HtmlEnvironment> {
  const { document } = yield* HtmlEnvironment
  return yield* sliceFromHTML(schema, html, { ...options, document })
})
