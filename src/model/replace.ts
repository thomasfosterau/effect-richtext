/**
 * Slices and the replace algorithm.
 *
 * @since 0.1.0
 */
import * as Equal from "effect/Equal"
import * as Hash from "effect/Hash"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import type * as Types from "effect/Types"
import { JSONError, PositionError, ReplaceError } from "./errors.ts"
import { Fragment } from "./fragment.ts"
import type { Node, NodeJSON } from "./node.ts"
import type { ResolvedPos } from "./resolvedpos.ts"
import type { AnySchema } from "./schema.ts"

/**
 * The JSON representation of a slice.
 *
 * @since 0.1.0
 * @category models
 */
export interface SliceJSON {
  readonly content: ReadonlyArray<NodeJSON>
  readonly openStart?: number
  readonly openEnd?: number
}

/**
 * A slice represents a piece cut out of a larger document. It stores
 * not only a fragment, but also the depth up to which nodes on both
 * side are ‘open’ (cut through).
 *
 * @since 0.1.0
 * @category models
 */
export class Slice<Sc extends AnySchema = AnySchema> implements Equal.Equal {
  /**
   * Create a slice. When specifying a non-zero open depth, you must
   * make sure that there are nodes of at least that depth at the
   * appropriate side of the fragment—i.e. if the fragment is an empty
   * paragraph node, `openStart` and `openEnd` can't be greater than 1.
   *
   * It is not necessary for the content of open nodes to conform to the
   * schema's content constraints, though it should be a valid
   * start/end/middle for such a node, depending on which sides are
   * open.
   */
  constructor(
    /** The slice's content. */
    readonly content: Fragment<Sc>,
    /** The open depth at the start of the fragment. */
    readonly openStart: number,
    /** The open depth at the end. */
    readonly openEnd: number
  ) {}

  /** The size this slice would add when inserted into a document. */
  get size(): number {
    return this.content.size - this.openStart - this.openEnd
  }

  /** @internal */
  insertAt(pos: number, fragment: Fragment<Sc>): Option.Option<Slice<Sc>> {
    return Option.map(
      insertInto(this.content, pos + this.openStart, fragment, this.openStart + 1, this.openEnd + 1, Option.none()),
      (content) => new Slice(content, this.openStart, this.openEnd)
    )
  }

  /** @internal */
  removeBetween(from: number, to: number): Slice<Sc> {
    return new Slice(
      removeRange(this.content, from + this.openStart, to + this.openStart),
      this.openStart,
      this.openEnd
    )
  }

  /** Tests whether this slice is equal to another slice. */
  eq(other: Slice<any>): boolean {
    return this.content.eq(other.content) && this.openStart === other.openStart && this.openEnd === other.openEnd
  }

  /** @internal */
  [Equal.symbol](that: Equal.Equal): boolean {
    return that instanceof Slice && this.eq(that)
  }

  /** @internal */
  [Hash.symbol](): number {
    return Hash.combine(Hash.hash(this.content))(Hash.combine(Hash.number(this.openStart))(Hash.number(this.openEnd)))
  }

  /** @internal */
  toString(): string {
    return this.content + "(" + this.openStart + "," + this.openEnd + ")"
  }

  /** Convert a slice to a JSON-serializable representation. */
  toJSON(): SliceJSON {
    if (!this.content.size) return { content: [] }
    const json: Types.Mutable<SliceJSON> = {
      content: this.content.content.map((node) => node.toJSON())
    }
    if (this.openStart > 0) json.openStart = this.openStart
    if (this.openEnd > 0) json.openEnd = this.openEnd
    return json
  }

  /** @internal */
  static fromJSONUnsafe<Sc extends AnySchema>(schema: Sc, json: any): Slice<Sc> {
    if (!json) return Slice.empty
    const openStart = json.openStart || 0,
      openEnd = json.openEnd || 0
    if (!Predicate.isNumber(openStart) || !Predicate.isNumber(openEnd)) {
      throw new JSONError({ message: "Invalid input for Slice.fromJSON" })
    }
    if (json.content != null && !Array.isArray(json.content)) {
      throw new JSONError({ message: "Invalid input for Slice.fromJSON" })
    }
    const nodes = (json.content ?? []).map((node: unknown) => schema.nodeFromJSONUnsafe(node))
    return new Slice(Fragment.fromArray(nodes), openStart, openEnd)
  }

