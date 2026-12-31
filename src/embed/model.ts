import * as Array from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as HashMap from "effect/HashMap"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { find } from "../BlockId.ts"
import { type DocumentUrlPolicy, Fragment, isUrlAllowed, type Node, Role, safeUrlPolicy } from "../Model.ts"

/**
 * What a transclusion points at: a document, and optionally one block
 * of it (by its stable block id, see `/BlockId`).
 *
 * @since 0.9.0
 * @category models
 */
export interface TransclusionRef {
  readonly docId: string
  readonly blockId: Option.Option<string>
}

/**
 * A document a resolver found for a transclusion: its content and the
 * title to show beside it.
 *
 * @since 0.9.0
 * @category models
 */
export interface ResolvedDocument {
  readonly doc: Node<any, any>
  readonly title: Option.Option<string>
}

/**
 * What a resolver found for a link card's URL.
 *
 * @since 0.9.0
 * @category models
 */
export interface LinkPreview {
  readonly title: Option.Option<string>
  readonly description: Option.Option<string>
  /** An image for the card, checked against the URL policy before it is shown. */
  readonly image: Option.Option<string>
  readonly siteName: Option.Option<string>
}

/**
 * The resolver found nothing at the reference (a deleted or private
 * document, a URL that answers 404).
 *
 * @since 0.9.0
 * @category errors
 */
export class EmbedNotFound extends Schema.TaggedError<EmbedNotFound, { readonly brand: unique symbol }>()(
  "EmbedNotFound",
  { reference: Schema.String }
) {}

/**
 * The resolver couldn't reach or read what the reference points at.
 *
 * @since 0.9.0
 * @category errors
 */
export class EmbedUnavailable extends Schema.TaggedError<EmbedUnavailable, { readonly brand: unique symbol }>()(
  "EmbedUnavailable",
  { reference: Schema.String, message: Schema.String }
) {}

/**
 * A transclusion that would show a document inside itself, directly or
 * through other transclusions. `path` lists the documents from the
 * outermost to the one that is repeated.
 *
 * @since 0.9.0
 * @category errors
 */
export class TransclusionCycle extends Schema.TaggedError<TransclusionCycle, { readonly brand: unique symbol }>()(
  "TransclusionCycle",
  { docId: Schema.String, path: Schema.Array(Schema.String) }
) {}

/**
 * Transclusions nested deeper than `maxDepth`.
 *
 * @since 0.9.0
 * @category errors
 */
export class TransclusionTooDeep extends Schema.TaggedError<TransclusionTooDeep, { readonly brand: unique symbol }>()(
  "TransclusionTooDeep",
  { docId: Schema.String, depth: Schema.Finite }
) {}

/**
 * The transcluded document has no block with the reference's block id.
 *
 * @since 0.9.0
 * @category errors
 */
export class BlockNotFound extends Schema.TaggedError<BlockNotFound, { readonly brand: unique symbol }>()(
  "BlockNotFound",
  { docId: Schema.String, blockId: Schema.String }
) {}

/**
 * A link card's URL that the URL policy refuses; it is never resolved.
 *
 * @since 0.9.0
 * @category errors
 */
export class EmbedUrlRefused extends Schema.TaggedError<EmbedUrlRefused, { readonly brand: unique symbol }>()(
  "EmbedUrlRefused",
  { url: Schema.String }
) {}

/**
 * The failures a resolver reports.
 *
 * @since 0.9.0
 * @category errors
 */
export type ResolverError = EmbedNotFound | EmbedUnavailable

/**
 * Every reason an embed can fall back to a plain link.
 *
 * @since 0.9.0
 * @category errors
 */
export type EmbedError = ResolverError | TransclusionCycle | TransclusionTooDeep | BlockNotFound | EmbedUrlRefused

/**
 * The host's side of embedding: it looks up the documents transclusions
 * point at and the previews of link cards' URLs.
 *
 * @since 0.9.0
 * @category services
 */
export interface EmbedSource {
  readonly transclusion: (ref: TransclusionRef) => Effect.Effect<ResolvedDocument, ResolverError>
  readonly linkCard: (url: string) => Effect.Effect<LinkPreview, ResolverError>
}

/**
 * The resolver service.
 *
 * @since 0.9.0
 * @category services
 */
export class EmbedResolver extends Context.Service<EmbedResolver, EmbedSource>()(
  "effect-richtext/embed/EmbedResolver"
) {
  /**
   * A layer providing the given resolver.
   *
   * @since 0.9.0
   */
  static readonly layer = (resolver: EmbedSource): Layer.Layer<EmbedResolver> => Layer.succeed(EmbedResolver, resolver)
}

