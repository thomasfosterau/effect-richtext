import * as Array from "effect/Array"
import * as Option from "effect/Option"
import { schemeOf } from "../internal/url.ts"
import { Fragment } from "./fragment.ts"
import type { Mark } from "./mark.ts"
import type { Node } from "./node.ts"
import { Slice } from "./replace.ts"
import * as Role from "./role.ts"
import { isSafeUrl } from "./url.ts"

/**
 * Which URLs a document may hold in the nodes and marks that play
 * `Role.link` and `Role.image`.
 *
 * @since 0.9.0
 * @category urls
 */
export interface DocumentUrlPolicy {
  /** Schemes admitted in a link's `href`, lowercase and without the colon. */
  readonly linkSchemes: ReadonlyArray<string>
  /** Schemes admitted in an image's `src`. */
  readonly imageSchemes: ReadonlyArray<string>
  /** Whether relative URLs (paths, queries, fragments, `//host/…`) are admitted. */
  readonly allowRelative: boolean
  /** When false, every URL is admitted and documents are left as they are. */
  readonly enabled: boolean
}

/**
 * The default policy: relative URLs, `http:`, `https:`, `mailto:` and
 * `tel:` in links, and relative URLs, `http:`, `https:` and safe raster
 * `data:` images (`image/png`, `image/jpeg`, `image/gif`, `image/webp` and
 * `image/avif`) in images.
 *
 * @since 0.9.0
 * @category urls
 */
export const safeUrlPolicy: DocumentUrlPolicy = {
  linkSchemes: ["http", "https", "mailto", "tel"],
  imageSchemes: ["http", "https", "data"],
  allowRelative: true,
  enabled: true
}

/**
 * A policy that admits every URL: the behaviour before URL policies.
 *
 * @since 0.9.0
 * @category urls
 */
export const unrestrictedUrlPolicy: DocumentUrlPolicy = {
  linkSchemes: [],
  imageSchemes: [],
  allowRelative: true,
  enabled: false
}

/**
 * Whether a policy admits a URL as a link's `href` (`kind: "link"`) or
 * an image's `src` (`kind: "image"`).
 *
 * @since 0.9.0
 * @category urls
 */
export const isUrlAllowed = (policy: DocumentUrlPolicy, url: string, kind: "link" | "image" = "link"): boolean => {
  if (!policy.enabled) return true
  const schemes = kind === "link" ? policy.linkSchemes : policy.imageSchemes
  // isSafeUrl admits every URL without a scheme, so a relative URL passes
  // it whatever `schemes` says; reject those separately when they're barred.
  if (!isSafeUrl(url, { allowedSchemes: schemes })) return false
  return policy.allowRelative || Option.isSome(schemeOf(url))
}

/**
 * A URL a policy refused, and where it was: a JSON path into the
 * document (`["content", 0, "marks", 1]`).
 *
 * @since 0.9.0
 * @category urls
 */
export interface DisallowedUrl {
  readonly url: string
  readonly kind: "link" | "image"
  readonly path: ReadonlyArray<string | number>
}

const refused = (policy: DocumentUrlPolicy, carrier: Node<any, any> | Mark<any, any>): Option.Option<DisallowedUrl> =>
  Option.orElse(
    Option.flatMap(Role.get(carrier, Role.link), ({ href }) =>
      isUrlAllowed(policy, href, "link") ? Option.none() : Option.some({ url: href, kind: "link" as const, path: [] })
    ),
    () =>
      Option.flatMap(Role.get(carrier, Role.image), ({ src }) =>
        isUrlAllowed(policy, src, "image") ? Option.none() : Option.some({ url: src, kind: "image" as const, path: [] })
      )
  )

const at = (found: DisallowedUrl, prefix: ReadonlyArray<string | number>): DisallowedUrl => ({
  ...found,
  path: [...prefix, ...found.path]
})

const findInNode = (policy: DocumentUrlPolicy, node: Node<any, any>): Option.Option<DisallowedUrl> =>
  refused(policy, node).pipe(
    Option.orElse(() =>
      Array.findFirst(node.marks, (mark: Mark<any, any>, index) =>
        Option.map(refused(policy, mark), (found) => at(found, ["marks", index]))
      )
    ),
    Option.orElse(() => Option.map(findInFragment(policy, node.content), (found) => at(found, ["content"])))
  )

const findInFragment = (policy: DocumentUrlPolicy, fragment: Fragment<any, any>): Option.Option<DisallowedUrl> =>
  Array.findFirst(fragment.content, (child: Node<any, any>, index) =>
    Option.map(findInNode(policy, child), (found) => at(found, [index]))
  )

/**
 * The first URL in a node (and its descendants) that a policy refuses.
 *
 * @since 0.9.0
 * @category urls
 */
export const findDisallowedUrl = (policy: DocumentUrlPolicy, node: Node<any, any>): Option.Option<DisallowedUrl> =>
  policy.enabled ? findInNode(policy, node) : Option.none()

const keepMarks = (policy: DocumentUrlPolicy, marks: ReadonlyArray<Mark<any, any>>): ReadonlyArray<Mark<any, any>> => {
  const kept = Array.filter(marks, (mark) => Option.isNone(refused(policy, mark)))
  return kept.length === marks.length ? marks : kept
}

const sanitizeFragment = (policy: DocumentUrlPolicy, fragment: Fragment<any, any>): Fragment<any, any> => {
  let changed = false
  const children: Array<Node<any, any>> = []
  fragment.forEach((child) => {
    if (Option.isSome(refused(policy, child))) {
      changed = true
      return
    }
    const next = sanitizeChild(policy, child)
    if (next !== child) changed = true
    children.push(next)
  })
  return changed ? Fragment.fromArray(children) : fragment
}

const sanitizeChild = (policy: DocumentUrlPolicy, node: Node<any, any>): Node<any, any> => {
  const marks = keepMarks(policy, node.marks)
  const content = sanitizeFragment(policy, node.content)
  const copied = content === node.content ? node : node.copy(content)
  return marks === node.marks ? copied : copied.mark(marks)
}

/**
 * Remove what a policy refuses from a node's descendants: link and
 * image marks are dropped (their text kept), and link and image nodes
 * removed. Returns the same node when nothing is refused.
 *
 * @since 0.9.0
 * @category urls
 */
export const sanitizeUrls = <N extends Node<any, any>>(policy: DocumentUrlPolicy, node: N): N =>
  // SAFETY: a copy of `node` with the same type, only its content and marks filtered.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  (policy.enabled ? sanitizeChild(policy, node) : node) as N

/**
 * `sanitizeUrls` for a fragment.
 *
 * @since 0.9.0
 * @category urls
 */
export const sanitizeFragmentUrls = <F extends Fragment<any, any>>(policy: DocumentUrlPolicy, fragment: F): F =>
  // SAFETY: a filtered copy of `fragment`, over the same schema.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  (policy.enabled ? sanitizeFragment(policy, fragment) : fragment) as F

/**
 * `sanitizeUrls` for a slice, keeping its open depths.
 *
 * @since 0.9.0
 * @category urls
 */
export const sanitizeSliceUrls = <S extends Slice<any>>(policy: DocumentUrlPolicy, slice: S): S => {
  const content = sanitizeFragmentUrls(policy, slice.content)
  // SAFETY: a slice over the same schema.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return (content === slice.content ? slice : new Slice(content, slice.openStart, slice.openEnd)) as S
}