  /**
   * Create a slice from a fragment by taking the maximum possible open
   * value on both side of the fragment.
   */
  static maxOpen<Sc extends AnySchema>(fragment: Fragment<Sc>, openIsolating = true): Slice<Sc> {
    return new Slice(fragment, openDepth(fragment, false, openIsolating), openDepth(fragment, true, openIsolating))
  }

  /** The empty slice. */
  static readonly empty: Slice<any> = new Slice(Fragment.empty, 0, 0)
}

// How many nodes deep the first (or last) edge of a fragment can be opened.
function openDepth(fragment: Fragment<any, any>, last: boolean, openIsolating: boolean): number {
  const contentEntry = fragment.content[last ? fragment.content.length - 1 : 0]
  if (!contentEntry || contentEntry.isLeaf || (!openIsolating && contentEntry.type.spec.isolating)) return 0
  return 1 + openDepth(contentEntry.content, last, openIsolating)
}

function removeRange<Sc extends AnySchema>(content: Fragment<Sc>, from: number, to: number): Fragment<Sc> {
  const { index, offset } = content.findIndex(from)
  const child = content.content[index]
  const { index: indexTo, offset: offsetTo } = content.findIndex(to)
  if (offset === from || child.isText) {
    if (offsetTo !== to && !content.content[indexTo].isText) {
      throw new PositionError({ message: "Removing non-flat range" })
    }
    return content.cut(0, from).append(content.cut(to))
  }
  if (index !== indexTo) throw new PositionError({ message: "Removing non-flat range" })
  return content.replaceChild(index, child.copy(removeRange(child.content, from - offset - 1, to - offset - 1)))
}

function insertInto<Sc extends AnySchema>(
  content: Fragment<Sc>,
  dist: number,
  insert: Fragment<Sc>,
  openStart: number,
  openEnd: number,
  parent: Option.Option<Node<Sc>>
): Option.Option<Fragment<Sc>> {
  const { index, offset } = content.findIndex(dist)
  const child = content.content[index]
  if (offset === dist || child.isText) {
    // Open nodes are closed later, so only check content constraints in
    // closed ones (prosemirror-model 1.25.5).
    if (Option.isSome(parent) && openStart <= 0 && openEnd <= 0 && !parent.value.canReplace(index, index, insert)) {
      return Option.none()
    }
    return Option.some(content.cut(0, dist).append(insert).append(content.cut(dist)))
  }
  const inner = insertInto(
    child.content,
    dist - offset - 1,
    insert,
    index === 0 ? openStart - 1 : 0,
    index === content.childCount - 1 ? openEnd - 1 : 0,
    Option.some(child)
  )
  return Option.map(inner, (fragment) => content.replaceChild(index, child.copy(fragment)))
}

/** @internal */
export function replace<Sc extends AnySchema>(
  $from: ResolvedPos<Sc>,
  $to: ResolvedPos<Sc>,
  slice: Slice<Sc>
): Node<Sc> {
  if (slice.openStart > $from.depth) {
    throw new ReplaceError({ message: "Inserted content deeper than insertion position" })
  }
  if ($from.depth - slice.openStart !== $to.depth - slice.openEnd) {
    throw new ReplaceError({ message: "Inconsistent open depths" })
  }
  return replaceOuter($from, $to, slice, 0)
}

function replaceOuter<Sc extends AnySchema>(
  $from: ResolvedPos<Sc>,
  $to: ResolvedPos<Sc>,
  slice: Slice<Sc>,
  depth: number
): Node<Sc> {
  const index = $from.index(depth),
    node = $from.node(depth)
  if (index === $to.index(depth) && depth < $from.depth - slice.openStart) {
    const inner = replaceOuter($from, $to, slice, depth + 1)
    return node.copy(node.content.replaceChild(index, inner))
  } else if (!slice.content.size) {
    return close(node, replaceTwoWay($from, $to, depth))
  } else if (!slice.openStart && !slice.openEnd && $from.depth === depth && $to.depth === depth) {
    // Simple, flat case
    const parent = $from.parent,
      content = parent.content
    return close(parent, content.cut(0, $from.parentOffset).append(slice.content).append(content.cut($to.parentOffset)))
  } else {
    const { end, start } = prepareSliceForReplace(slice, $from)
    return close(node, replaceThreeWay($from, start, end, $to, depth))
  }
}

function checkJoin(main: Node<any>, sub: Node<any>) {
  if (!sub.type.compatibleContent(main.type)) {
    throw new ReplaceError({ message: "Cannot join " + sub.type.name + " onto " + main.type.name })
  }
}

