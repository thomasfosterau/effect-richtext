/**
 * Serializing documents to Markdown.
 *
 * @since 0.1.0
 */
// Ported from prosemirror-markdown (MIT, Marijn Haverbeke and others)
import * as Predicate from "effect/Predicate"
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import { attempt } from "../internal/attempt.ts"
import { escapeDestination } from "../internal/url.ts"
import { type AnySchema, type Attrs, Mark, type MarkType, type Node, type NodeType, Role } from "../Model.ts"
import { isMarkdownError, MarkdownError } from "./errors.ts"

/**
 * A function serializing a node to Markdown, by calling methods on the
 * serializer state.
 *
 * @since 0.1.0
 * @category models
 */
export type NodeSerializer<Sc extends AnySchema = AnySchema> = (
  state: MarkdownSerializerState<Sc>,
  node: Node<Sc, any>,
  parent: Node<Sc, any>,
  index: number
) => void

/**
 * Describes how to serialize a mark to Markdown.
 *
 * @since 0.1.0
 * @category models
 */
export interface MarkSerializerSpec<Sc extends AnySchema = AnySchema> {
  /**
   * The string that should appear before a piece of content marked by
   * this mark, either directly or as a function that returns an
   * appropriate string.
   */
  readonly open:
    | string
    | ((state: MarkdownSerializerState<Sc>, mark: Mark<Sc, any>, parent: Node<Sc, any>, index: number) => string)
  /** The string that should appear after a piece of content marked by this mark. */
  readonly close:
    | string
    | ((state: MarkdownSerializerState<Sc>, mark: Mark<Sc, any>, parent: Node<Sc, any>, index: number) => string)
  /**
   * When `true`, this indicates that the order in which the mark's
   * opening and closing syntax appears relative to other mixable marks
   * can be varied. (For example, you can say `**a *b***` and `*a **b***`,
   * but not `` `a *b*` ``.)
   */
  readonly mixable?: boolean
  /**
   * When enabled, causes the serializer to move enclosing whitespace
   * from inside the marks to outside the marks. This is necessary for
   * emphasis marks as CommonMark does not permit enclosing whitespace
   * inside emphasis marks, see:
   * http://spec.commonmark.org/0.26/#example-330
   */
  readonly expelEnclosingWhitespace?: boolean
  /**
   * Can be set to `false` to disable character escaping in a mark. A
   * non-escaping mark has to have the highest precedence (must always
   * be the innermost mark).
   */
  readonly escape?: boolean
}

/**
 * Options for a `MarkdownSerializer`.
 *
 * @since 0.1.0
 * @category models
 */
export interface MarkdownSerializerOptions {
  /**
   * Extra characters can be added for escaping. This is passed directly
   * to `String.replace()`, and the matching characters are preceded by
   * a backslash.
   */
  readonly escapeExtraCharacters?: RegExp
  /**
   * Specify the node name of hard breaks. Defaults to `"hard_break"`.
   * Nodes that play `Role.hardBreak` are hard breaks too.
   */
  readonly hardBreakNodeName?: string
  /**
   * Serializers for the node and mark types that have no entry of their
   * own, by the roles they play (see `nodeRole` and `markRole`). A
   * type's entry by name always wins.
   */
  readonly roles?: RoleSerializers
  /**
   * By default, the serializer throws a `MarkdownError` when it finds a
   * node or mark type for which no serializer is defined. Set this to
   * `false` to make it just ignore such elements, rendering only their
   * content.
   */
  readonly strict?: boolean
}

/**
 * Options for `MarkdownSerializer.serialize`.
 *
 * @since 0.1.0
 * @category models
 */
export interface MarkdownSerializeOptions {
  /**
   * Whether to render lists in a tight style. This can be overridden on
   * a node level by specifying a tight attribute on the node. Defaults
   * to false.
   */
  readonly tightLists?: boolean
}

/**
 * The options available on a `MarkdownSerializerState`.
 *
 * @since 0.1.0
 * @category models
 */
export interface MarkdownSerializerStateOptions extends MarkdownSerializerOptions {
  readonly tightLists: boolean
  readonly hardBreakNodeName: string
}

/**
 * The result of `MarkdownSerializerState.getEnclosingWhitespace`: the
 * leading and trailing whitespace of a string, when there is any.
 *
 * @since 0.4.0
 * @category models
 */
export interface EnclosingWhitespace {
  readonly leading?: string
  readonly trailing?: string
}

const blankMark: MarkSerializerSpec<any> = { open: "", close: "", mixable: true }

// -----------------------------------------------------------------------------
// Serializers by role
// -----------------------------------------------------------------------------

/**
 * Serializes a node that plays role `R`, given the node's view as the
 * role.
 *
 * @since 0.5.0
 * @category models
 */
export type RoleNodeSerializer<R extends Role.Any> = (
  state: MarkdownSerializerState<any>,
  node: Node<any, any>,
  view: Role.ViewOf<R>,
  parent: Node<any, any>,
  index: number
) => void

/**
 * How to serialize a mark that plays role `R`: like a
 * `MarkSerializerSpec`, with the mark's view as the role passed to
 * `open` and `close`.
 *
 * @since 0.5.0
 * @category models
 */
export interface RoleMarkSerializerSpec<R extends Role.Any> extends Omit<MarkSerializerSpec<any>, "open" | "close"> {
  readonly open:
    | string
    | ((
        state: MarkdownSerializerState<any>,
        view: Role.ViewOf<R>,
        mark: Mark<any, any>,
        parent: Node<any, any>,
        index: number
      ) => string)
  readonly close:
    | string
    | ((
        state: MarkdownSerializerState<any>,
        view: Role.ViewOf<R>,
        mark: Mark<any, any>,
        parent: Node<any, any>,
        index: number
      ) => string)
}

/**
 * A node serializer for the node types that play a role.
 *
 * @since 0.5.0
 * @category models
 */
export interface RoleNodeEntry {
  readonly role: Role.Any
  readonly serialize: NodeSerializer<any>
}

/**
 * A mark serializer for the mark types that play a role.
 *
 * @since 0.5.0
 * @category models
 */
export interface RoleMarkEntry {
  readonly role: Role.Any
  readonly spec: MarkSerializerSpec<any>
}

/**
 * Serializers by role, for `MarkdownSerializerOptions.roles`. Where a
 * type plays several roles with entries, the role its spec names first
 * wins.
 *
 * @since 0.5.0
 * @category models
 */
export interface RoleSerializers {
  readonly nodes?: ReadonlyArray<RoleNodeEntry>
  readonly marks?: ReadonlyArray<RoleMarkEntry>
}

const viewOf = <R extends Role.Any>(carrier: Node<any, any> | Mark<any, any>, role: R): Role.ViewOf<R> =>
  Option.getOrThrowWith(
    Role.get(carrier, role),
    () => new MarkdownError({ message: `${carrier.type.name} does not play role ${role.id}` })
  )

/**
 * Serialize the node types that play `role` with `serialize`.
 *
 * @since 0.5.0
 * @category constructors
 */
export const nodeRole = <R extends Role.Any>(role: R, serialize: RoleNodeSerializer<R>): RoleNodeEntry => ({
  role,
  serialize: (state, node, parent, index) => serialize(state, node, viewOf(node, role), parent, index)
})