/**
 * How an embed resolved: a transcluded fragment (with its own nested
 * embeds resolved), a link preview, or the reason it fell back.
 *
 * @since 0.9.0
 * @category models
 */
export type Resolution =
  | {
      readonly _tag: "Transcluded"
      readonly ref: TransclusionRef
      readonly title: Option.Option<string>
      readonly content: Fragment<any, any>
      readonly embeds: Embeds
    }
  | { readonly _tag: "Previewed"; readonly url: string; readonly preview: LinkPreview }
  | { readonly _tag: "Failed"; readonly error: EmbedError }

/**
 * The resolutions of the embeds in one fragment, by `embedKey`.
 *
 * @since 0.9.0
 * @category models
 */
export type Embeds = HashMap.HashMap<string, Resolution>

/**
 * The role of a block that shows another document, or a block of one:
 * `transclusionSpec` plays it, and so can a schema's own node.
 *
 * @since 0.9.0
 * @category roles
 */
export const transclusionRole = Role.make("effect-richtext/transclusion", {
  kind: "node",
  view: Schema.Struct({ docId: Schema.String, blockId: Schema.Option(Schema.String) })
})

/**
 * The role of a block that shows a URL as a preview card.
 *
 * @since 0.9.0
 * @category roles
 */
export const linkCardRole = Role.make("effect-richtext/link_card", {
  kind: "node",
  view: Schema.Struct({ url: Schema.String })
})

/**
 * A transclusion node's reference, or `None` for any other node.
 *
 * @since 0.9.0
 * @category getters
 */
export const transclusionRef = (node: Node<any, any>): Option.Option<TransclusionRef> =>
  Role.get(node, transclusionRole)

/**
 * A link card node's URL, or `None` for any other node.
 *
 * @since 0.9.0
 * @category getters
 */
export const linkCardUrl = (node: Node<any, any>): Option.Option<string> =>
  Option.map(Role.get(node, linkCardRole), ({ url }) => url)

/**
 * The key an embed node's resolution is stored under in `Embeds`: equal
 * for nodes that point at the same thing.
 *
 * @since 0.9.0
 * @category getters
 */
export const embedKey = (node: Node<any, any>): Option.Option<string> =>
  Option.orElse(
    Option.map(transclusionRef(node), (ref) => `transclusion:${refLabel(ref)}`),
    () => Option.map(linkCardUrl(node), (url) => `link:${url}`)
  )

/**
 * A reference as `docId` or `docId#blockId`.
 *
 * @since 0.9.0
 * @category getters
 */
export const refLabel = (ref: TransclusionRef): string =>
  Option.match(ref.blockId, { onNone: () => ref.docId, onSome: (blockId) => `${ref.docId}#${blockId}` })

/**
 * Options for `resolveEmbeds` and `resolveEmbed`.
 *
 * @since 0.9.0
 * @category models
 */
export interface ResolveOptions {
  /** The id of the document being resolved, so that it can't transclude itself. */
  readonly docId?: string
  /** How deep transclusions may nest. Defaults to 8. */
  readonly maxDepth?: number
  /** Which link card URLs may be resolved, and which preview images shown. Defaults to `safeUrlPolicy`. */
  readonly urlPolicy?: DocumentUrlPolicy
  /** How many embeds of one fragment to resolve at once. Defaults to 8. */
  readonly concurrency?: number
}

interface Context {
  readonly path: ReadonlyArray<string>
  readonly maxDepth: number
  readonly policy: DocumentUrlPolicy
  readonly concurrency: number
}

const contextOf = (options: ResolveOptions): Context => ({
  path: options.docId === undefined ? [] : [options.docId],
  maxDepth: options.maxDepth ?? 8,
  policy: options.urlPolicy ?? safeUrlPolicy,
  concurrency: options.concurrency ?? 8
})

const embedEntries = (content: Fragment<any, any>): ReadonlyArray<readonly [string, Node<any, any>]> => {
  const found: Array<readonly [string, Node<any, any>]> = []
  content.descendants((node) => {
    Option.map(embedKey(node), (key) => found.push([key, node]))
  })
  return Array.dedupeWith(found, (left, right) => left[0] === right[0])
}

const failed = (error: EmbedError): Resolution => ({ _tag: "Failed", error })

const fail = (error: EmbedError) => Effect.succeed(failed(error))

const recoverResolver = { EmbedNotFound: fail, EmbedUnavailable: fail }

const recoverTransclusion = { ...recoverResolver, BlockNotFound: fail }

/**
 * The part of a resolved document a reference shows: the block with its
 * block id, or the whole document's content.
 *
 * @since 0.9.0
 * @category getters
 */