function joinable<Sc extends AnySchema>($before: ResolvedPos<Sc>, $after: ResolvedPos<Sc>, depth: number) {
  const node = $before.node(depth)
  checkJoin(node, $after.node(depth))
  return node
}

function addNode<Sc extends AnySchema>(child: Node<Sc>, target: Array<Node<Sc>>) {
  const last = target.length - 1
  const prev = target[last]
  if (last >= 0 && child.isTextNode() && prev.isTextNode() && child.sameMarkup(prev)) {
    target[last] = child.withText(prev.text + child.text)
  } else {
    target.push(child)
  }
}

function addRange<Sc extends AnySchema>(
  $start: Option.Option<ResolvedPos<Sc>>,
  $end: Option.Option<ResolvedPos<Sc>>,
  depth: number,
  target: Array<Node<Sc>>
) {
  const anchor = Option.orElse($end, () => $start)
  if (Option.isNone(anchor)) return
  const node = anchor.value.node(depth)
  let startIndex = 0
  const endIndex = Option.isSome($end) ? $end.value.index(depth) : node.childCount
  if (Option.isSome($start)) {
    const start = $start.value
    startIndex = start.index(depth)
    if (start.depth > depth) {
      startIndex++
    } else if (start.textOffset) {
      Option.map(start.nodeAfter, (text) => addNode(text, target))
      startIndex++
    }
  }
  node.content.content.slice(startIndex, endIndex).forEach((child) => addNode(child, target))
  if (Option.isSome($end) && $end.value.depth === depth && $end.value.textOffset) {
    Option.map($end.value.nodeBefore, (text) => addNode(text, target))
  }
}

function close<Sc extends AnySchema>(node: Node<Sc>, content: Fragment<Sc>): Node<Sc> {
  // Name the offending content (as checkContent does); the facade's
  // messages don't need to match prosemirror-model's here.
  if (!node.type.validContent(content)) {
    throw new ReplaceError({
      message: `Invalid content for node ${node.type.name}: ${content.toString().slice(0, 50)}`
    })
  }
  return node.copy(content)
}

function replaceThreeWay<Sc extends AnySchema>(
  $from: ResolvedPos<Sc>,
  $start: ResolvedPos<Sc>,
  $end: ResolvedPos<Sc>,
  $to: ResolvedPos<Sc>,
  depth: number
): Fragment<Sc> {
  const openStart = $from.depth > depth && joinable($from, $start, depth + 1)
  const openEnd = $to.depth > depth && joinable($end, $to, depth + 1)

  const content: Array<Node<Sc>> = []
  addRange(Option.none(), Option.some($from), depth, content)
  if (openStart && openEnd && $start.index(depth) === $end.index(depth)) {
    checkJoin(openStart, openEnd)
    addNode(close(openStart, replaceThreeWay($from, $start, $end, $to, depth + 1)), content)
  } else {
    if (openStart) addNode(close(openStart, replaceTwoWay($from, $start, depth + 1)), content)
    addRange(Option.some($start), Option.some($end), depth, content)
    if (openEnd) addNode(close(openEnd, replaceTwoWay($end, $to, depth + 1)), content)
  }
  addRange(Option.some($to), Option.none(), depth, content)
  return new Fragment(content)
}

function replaceTwoWay<Sc extends AnySchema>(
  $from: ResolvedPos<Sc>,
  $to: ResolvedPos<Sc>,
  depth: number
): Fragment<Sc> {
  const content: Array<Node<Sc>> = []
  addRange(Option.none(), Option.some($from), depth, content)
  if ($from.depth > depth) {
    const type = joinable($from, $to, depth + 1)
    addNode(close(type, replaceTwoWay($from, $to, depth + 1)), content)
  }
  addRange(Option.some($to), Option.none(), depth, content)

  return new Fragment(content)
}

function prepareSliceForReplace<Sc extends AnySchema>(slice: Slice<Sc>, $along: ResolvedPos<Sc>) {
  const extra = $along.depth - slice.openStart,
    parent = $along.node(extra)
  const node = Array.from({ length: extra }, (_, index) => index).reduceRight(
    (inner, index) => $along.node(index).copy(Fragment.from(inner)),
    parent.copy(slice.content)
  )
  return {
    start: node.resolveNoCache(slice.openStart + extra),
    end: node.resolveNoCache(node.content.size - slice.openEnd - extra)
  }
}