/**
 * Serialize the mark types that play `role` with `spec`.
 *
 * @since 0.5.0
 * @category constructors
 */
export const markRole = <R extends Role.Any>(role: R, spec: RoleMarkSerializerSpec<R>): RoleMarkEntry => {
  const { close, open } = spec
  return {
    role,
    spec: {
      ...spec,
      open: Predicate.isString(open)
        ? open
        : (state, mark, parent, index) => open(state, viewOf(mark, role), mark, parent, index),
      close: Predicate.isString(close)
        ? close
        : (state, mark, parent, index) => close(state, viewOf(mark, role), mark, parent, index)
    }
  }
}

// The entry for the first role a type plays that has one.
const byRole = <A extends { readonly role: Role.Any }>(
  entries: ReadonlyArray<A>,
  type: NodeType<any, any> | MarkType<any, any>
): Option.Option<A> =>
  Array.findFirst(Record.keys(type.roles), (id) => Array.findFirst(entries, (entry) => entry.role.id === id))

/**
 * A specification for serializing a document as Markdown/CommonMark
 * text.
 *
 * @since 0.1.0
 * @category models
 */
export class MarkdownSerializer<Sc extends AnySchema = AnySchema> {
  /**
   * Construct a serializer with the given configuration. The `nodes`
   * object should map node names in a given schema to function that
   * take a serializer state and such a node, and serialize the node.
   */
  constructor(
    /** The node serializer functions for this serializer. */
    readonly nodes: { readonly [node: string]: NodeSerializer<Sc> },
    /** The mark serializer info. */
    readonly marks: { readonly [mark: string]: MarkSerializerSpec<Sc> },
    readonly options: MarkdownSerializerOptions = {}
  ) {}

  /**
   * Serialize the content of the given node to
   * [CommonMark](http://commonmark.org/).
   *
   * Fails with a `MarkdownError` when, in strict mode (the default), the
   * content holds a node or mark type the serializer has no entry for.
   * Anything else a node serializer throws is a defect.
   */
  serialize(content: Node<Sc, any>, options: MarkdownSerializeOptions = {}): Effect.Effect<string, MarkdownError> {
    return attempt(() => this.serializeUnsafe(content, options), isMarkdownError)
  }

  /** Like `serialize`, but throws a `MarkdownError` on failure. */
  serializeUnsafe(content: Node<Sc, any>, options: MarkdownSerializeOptions = {}): string {
    const state = new MarkdownSerializerState(this.nodes, this.marks, { ...this.options, ...options })
    state.renderContent(content)
    return state.out
  }
}