export const selectContent = (
  ref: TransclusionRef,
  doc: Node<any, any>
): Effect.Effect<Fragment<any, any>, BlockNotFound> =>
  Option.match(ref.blockId, {
    onNone: () => Effect.succeed(doc.content),
    onSome: (blockId) =>
      Option.match(find(doc, blockId), {
        onNone: () => Effect.fail(new BlockNotFound({ docId: ref.docId, blockId })),
        onSome: ({ node }) => Effect.succeed(Fragment.from(node))
      })
  })

const transclude = (ref: TransclusionRef, context: Context): Effect.Effect<Resolution, never, EmbedResolver> => {
  if (context.path.includes(ref.docId)) {
    return Effect.succeed(failed(new TransclusionCycle({ docId: ref.docId, path: [...context.path, ref.docId] })))
  }
  if (context.path.length > context.maxDepth) {
    return Effect.succeed(failed(new TransclusionTooDeep({ docId: ref.docId, depth: context.path.length })))
  }
  return Effect.gen(function* () {
    const resolver = yield* EmbedResolver
    const resolved = yield* resolver.transclusion(ref)
    const content = yield* selectContent(ref, resolved.doc)
    const embeds = yield* resolveFragment(content, { ...context, path: [...context.path, ref.docId] })

    return { _tag: "Transcluded", ref, title: resolved.title, content, embeds } satisfies Resolution
  }).pipe(Effect.catchTags(recoverTransclusion))
}

const preview = (url: string, context: Context): Effect.Effect<Resolution, never, EmbedResolver> =>
  isUrlAllowed(context.policy, url, "link")
    ? Effect.flatMap(EmbedResolver, (resolver) => resolver.linkCard(url)).pipe(
        Effect.map((found): Resolution => ({ _tag: "Previewed", url, preview: found })),
        Effect.catchTags(recoverResolver)
      )
    : Effect.succeed(failed(new EmbedUrlRefused({ url })))

const resolveNode = (node: Node<any, any>, context: Context): Effect.Effect<Resolution, never, EmbedResolver> =>
  Option.match(transclusionRef(node), {
    onSome: (ref) => transclude(ref, context),
    onNone: () =>
      preview(
        Option.getOrElse(linkCardUrl(node), () => ""),
        context
      )
  })

const resolveFragment = (content: Fragment<any, any>, context: Context): Effect.Effect<Embeds, never, EmbedResolver> =>
  Effect.forEach(
    embedEntries(content),
    ([key, node]) => Effect.map(resolveNode(node, context), (resolution) => [key, resolution] as const),
    { concurrency: context.concurrency }
  ).pipe(Effect.map(HashMap.fromIterable))

/**
 * Resolve every transclusion and link card in a document (or fragment),
 * and those in the content they transclude. An embed that can't be
 * resolved, would repeat a document already being shown (a cycle) or
 * nests too deep resolves to `Failed`, so the whole never fails.
 *
 * @since 0.9.0
 * @category resolving
 */
export const resolveEmbeds = (
  input: Node<any, any> | Fragment<any, any>,
  options: ResolveOptions = {}
): Effect.Effect<Embeds, never, EmbedResolver> =>
  resolveFragment(input instanceof Fragment ? input : input.content, contextOf(options))

/**
 * Resolve one transclusion or link card node, with the transclusions in
 * what it shows.
 *
 * @since 0.9.0
 * @category resolving
 */
export const resolveEmbed = (
  node: Node<any, any>,
  options: ResolveOptions = {}
): Effect.Effect<Resolution, never, EmbedResolver> => resolveNode(node, contextOf(options))

const visit = (
  ref: TransclusionRef,
  path: ReadonlyArray<string>
): Effect.Effect<void, TransclusionCycle | ResolverError | BlockNotFound, EmbedResolver> =>
  path.includes(ref.docId)
    ? Effect.fail(new TransclusionCycle({ docId: ref.docId, path: [...path, ref.docId] }))
    : Effect.gen(function* () {
        const resolver = yield* EmbedResolver
        const resolved = yield* resolver.transclusion(ref)
        const content = yield* selectContent(ref, resolved.doc)
        yield* Effect.forEach(
          Array.getSomes(Array.map(embedEntries(content), ([, node]) => transclusionRef(node))),
          (inner) => visit(inner, [...path, ref.docId]),
          { concurrency: 1, discard: true }
        )
      })

/**
 * Check that a document may transclude a reference: fails with
 * `TransclusionCycle` when what the reference shows transcludes the
 * document, directly or not, and with the resolver's or `BlockNotFound`
 * failure when part of the chain can't be read. Use it to refuse the
 * edit before it is saved.
 *
 * @since 0.9.0
 * @category resolving
 */
export const checkTransclusion = (
  docId: string,
  ref: TransclusionRef
): Effect.Effect<void, TransclusionCycle | ResolverError | BlockNotFound, EmbedResolver> => visit(ref, [docId])