function backticksFor(node: Node<any, any>, side: number): string {
  const text = node.isTextNode() ? node.text : ""
  const len = globalThis.Array.from(text.matchAll(/`+/g)).reduce((max, match) => Math.max(max, match[0].length), 0)
  // A code span strips one space from each end when it has both, so such
  // text needs a space of padding on each side to keep its own.
  const pad = len > 0 || /^ .*[^ ].* $/s.test(text)
  return (pad && side > 0 ? " `" : "`") + "`".repeat(len) + (pad && side < 0 ? " " : "")
}

const markPlays = (mark: Mark<any, any>, role: Role.Any): boolean => Role.plays(mark, role)
const nodePlays = (node: Node<any, any>, role: Role.Any): boolean => Role.plays(node, role)

const isEmphasisMark = (mark: Mark<any, any>): boolean => markPlays(mark, Role.emphasis) || markPlays(mark, Role.strong)

const isLinkMark = (mark: Mark<any, any>): boolean => markPlays(mark, Role.link)

const isCodeMark = (mark: Mark<any, any>): boolean => markPlays(mark, Role.code)

const sameEmphasisKind = (left: Mark<any, any>, right: Mark<any, any>): boolean =>
  (markPlays(left, Role.emphasis) && markPlays(right, Role.emphasis)) ||
  (markPlays(left, Role.strong) && markPlays(right, Role.strong))

interface EmphasisEntry<Sc extends AnySchema> {
  readonly mark: Mark<Sc, any>
  readonly marker: string
}

interface EmphasisRun<Sc extends AnySchema> {
  readonly parent: Node<Sc, any>
  readonly index: number
  readonly open: boolean
  readonly marker: string
}

const nestedEmphasisRun = <Sc extends AnySchema>(
  previous: Option.Option<EmphasisRun<Sc>>,
  parent: Node<Sc, any>,
  index: number,
  open: boolean
): boolean => Option.exists(previous, (run) => run.parent === parent && run.index === index && run.open === open)

const previousEmphasisOfKind = <Sc extends AnySchema>(
  entries: ReadonlyArray<EmphasisEntry<Sc>>,
  mark: Mark<Sc, any>
): Option.Option<EmphasisEntry<Sc>> => Array.findLast(entries, (entry) => sameEmphasisKind(entry.mark, mark))

const isHeadingOrCode = (node: Node<any, any>): boolean =>
  nodePlays(node, Role.heading) || nodePlays(node, Role.codeBlock)

// Whether a block on the line after another is still read as a block of its own.
const canAbut = (previous: Node<any, any>, node: Node<any, any>): boolean => {
  // Text goes on with the paragraph before it, and a rule makes that a heading.
  const isAfterEnded = isHeadingOrCode(previous) || nodePlays(previous, Role.horizontalRule)
  if (nodePlays(node, Role.paragraph) || nodePlays(node, Role.horizontalRule)) return isAfterEnded
  if (nodePlays(node, Role.blockquote)) return !nodePlays(previous, Role.blockquote)
  return isHeadingOrCode(node)
}

const newEmphasisMarker = <Sc extends AnySchema>(
  last: Option.Option<string>,
  previous: Option.Option<EmphasisEntry<Sc>>,
  open: ReadonlyArray<EmphasisEntry<Sc>>
): string => {
  if (Option.isSome(previous) && Array.isReadonlyArrayNonEmpty(open)) {
    const marker = previous.value.marker === "*" ? "_" : "*"
    return open.some((entry) => entry.marker === marker) ? previous.value.marker : marker
  }
  const lastMarker = Option.getOrElse(last, () => "")
  return lastMarker === "*" ? "_" : lastMarker === "_" ? "*" : "*"
}

type EdgeClass = "word" | "punct" | "space"

const charEdgeClass = (char: Option.Option<string>): EdgeClass =>
  Option.match(char, {
    onNone: () => "space",
    onSome: (value) =>
      /^\s$/u.test(value) ? "space" : /^[!-/:-@[-`{-~]$/.test(value) || /^\p{P}$/u.test(value) ? "punct" : "word"
  })

const nodeEdgeClass = (node: Node<any, any>, start: boolean, other?: Node<any, any>): EdgeClass => {
  if (node.isText) {
    if (node.marks.some((mark) => (isCodeMark(mark) || isLinkMark(mark)) && (!other || !mark.isInSet(other.marks))))
      return "punct"
    const chars = globalThis.Array.from(node.textContent)
    return charEdgeClass(start ? Array.head(chars) : Array.last(chars))
  }
  if (node.type.name === "hard_break" || nodePlays(node, Role.hardBreak)) return "space"
  if (node.isLeaf || nodePlays(node, Role.image) || nodePlays(node, Role.link)) return "punct"
  const chars = globalThis.Array.from(node.textContent)
  return charEdgeClass(start ? Array.head(chars) : Array.last(chars))
}

const sameEmphasis = (left: Node<any, any>, right: Node<any, any>): boolean => {
  const firstMarks = left.marks.filter(isEmphasisMark)
  const secondMarks = right.marks.filter(isEmphasisMark)
  return firstMarks.length === secondMarks.length && firstMarks.every((mark) => mark.isInSet(secondMarks))
}

interface InlineTextEdges {
  readonly starts: ReadonlyArray<boolean>
  readonly ends: ReadonlyArray<boolean>
}

const inlineTextEdges = (parent: Node<any, any>): InlineTextEdges => {
  const starts = parent.content.content.map(() => false)
  const ends = parent.content.content.map(() => false)
  // oxlint-disable-next-line effect/imperative-loops
  for (let index = 1; index < parent.childCount; index++) {
    const left = parent.childUnsafe(index - 1)
    const right = parent.childUnsafe(index)
    if (sameEmphasis(left, right)) continue
    const closing = left.marks.filter((mark) => !mark.isInSet(right.marks))
    const opening = right.marks.filter((mark) => !mark.isInSet(left.marks))
    const leftEdge = nodeEdgeClass(left, false, right)
    const rightEdge = nodeEdgeClass(right, true, left)
    if (
      leftEdge === "word" &&
      rightEdge === "punct" &&
      Array.isReadonlyArrayEmpty(closing) &&
      opening.some(isEmphasisMark) &&
      !opening.some(isLinkMark)
    )
      ends[index - 1] = true
    if (
      leftEdge === "punct" &&
      rightEdge === "word" &&
      Array.isReadonlyArrayEmpty(opening) &&
      closing.some(isEmphasisMark)
    )
      starts[index] = true
  }
  return { starts, ends }
}

const sameMarks = (left: Node<any, any>, right: Node<any, any>): boolean =>
  left.marks.length === right.marks.length && left.marks.every((mark) => mark.isInSet(right.marks))

const needsUniversalInline = (parent: Node<any, any>): boolean => {
  // oxlint-disable-next-line effect/imperative-loops
  for (let index = 1; index < parent.childCount; index++) {
    const left = parent.childUnsafe(index - 1)
    const right = parent.childUnsafe(index)
    const leftEdge = nodeEdgeClass(left, false, right)
    const rightEdge = nodeEdgeClass(right, true, left)
    if (
      (left.marks.some(isEmphasisMark) || right.marks.some(isEmphasisMark)) &&
      !sameMarks(left, right) &&
      leftEdge !== "space" &&
      rightEdge !== "space" &&
      (leftEdge === "punct" || (rightEdge === "punct" && right.marks.some((mark) => !mark.isInSet(left.marks))))
    )
      return true
  }
  return false
}

const groupInlineText = <Sc extends AnySchema>(parent: Node<Sc, any>): Node<Sc, any> => {
  const children: Array<Node<Sc, any>> = []
  parent.forEach((child) => {
    const previous = children[children.length - 1]
    if (previous && previous.isTextNode() && child.isTextNode() && Mark.sameSet(previous.marks, child.marks)) {
      children[children.length - 1] = previous.withText(previous.text + child.text)
    } else children.push(child)
  })
  return children.length === parent.childCount ? parent : parent.type.createUnsafe(parent.attrs, children, parent.marks)
}

// Parsers read a reference to one of these as U+FFFD, so it is written as it is.
const unreferenceable = /[^\P{Cc}\t\n\f\r]|\p{Cs}|\p{Noncharacter_Code_Point}/u

const numericEntity = (char: string): string => (unreferenceable.test(char) ? char : `&#${char.codePointAt(0) ?? 0};`)

const encodeEntities = (text: string): string => globalThis.Array.from(text, numericEntity).join("")

const lineEnding = /\r\n?|\n/g

// Titles and info strings read escapes and references, so those are escaped.
const escapeAttribute = (text: string): string => text.replace(/\\|&(?=#?[A-Za-z0-9]+;)/g, "\\$&")

// A link's or image's title: an unescaped quote or a blank line would end it.
const quotedTitle = (title: string): string =>
  ` "${escapeAttribute(title)
    .replace(/"/g, '\\"')
    .replace(/[\n\r]/g, numericEntity)}"`

// A code block's info string: a line ending would end it, and a fence with a backtick after it isn't one.
const infoString = (info: string): string => escapeAttribute(info).replace(/[\n\r`]/g, numericEntity)

// A code span reads a line ending as a space, and a blank line would end its paragraph.
const codeSpanText = (mark: Mark<any, any>, text: string): string =>
  isCodeMark(mark) ? text.replace(lineEnding, " ") : text

const moveMarkToFront = (
  marks: ReadonlyArray<Mark<any, any>>,
  start: number,
  end: number,
  predicate: (mark: Mark<any, any>) => boolean
): ReadonlyArray<Mark<any, any>> => {
  const index = marks.slice(start, end).findIndex(predicate)
  if (index <= 0) return marks
  const found = start + index
  return marks
    .slice(0, start)
    .concat(marks[found])
    .concat(marks.slice(start, found))
    .concat(marks.slice(found + 1))
}

const keepCodeInnermost = <Sc extends AnySchema>(
  marks: ReadonlyArray<Mark<Sc, any>>,
  inner: Option.Option<Mark<Sc, any>>,
  noEsc: boolean
): ReadonlyArray<Mark<Sc, any>> =>
  noEsc && Option.isSome(inner) ? marks.filter((mark) => !mark.eq(inner.value)).concat(inner.value) : marks

interface BufferedTransition<Sc extends AnySchema> {
  readonly marks: ReadonlyArray<Mark<Sc, any>>
  readonly keep: number
}

const bufferTransition = <Sc extends AnySchema>(
  marks: ReadonlyArray<Mark<Sc, any>>,
  active: ReadonlyArray<Mark<Sc, any>>,
  keep: number,
  len: number,
  leading: string,
  node: Option.Option<Node<Sc, any>>,
  closed: boolean,
  tail: string
): BufferedTransition<Sc> => {
  const previousEdge = closed ? "space" : charEdgeClass(Array.last(globalThis.Array.from(tail)))
  const nextEdge = Option.map(node, (value) => nodeEdgeClass(value, true))
  if (
    leading ||
    previousEdge !== "word" ||
    !Option.contains(nextEdge, "punct") ||
    keep !== active.length ||
    !marks.slice(keep, len).some(isEmphasisMark)
  )
    return { marks, keep }
  if (marks.slice(keep, len).some(isLinkMark)) return { marks: moveMarkToFront(marks, keep, len, isLinkMark), keep }
  if (Array.isReadonlyArrayEmpty(active)) return { marks, keep }
  return {
    marks: marks.slice(0, len).some(isLinkMark) ? moveMarkToFront(marks, 0, len, isLinkMark) : marks,
    keep: 0
  }
}

function isPlainURL(link: Mark<any, any>, parent: Node<any, any>, index: number): boolean {
  return isPlainLink(link, link.attrs.href, !!link.attrs.title, parent, index)
}

// Whether a link is written as its URL, so it can be an autolink.
function isPlainLink(
  link: Mark<any, any>,
  href: string,
  hasTitle: boolean,
  parent: Node<any, any>,
  index: number
): boolean {
  if (hasTitle || !/^\w+:[^\s<>]*$/.test(href)) return false
  const content = parent.childUnsafe(index)
  if (!content.isTextNode() || content.text != href || content.marks[content.marks.length - 1] != link) return false
  return index == parent.childCount - 1 || !link.isInSet(parent.childUnsafe(index + 1).marks)
}

const fenceFor = (text: string): string => {
  // Make sure the fence is longer than any backtick run inside the block.
  const backticks = text.match(/`{3,}/gm)
  return backticks ? Array.sort(backticks, Order.String).slice(-1)[0] + "`" : "```"
}

const linkDestination = (href: string, title: Option.Option<string>): string =>
  "(" + escapeDestination(href) + Option.match(title, { onNone: () => "", onSome: quotedTitle }) + ")"

// A hard break is written only when something other than hard breaks
// follows it in its textblock.
const writeHardBreak = (
  state: MarkdownSerializerState<any>,
  node: Node<any, any>,
  parent: Node<any, any>,
  index: number
) => {
  const siblings = parent.content.content
  // Stops at the first match without copying the siblings.
  // oxlint-disable-next-line effect/imperative-loops
  for (let sum = index + 1; sum < siblings.length; sum++) {
    if (siblings[sum].type != node.type) {
      state.write("\\\n")
      return
    }
  }
}

// Whether what a node starts with is written as nothing.
const startsEmpty = (node: Node<any, any>): boolean =>
  !node.isLeaf && Option.match(node.firstChild, { onNone: () => true, onSome: startsEmpty })

const renderBulletList = (state: MarkdownSerializerState<any>, node: Node<any, any>, bullet: string) => {
  // Not `-`: `- ---`, an item holding a horizontal rule, is itself a rule.
  const other = bullet == "*" ? "+" : "*"
  // So is `* * *`, three lists that hold nothing.
  const isRule = state.endsWith(bullet + " ") && startsEmpty(node)
  const marker = isRule ? state.listMarker(node, other, bullet) : state.listMarker(node, bullet, other)
  state.renderList(node, "  ", () => marker + " ")
}

const renderOrderedList = (state: MarkdownSerializerState<any>, node: Node<any, any>, start: number) => {
  const delimiter = state.listMarker(node, ".", ")")
  const maxW = String(start + node.childCount - 1).length
  const space = state.repeat(" ", maxW + 2)
  state.renderList(node, space, (index) => {
    const nStr = String(start + index)
    return state.repeat(" ", maxW - nStr.length) + nStr + delimiter + " "
  })
}

/**
 * Serializers for the core roles (see `Role`), which
 * `defaultMarkdownSerializer` falls back on for types it has no entry
 * for by name: a schema whose types play the core roles serializes
 * whatever it names them. A node that plays `Role.link` (such as a note
 * link) is written as a link whose text is its title, or else its
 * `href`, and one that plays `Role.mention` as its label. CommonMark has
 * no tables, so the table roles have no serializer.
 *
 * @since 0.5.0
 * @category serializers
 */
export const defaultRoleSerializers: RoleSerializers = {
  nodes: [
    nodeRole(Role.paragraph, (state, node) => {
      state.renderInline(node)
      state.closeBlock(node)
    }),
    nodeRole(Role.heading, (state, node, { level }) => {
      state.write(state.repeat("#", level) + " ")
      state.renderInline(node, false)
      state.closeBlock(node)
    }),
    nodeRole(Role.blockquote, (state, node) => {
      state.wrapBlock("> ", Option.none(), node, () => state.renderContent(node))
    }),
    nodeRole(Role.codeBlock, (state, node, { language }) => {
      const fence = fenceFor(node.textContent)
      state.write(fence + infoString(Option.getOrElse(language, () => "")) + "\n")
      state.text(node.textContent, false)
      state.write("\n")
      state.write(fence)
      state.closeBlock(node)
    }),
    nodeRole(Role.horizontalRule, (state, node) => {
      state.write("---")
      state.closeBlock(node)
    }),
    nodeRole(Role.image, (state, _node, { alt, src, title }) => {
      state.write(
        "![" +
          state.esc(Option.getOrElse(alt, () => "")) +
          "](" +
          escapeDestination(src) +
          Option.match(title, { onNone: () => "", onSome: quotedTitle }) +
          ")"
      )
    }),
    nodeRole(Role.hardBreak, (state, node, _view, parent, index) => {
      writeHardBreak(state, node, parent, index)
    }),
    nodeRole(Role.bulletList, (state, node) => {
      renderBulletList(state, node, "*")
    }),
    nodeRole(Role.orderedList, (state, node, { start }) => {
      renderOrderedList(state, node, start)
    }),
    nodeRole(Role.listItem, (state, node) => {
      state.renderContent(node)
    }),
    nodeRole(Role.mention, (state, _node, { label }) => {
      state.text(label)
    }),
    nodeRole(Role.link, (state, _node, { href, title }) => {
      state.write("[" + state.esc(Option.getOrElse(title, () => href)) + "]" + linkDestination(href, Option.none()))
    })
  ],
  marks: [
    markRole(Role.emphasis, {
      open: (state, _view, mark, parent, index) => state.emphasisDelimiter(mark, true, parent, index, 1),
      close: (state, _view, mark, parent, index) => state.emphasisDelimiter(mark, false, parent, index, 1),
      mixable: true,
      expelEnclosingWhitespace: true
    }),
    markRole(Role.strong, {
      open: (state, _view, mark, parent, index) => state.emphasisDelimiter(mark, true, parent, index, 2),
      close: (state, _view, mark, parent, index) => state.emphasisDelimiter(mark, false, parent, index, 2),
      mixable: true,
      expelEnclosingWhitespace: true
    }),
    markRole(Role.link, {
      open(state, { href, title }, mark, parent, index) {
        state.inAutolink = !state.inUniversal && isPlainLink(mark, href, Option.isSome(title), parent, index)
        return state.inAutolink ? "<" : "["
      },
      close(state, { href, title }) {
        const { inAutolink } = state
        state.inAutolink = false
        return inAutolink ? ">" : "]" + linkDestination(href, title)
      },
      mixable: true
    }),
    markRole(Role.code, {
      open: (_state, _view, _mark, parent, index) => backticksFor(parent.childUnsafe(index), -1),
      close: (_state, _view, _mark, parent, index) => backticksFor(parent.childUnsafe(index - 1), 1),
      escape: false
    })
  ]
}

/**
 * A serializer for the Markdown schema (or any schema using the same
 * node and mark names).
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { defaultMarkdownParser, defaultMarkdownSerializer } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const source = "# Hello *world*\n\nSome `code`."
 * const doc = Effect.runSync(defaultMarkdownParser.parse(source))
 *
 * // This document round-trips.
 * assert.strictEqual(Effect.runSync(defaultMarkdownSerializer.serialize(doc)), source)
 * ```
 *
 * @since 0.1.0
 * @category serializers
 */
export const defaultMarkdownSerializer: MarkdownSerializer = new MarkdownSerializer(
  {
    blockquote(state, node) {
      state.wrapBlock("> ", Option.none(), node, () => state.renderContent(node))
    },
    code_block(state, node) {
      const fence = fenceFor(node.textContent)

      state.write(fence + infoString(node.attrs.params || "") + "\n")
      state.text(node.textContent, false)
      // Add a newline to the current content before adding closing marker
      state.write("\n")
      state.write(fence)
      state.closeBlock(node)
    },
    heading(state, node) {
      state.write(state.repeat("#", node.attrs.level) + " ")
      state.renderInline(node, false)
      state.escapeClosingSequence()
      state.closeBlock(node)
    },
    horizontal_rule(state, node) {
      state.write(node.attrs.markup || "---")
      state.closeBlock(node)
    },
    bullet_list(state, node) {
      renderBulletList(state, node, node.attrs.bullet || "*")
    },
    ordered_list(state, node) {
      renderOrderedList(state, node, node.attrs.order ?? 1)
    },
    list_item(state, node) {
      state.renderContent(node)
    },
    paragraph(state, node) {
      state.renderInline(node)
      state.closeBlock(node)
    },

    image(state, node) {
      state.write(
        "![" +
          state.esc(node.attrs.alt || "") +
          "](" +
          escapeDestination(node.attrs.src) +
          (node.attrs.title ? quotedTitle(node.attrs.title) : "") +
          ")"
      )
    },
    hard_break(state, node, parent, index) {
      writeHardBreak(state, node, parent, index)
    },
    text(state, node) {
      // Only called for text nodes.
      if (node.isTextNode()) state.text(node.text, !state.inAutolink)
    }
  },
  {
    em: {
      open: (state, mark, parent, index) => state.emphasisDelimiter(mark, true, parent, index, 1),
      close: (state, mark, parent, index) => state.emphasisDelimiter(mark, false, parent, index, 1),
      mixable: true,
      expelEnclosingWhitespace: true
    },
    strong: {
      open: (state, mark, parent, index) => state.emphasisDelimiter(mark, true, parent, index, 2),
      close: (state, mark, parent, index) => state.emphasisDelimiter(mark, false, parent, index, 2),
      mixable: true,
      expelEnclosingWhitespace: true
    },
    link: {
      open(state, mark, parent, index) {
        state.inAutolink = !state.inUniversal && isPlainURL(mark, parent, index)
        return state.inAutolink ? "<" : "["
      },
      close(state, mark) {
        const { inAutolink } = state
        state.inAutolink = false
        return inAutolink
          ? ">"
          : "](" + escapeDestination(mark.attrs.href) + (mark.attrs.title ? quotedTitle(mark.attrs.title) : "") + ")"
      },
      mixable: true
    },
    code: {
      open(_state, _mark, parent, index) {
        return backticksFor(parent.childUnsafe(index), -1)
      },
      close(_state, _mark, parent, index) {
        return backticksFor(parent.childUnsafe(index - 1), 1)
      },
      escape: false
    }
  },
  { roles: defaultRoleSerializers }
)

// How much of the output `tail` keeps, to see what text was written before.
const TAIL = 16

/**
 * This is an object used to track state and expose methods related to
 * markdown serialization. Instances are passed to node and mark
 * serialization methods.
 *
 * @since 0.1.0
 * @category models
 */
export class MarkdownSerializerState<Sc extends AnySchema = AnySchema> {
  /** @internal */
  delim: string = ""
  // The output is kept as chunks plus its last few characters: reading the
  // end of one growing string flattens it, which made output quadratic.
  private chunks: Array<string> = []
  private tail = ""
  // The marker each list was written with, so an adjacent list of the same
  // type can use another one and stay a separate list.
  private readonly listMarkers = new WeakMap<Node<Sc, any>, string>()

  /** @internal */
  get out(): string {
    const joinText = this.chunks.join("")
    this.chunks = joinText ? [joinText] : []
    return joinText
  }
  set out(value: string) {
    this.chunks = value ? [value] : []
    this.tail = value.slice(-TAIL)
  }

  private append(text: string): void {
    if (!text) return
    this.chunks.push(text)
    this.tail = (this.tail + text).slice(-TAIL)
  }

  /** @internal */
  closed: Option.Option<Node<Sc, any>> = Option.none()
  /** @internal */
  inAutolink: boolean = false
  private emphasisMarkers = new WeakMap<Mark<Sc, any>, string>()
  private openEmphasis: Array<EmphasisEntry<Sc>> = []
  private closedEmphasis: Array<EmphasisEntry<Sc>> = []
  private emphasisRun: Option.Option<EmphasisRun<Sc>> = Option.none()
  private textEdgeStart = false
  private textEdgeEnd = false
  /** @internal */
  inUniversal = false
  private encodeText = false
  /** @internal */
  atBlockStart: boolean = false
  /** @internal */
  inTightList: boolean = false
  private tightItem: Option.Option<Node<Sc, any>> = Option.none()
  // Each `_` delimiter of the block being written: its index in `chunks`, and the text before one that opens.
  private underscores: Array<{ readonly chunk: number; readonly before: Option.Option<string> }> = []

  /** The options passed to the serializer. */
  readonly options: MarkdownSerializerStateOptions

  /** @internal */
  constructor(
    /** @internal */
    readonly nodes: { readonly [node: string]: NodeSerializer<Sc> },
    /** @internal */
    readonly marks: { readonly [mark: string]: MarkSerializerSpec<Sc> },
    options: MarkdownSerializerOptions & MarkdownSerializeOptions
  ) {
    this.options = {
      ...options,
      tightLists: options.tightLists ?? false,
      hardBreakNodeName: options.hardBreakNodeName ?? "hard_break"
    }
  }

  /** @internal */
  flushClose(size: number = 2): void {
    if (Option.isSome(this.closed)) {
      if (!this.atBlank()) this.append("\n")
      if (size > 1) {
        let delimMin = this.delim
        const trim = /\s+$/.exec(delimMin)
        if (trim) delimMin = delimMin.slice(0, delimMin.length - trim[0].length)
        this.append((delimMin + "\n").repeat(size - 1))
      }
      this.closed = Option.none()
    }
  }

  /** @internal */
  getMark(type: MarkType<any, any>): MarkSerializerSpec<Sc> {
    const info = Option.orElse(Option.fromUndefinedOr(this.marks[type.name]), () =>
      Option.map(byRole(this.options.roles?.marks ?? [], type), (entry) => entry.spec)
    )
    if (Option.isSome(info)) return info.value
    if (this.options.strict !== false) {
      throw new MarkdownError({ message: `Mark type \`${type.name}\` not supported by Markdown renderer` })
    }
    return blankMark
  }

  /** @internal */
  isHardBreak(node: Node<any, any>): boolean {
    return node.type.name === this.options.hardBreakNodeName || Role.plays(node, Role.hardBreak)
  }

  /**
   * Render a block, prefixing each line with `delim`, and the first line
   * in `firstDelim` (or `delim`, when it is `None`). `node` should be the node that is closed at the end
   * of the block, and `transform` is a function that renders the content of the
   * block.
   */
  wrapBlock(delim: string, firstDelim: Option.Option<string>, node: Node<Sc, any>, transform: () => void): void {
    const old = this.delim
    this.write(Option.getOrElse(firstDelim, () => delim))
    this.delim += delim
    transform()
    this.delim = old
    this.closeBlock(node)
  }

  /** @internal */
  endsWith(text: string): boolean {
    return this.tail.endsWith(text)
  }

  /** @internal */
  atBlank(): boolean {
    return !this.tail || this.tail[this.tail.length - 1] == "\n"
  }

  /** Ensure the current content ends with a newline. */
  ensureNewLine(): void {
    if (!this.atBlank()) this.append("\n")
  }

  /**
   * Prepare the state for writing output (closing closed paragraphs,
   * adding delimiters, and so on), and then optionally add content
   * (unescaped) to the output.
   */
  write(content?: string): void {
    this.flushClose()
    if (this.delim && this.atBlank()) this.append(this.delim)
    if (content) this.append(content)
  }

  /** Close the block for the given node. */
  closeBlock(node: Node<Sc, any>): void {
    this.closed = Option.some(node)
  }

  /** Add the given text to the document. When escape is not `false`, it will be escaped. */
  text(text: string, escape = true): void {
    const lines = text.split(lineEnding)
    lines.forEach((line, index) => {
      // Text written at the start of a source line (after a hard break, or
      // on a later line of the same text) is read as line-start text.
      const lineStart = this.atBlockStart || this.atBlank()
      this.write()
      // Escape exclamation marks in front of links
      if (!escape && line[0] == "[" && /(^|[^\\])(\\\\)*!$/.test(this.tail)) {
        const last = this.chunks.length - 1
        this.chunks[last] = this.chunks[last].slice(0, -1) + "\\!"
        this.tail = "\\!"
      }
      this.append(
        escape
          ? this.encodeText
            ? encodeEntities(line)
            : this.esc(
                line,
                lineStart,
                this.textEdgeStart && index === 0,
                this.textEdgeEnd && index === lines.length - 1
              )
          : line
      )
      if (index != lines.length - 1) this.append("\n")
    })
  }

  /**
   * Render the given node as a block. In strict mode, throws a
   * `MarkdownError` for node types without a serializer.
   */
  render(node: Node<Sc, any>, parent: Node<Sc, any>, index: number): void {
    const serializer = Option.orElse(Option.fromUndefinedOr(this.nodes[node.type.name]), () =>
      Option.map(byRole(this.options.roles?.nodes ?? [], node.type), (entry) => entry.serialize)
    )
    if (Option.isSome(serializer)) {
      serializer.value(this, node, parent, index)
    } else {
      if (this.options.strict !== false) {
        throw new MarkdownError({ message: "Token type `" + node.type.name + "` not supported by Markdown renderer" })
      } else if (!node.type.isLeaf) {
        if (node.type.inlineContent) this.renderInline(node)
        else this.renderContent(node)
        if (node.isBlock) this.closeBlock(node)
      }
    }
  }

  /** Render the contents of `parent` as block nodes. */
  renderContent(parent: Node<Sc, any>): void {
    // A blank line between the blocks of a tight list's item would make the list loose.
    const isTight = Option.contains(this.tightItem, parent)
    parent.forEach((node, _, index) => {
      if (isTight && Option.exists(this.closed, (previous) => canAbut(previous, node))) this.flushClose(1)
      this.render(node, parent, index)
    })
  }

  /** Render the contents of `parent` as inline content. */
  renderInline(parent: Node<Sc, any>, fromBlockStart = true): void {
    this.atBlockStart = fromBlockStart
    const textEdges = inlineTextEdges(parent)
    const previousTextEdgeStart = this.textEdgeStart
    const previousTextEdgeEnd = this.textEdgeEnd
    const previousEmphasisMarkers = this.emphasisMarkers
    const previousOpenEmphasis = this.openEmphasis
    const previousClosedEmphasis = this.closedEmphasis
    const previousEmphasisRun = this.emphasisRun
    const previousInUniversal = this.inUniversal
    const previousEncodeText = this.encodeText
    this.emphasisMarkers = new WeakMap()
    this.openEmphasis = []
    this.closedEmphasis = []
    this.emphasisRun = Option.none()
    this.inUniversal = false
    this.encodeText = false
    const restore = () => {
      this.textEdgeStart = previousTextEdgeStart
      this.textEdgeEnd = previousTextEdgeEnd
      this.emphasisMarkers = previousEmphasisMarkers
      this.openEmphasis = previousOpenEmphasis
      this.closedEmphasis = previousClosedEmphasis
      this.emphasisRun = previousEmphasisRun
      this.inUniversal = previousInUniversal
      this.encodeText = previousEncodeText
    }
    const hasHardBreak = parent.children.some(
      (node) => node.type.name === "hard_break" || nodePlays(node, Role.hardBreak)
    )
    if (!hasHardBreak && needsUniversalInline(parent)) {
      this.inUniversal = true
      this.renderUniversal(groupInlineText(parent))
      restore()
      this.atBlockStart = false
      return
    }
    const previousUnderscores = this.underscores
    this.underscores = []
    const { chunks, closed, inAutolink, tail } = this
    const last = chunks.length - 1
    const lastChunk = chunks[last]
    const active: Array<Mark<Sc, any>> = []
    let trailing = ""
    // Called for each child, then once more with `None` to close the marks still open.
    const progress = (child: Option.Option<Node<Sc, any>>, index: number) => {
      let node = child
      let marks: ReadonlyArray<Mark<Sc, any>> = Option.isSome(node) ? node.value.marks : []

      // Remove marks from `hard_break` that are the last node inside
      // that mark to prevent parser edge cases with new lines just
      // before closing marks.
      if (Option.isSome(node) && this.isHardBreak(node.value)) {
        marks = marks.filter((mark) => {
          if (index + 1 == parent.childCount) return false
          const next = parent.childUnsafe(index + 1)
          return mark.isInSet(next.marks) && (!next.isTextNode() || /\S/.test(next.text))
        })
      }

      const inner = Array.last(marks)
      const noEsc = Option.exists(inner, (mark) => this.getMark(mark.type).escape === false)
      const len = marks.length - (noEsc ? 1 : 0)

      // Try to reorder 'mixable' marks, such as em and strong, which
      // in Markdown may be opened and closed in different order, so
      // that order of the marks for the token matches the order in
      // active. This reorders `marks` while scanning it, so it stays a plain loop.
      // oxlint-disable-next-line effect/imperative-loops
      outer: for (let position = 0; position < len; position++) {
        const mark = marks[position]
        if (!this.getMark(mark.type).mixable) break
        // oxlint-disable-next-line effect/imperative-loops
        for (let innerIndex = 0; innerIndex < active.length; innerIndex++) {
          const other = active[innerIndex]
          if (!this.getMark(other.type).mixable) break
          if (mark.eq(other)) {
            if (position > innerIndex) {
              marks = marks
                .slice(0, innerIndex)
                .concat(mark)
                .concat(marks.slice(innerIndex, position))
                .concat(marks.slice(position + 1, len))
            } else if (innerIndex > position) {
              marks = marks
                .slice(0, position)
                .concat(marks.slice(position + 1, innerIndex))
                .concat(mark)
                .concat(marks.slice(innerIndex, len))
            }
            continue outer
          }
        }
      }

      marks = keepCodeInnermost(marks, inner, noEsc)

      // Find the prefix of the mark set that didn't change
      const shared = Math.min(active.length, len)
      const changed = marks.slice(0, shared).findIndex((mark, position) => !mark.eq(active[position]))
      let keep = changed < 0 ? shared : changed

      let leading = trailing
      trailing = ""
      // If whitespace has to be expelled from the node, adjust
      // leading and trailing accordingly. This runs once the kept
      // prefix of marks is known, so whitespace is only expelled from
      // marks that actually open or close here (prosemirror-markdown
      // 1.13.6 / 1.13.7).
      const text = Option.filter(node, (value) => value.isTextNode())
      if (
        Option.isSome(text) &&
        marks.some((mark) => {
          const info = this.getMark(mark.type)
          return (
            info &&
            info.expelEnclosingWhitespace &&
            !active.some((match, position) => position < keep && match.eq(mark))
          )
        })
      ) {
        const textNode = text.value
        const [_, lead, rest] = textNode.isTextNode() ? (/^(\s*)(.*)$/m.exec(textNode.text) ?? []) : []
        if (lead) {
          leading += lead
          node = rest ? Option.some(textNode.withText(rest)) : Option.none()
          if (Option.isNone(node)) marks = active
        }
      }
      const textAfter = Option.filter(node, (value) => value.isTextNode())
      if (
        Option.isSome(textAfter) &&
        marks.some((mark, position) => {
          const info = this.getMark(mark.type)
          return (
            info && info.expelEnclosingWhitespace && !this.isMarkAhead(parent, index + 1, marks.slice(0, position + 1))
          )
        })
      ) {
        const textNode = textAfter.value
        const [_, rest, trail] = textNode.isTextNode() ? (/^(.*?)(\s*)$/m.exec(textNode.text) ?? []) : []
        if (trail) {
          trailing = trail
          node = rest ? Option.some(textNode.withText(rest)) : Option.none()
          if (Option.isNone(node)) marks = active
        }
      }

      const transition = bufferTransition(
        marks,
        active,
        keep,
        len,
        leading,
        node,
        Option.isSome(this.closed),
        this.tail
      )
      marks = transition.marks
      keep = transition.keep

      // Close the marks that need to be closed
      if (Option.isSome(node) || index == parent.childCount) {
        active
          .splice(keep)
          .reverse()
          .forEach((mark) => this.text(this.markString(mark, false, parent, index), false))
      }

      // Output any previously expelled trailing whitespace outside the marks
      if (leading) this.text(leading)

      // Open the marks that need to be opened
      if (Option.isSome(node)) {
        const rendered = node.value
        marks.slice(active.length, len).forEach((add) => {
          active.push(add)
          this.text(this.markString(add, true, parent, index), false)
          this.atBlockStart = false
        })

        this.renderInlineNode(
          rendered,
          parent,
          index,
          inner,
          noEsc,
          textEdges,
          previousTextEdgeStart,
          previousTextEdgeEnd
        )
        this.atBlockStart = false

        // After the first non-empty text node is rendered, the end of output
        // is no longer at block start.
        //
        // FIXME: If a non-text node writes something to the output for this
        // block, the end of output is also no longer at block start. But how
        // can we detect that?
        if (rendered.isText && rendered.nodeSize > 0) this.atBlockStart = false
      }
    }
    parent.forEach((child, _offset, index) => progress(Option.some(child), index))
    progress(Option.none(), parent.childCount)
    // `chunks` is another array if a node's serializer read the output.
    if (this.chunks === chunks && this.hasUnderscoreInWord()) {
      chunks.splice(Math.max(last, 0), Infinity, ...(last < 0 ? [] : [lastChunk]))
      this.tail = tail
      this.closed = closed
      this.inAutolink = inAutolink
      this.emphasisMarkers = new WeakMap()
      this.closedEmphasis = []
      this.emphasisRun = Option.none()
      this.atBlockStart = fromBlockStart
      this.inUniversal = true
      this.renderUniversal(groupInlineText(parent))
    }
    this.underscores = previousUnderscores
    restore()
    this.atBlockStart = false
  }

  // `_` beside a letter, unlike `*`, neither opens nor closes emphasis there.
  private hasUnderscoreInWord(): boolean {
    return this.underscores.some(({ before, chunk }) => {
      const beside = Option.match(before, {
        onNone: () =>
          this.chunks
            .slice(chunk, chunk + 4)
            .join("")
            .replace(/^_+/, "")[0],
        onSome: (text) => text.replace(/_+$/, "").at(-1)
      })
      return charEdgeClass(Option.fromUndefinedOr(beside)) === "word"
    })
  }

  private renderInlineNode(
    rendered: Node<Sc, any>,
    parent: Node<Sc, any>,
    index: number,
    inner: Option.Option<Mark<Sc, any>>,
    noEsc: boolean,
    textEdges: InlineTextEdges,
    previousTextEdgeStart: boolean,
    previousTextEdgeEnd: boolean
  ): void {
    this.textEdgeStart = textEdges.starts[index] ?? false
    this.textEdgeEnd = textEdges.ends[index] ?? false
    if (noEsc && Option.isSome(inner) && rendered.isTextNode()) {
      const code = inner.value
      this.text(
        this.markString(code, true, parent, index) +
          codeSpanText(code, rendered.text) +
          this.markString(code, false, parent, index + 1),
        false
      )
    } else {
      this.render(rendered, parent, index)
    }
    this.textEdgeStart = previousTextEdgeStart
    this.textEdgeEnd = previousTextEdgeEnd
  }

  private renderUniversal(parent: Node<Sc, any>): void {
    parent.forEach((node, _offset, index) => {
      // Emphasis around nothing but a line break isn't emphasis.
      const marks = this.isHardBreak(node) ? [] : node.marks
      const ordered = marks
        .filter(isLinkMark)
        .concat(marks.filter((mark) => !isLinkMark(mark) && !isCodeMark(mark)))
        .concat(marks.filter(isCodeMark))
      const inner = Array.last(ordered)
      const noEsc = Option.exists(inner, (mark) => this.getMark(mark.type).escape === false)
      const len = ordered.length - (noEsc ? 1 : 0)
      ordered.slice(0, len).forEach((mark) => {
        this.text(this.markString(mark, true, parent, index), false)
        this.atBlockStart = false
      })
      const previousEncodeText = this.encodeText
      this.encodeText = true
      if (noEsc && Option.isSome(inner) && node.isTextNode()) {
        this.text(
          this.markString(inner.value, true, parent, index) +
            codeSpanText(inner.value, node.text) +
            this.markString(inner.value, false, parent, index + 1),
          false
        )
      } else {
        this.render(node, parent, index)
      }
      this.encodeText = previousEncodeText
      ordered
        .slice(0, len)
        .reverse()
        .forEach((mark) => this.text(this.markString(mark, false, parent, index + 1), false))
      this.atBlockStart = false
    })
  }

  /**
   * Render a node's content as a list. `delim` should be the extra
   * indentation added to all lines except the first in an item,
   * `firstDelim` is a function going from an item index to a delimiter
   * for the first line of the item.
   */
  renderList(node: Node<Sc, any>, delim: string, firstDelim: (index: number) => string): void {
    if (Option.exists(this.closed, (closed) => closed.type == node.type)) this.flushClose(3)
    else if (this.inTightList) this.flushClose(1)

    const attrs: Attrs = node.attrs
    const isTight = typeof attrs.tight != "undefined" ? attrs.tight : this.options.tightLists
    const prevTight = this.inTightList
    this.inTightList = isTight
    node.forEach((child, _, index) => {
      if (index && isTight) this.flushClose(1)
      this.tightItem = isTight ? Option.some(child) : Option.none()
      this.wrapBlock(delim, Option.some(firstDelim(index)), node, () => this.render(child, node, index))
    })
    this.inTightList = prevTight
  }

  /**
   * The marker to write `node`, a list, with: `preferred`, unless the list
   * right before it has the same type and was written with that marker, in
   * which case `alternative`. Two adjacent lists with the same marker would
   * read back as one list.
   */
  listMarker(node: Node<Sc, any>, preferred: string, alternative: string): string {
    const previous = Option.flatMap(
      Option.filter(this.closed, (closed) => closed.type == node.type),
      (closed) => Option.fromUndefinedOr(this.listMarkers.get(closed))
    )
    const marker = Option.contains(previous, preferred) ? alternative : preferred
    this.listMarkers.set(node, marker)
    return marker
  }

  /**
   * Escape the given string so that it can safely appear in Markdown
   * content. If `startOfLine` is true, also escape characters that have
   * special meaning only at the start of the line.
   */
  esc(str: string, startOfLine = false, entityStart = false, entityEnd = false): string {
    str = str.replace(/[`*\\~[\]]|_+/g, (message, item) =>
      // Underscores within a word mean nothing.
      message[0] == "_" &&
      !entityStart &&
      !entityEnd &&
      /\w/.test(str[item - 1] ?? "") &&
      /\w/.test(str[item + message.length] ?? "")
        ? message
        : message.replace(/./g, "\\$&")
    )
    // Entity and numeric character references, and autolinks or tags.
    str = str.replace(/&(?=#?[A-Za-z0-9]+;)/g, "\\&").replace(/<(?=[A-Za-z/!?])/g, "\\<")
    if (startOfLine) {
      str = str
        .replace(/^(\+(?=[ \t]|$)|[-*>])/, "\\$&")
        .replace(/^(\s*)(#{1,6})(\s|$)/, "$1\\$2$3")
        .replace(/^(\s*\d{1,9})([.)])(\s|$)/, "$1\\$2$3")
        // Under a line that ends in a hard break, these would make a heading.
        .replace(/^=+[ \t]*$/, "\\$&")
        // Leading whitespace would be stripped, or start an indented code block.
        .replace(/^\s/, numericEntity)
    }
    if (this.options.escapeExtraCharacters) str = str.replace(this.options.escapeExtraCharacters, "\\$&")
    if (entityStart || entityEnd) {
      const chars = globalThis.Array.from(str)
      if (chars.length === 1 && entityStart && entityEnd) return numericEntity(chars[0] ?? "")
      if (entityStart && Array.isArrayNonEmpty(chars)) chars[0] = numericEntity(chars[0] ?? "")
      if (entityEnd && Array.isArrayNonEmpty(chars))
        chars[chars.length - 1] = numericEntity(chars[chars.length - 1] ?? "")
      str = chars.join("")
    }
    return str
  }

  /**
   * Escapes a run of `#` that ends the line, which an ATX heading would
   * otherwise read as its closing sequence.
   *
   * @internal
   */
  escapeClosingSequence(): void {
    if (!this.tail.endsWith("#")) return
    const out = this.out
    const line = out.slice(out.lastIndexOf("\n") + 1)
    const run = /(^#{1,6} |[ \t])(#+)$/.exec(line)
    if (run) this.out = out.slice(0, out.length - run[2].length) + "\\" + run[2]
  }

  /** @internal */
  quote(str: string): string {
    const wrap = str.indexOf('"') == -1 ? '""' : str.indexOf("'") == -1 ? "''" : "()"
    return wrap[0] + str + wrap[1]
  }

  /** Repeat the given string `count` times. */
  repeat(str: string, count: number): string {
    return str.repeat(Math.max(0, Math.ceil(count)))
  }

  /** @internal */
  emphasisDelimiter(mark: Mark<Sc, any>, open: boolean, parent: Node<Sc, any>, index: number, length: number): string {
    const previous = this.emphasisRun
    const nested = nestedEmphasisRun(previous, parent, index, open)
    let marker: string
    if (open) {
      const nestedMarker = nested ? Option.map(previous, (run) => run.marker) : Option.none()
      marker = Option.getOrElse(nestedMarker, () =>
        newEmphasisMarker(
          Option.isSome(this.closed) ? Option.none() : Option.fromUndefinedOr(this.tail[this.tail.length - 1]),
          previousEmphasisOfKind(this.closedEmphasis, mark),
          this.openEmphasis
        )
      )
      this.emphasisMarkers.set(mark, marker)
      this.openEmphasis.push({ mark, marker })
    } else {
      marker = this.closeEmphasis(mark, previous)
    }
    this.emphasisRun = Option.some({ parent, index, open, marker })
    if (marker === "_") {
      this.underscores.push({ chunk: this.chunks.length, before: open ? Option.some(this.tail) : Option.none() })
    }
    return marker.repeat(length)
  }

  private closeEmphasis(mark: Mark<Sc, any>, previous: Option.Option<EmphasisRun<Sc>>): string {
    const marker = Option.getOrElse(
      Option.orElse(Option.fromUndefinedOr(this.emphasisMarkers.get(mark)), () =>
        Option.map(previous, (run) => run.marker)
      ),
      () => "*"
    )
    const index = this.openEmphasis.findIndex((entry) => entry.mark.eq(mark))
    if (index >= 0) {
      const closed = this.openEmphasis[index]
      this.openEmphasis.splice(index, 1)
      if (closed) this.closedEmphasis.push(closed)
    }
    return marker
  }

  /** Get the markdown string for a given opening or closing mark. */
  markString(mark: Mark<Sc, any>, open: boolean, parent: Node<Sc, any>, index: number): string {
    const info = this.getMark(mark.type)
    const value = open ? info.open : info.close
    return Predicate.isString(value) ? value : value(this, mark, parent, index)
  }

  /**
   * Get leading and trailing whitespace from a string. The leading or
   * trailing property of the return object is absent if there is no
   * match.
   */
  getEnclosingWhitespace(text: string): EnclosingWhitespace {
    const leading = /^\s+/.exec(text),
      trailing = /\s+$/.exec(text)
    return { ...(leading && { leading: leading[0] }), ...(trailing && { trailing: trailing[0] }) }
  }

  /** @internal */
  isMarkAhead(parent: Node<Sc, any>, index: number, marks: ReadonlyArray<Mark<Sc, any>>): boolean {
    if (index >= parent.childCount) return false
    const next = parent.childUnsafe(index)
    if (!this.isHardBreak(next)) {
      return next.marks.length >= marks.length && Mark.sameSet(next.marks.slice(0, marks.length), marks)
    }
    return this.isMarkAhead(parent, index + 2, marks)
  }
}
