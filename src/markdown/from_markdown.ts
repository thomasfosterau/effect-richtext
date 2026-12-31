/**
 * Parsing Markdown into documents, with effect-document's CommonMark parser.
 *
 * @since 0.1.0
 */
// Ported from prosemirror-markdown (MIT, Marijn Haverbeke and others)
import * as Ast from "@thomasfosterau/effect-document/Markdown"
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import { attempt } from "../internal/attempt.ts"
import { showJson } from "../internal/json.ts"
import {
  type AnySchema,
  type Attrs,
  type DocumentUrlPolicy,
  isModelError,
  Mark,
  type MarkNames,
  type MarkType,
  type ModelError,
  type Node,
  type NodeNames,
  type NodeType,
  safeUrlPolicy,
  sanitizeUrls
} from "../Model.ts"
import { isMarkdownError, MarkdownError } from "./errors.ts"
import { schema as markdownSchema } from "./schema.ts"

/**
 * A node of the syntax tree that Markdown is parsed to, from
 * `@thomasfosterau/effect-document/Markdown`.
 *
 * @since 0.14.0
 * @category models
 */
export type MarkdownNode = Ast.Node

type NodeOf<K extends MarkdownNode["type"]> = Extract<MarkdownNode, { readonly type: K }>

const maybeMerge = (left: Node<any, any>, right: Node<any, any>): Option.Option<Node<any, any>> =>
  left.isTextNode() && right.isTextNode() && Mark.sameSet(left.marks, right.marks)
    ? Option.some(left.withText(left.text + right.text))
    : Option.none()

/**
 * Adds a syntax tree node to the document being parsed. `parent` is the
 * node that holds it.
 *
 * @since 0.14.0
 * @category models
 */
export type MarkdownHandler<N extends MarkdownNode = MarkdownNode> = (
  state: MarkdownParseState<any>,
  node: N,
  parent: Option.Option<MarkdownNode>
) => void

interface StackEntry {
  readonly type: NodeType<any, any>
  readonly attrs?: Attrs
  readonly content: Array<Node<any, any>>
  marks: ReadonlyArray<Mark<any, any>>
}

/**
 * Object used to track the context of a running parse.
 *
 * @since 0.1.0
 * @category models
 */
export class MarkdownParseState<Sc extends AnySchema = AnySchema> {
  /** @internal */
  readonly stack: Array<StackEntry>

  /** @internal */
  constructor(
    /** The schema being parsed into. */
    readonly schema: Sc,
    /** The Markdown being parsed, which the `span` of a syntax tree node is a part of. */
    readonly source: string,
    /** @internal */
    readonly handlers: Readonly<Record<string, MarkdownHandler<any>>>
  ) {
    this.stack = [{ type: schema.topNodeType, content: [], marks: Mark.none }]
  }

  /** @internal */
  top(): StackEntry {
    return this.stack[this.stack.length - 1]
  }

  /** @internal */
  push(elt: Node<any, any>): void {
    if (this.stack.length) this.top().content.push(elt)
  }

  /**
   * Adds the given text to the current position in the document, using
   * the current marks as styling.
   */
  addText(text: string): void {
    if (!text) return
    const top = this.top(),
      nodes = top.content,
      last = nodes[nodes.length - 1]
    const node = this.schema.textUnsafe(text, top.marks)
    const merged = last ? maybeMerge(last, node) : Option.none()
    if (Option.isSome(merged)) nodes[nodes.length - 1] = merged.value
    else nodes.push(node)
  }

  /** Adds the given mark to the set of active marks. */
  openMark(mark: Mark<Sc, any>): void {
    const top = this.top()
    top.marks = mark.addToSet(top.marks)
  }

  /** Removes the given mark from the set of active marks. */
  closeMark(mark: MarkType<Sc, any>): void {
    const top = this.top()
    top.marks = mark.removeFromSet(top.marks)
  }

  /**
   * Adds syntax tree nodes, each by the rule for its type. Throws a
   * `MarkdownError` for a type without one.
   */
  parseNodes(nodes: ReadonlyArray<MarkdownNode>, parent: Option.Option<MarkdownNode> = Option.none()): void {
    nodes.forEach((node) => {
      const handler = this.handlers[node.type]
      if (!handler) {
        throw new MarkdownError({ message: "Node type `" + node.type + "` not supported by Markdown parser" })
      }
      handler(this, node, parent)
    })
  }

  /** Adds what a syntax tree node holds: its children, or the text of code. */
  parseContent(node: MarkdownNode): void {
    if ("children" in node) this.parseNodes(node.children, Option.some(node))
    else if ("value" in node) this.addText(node.value)
  }

  /**
   * Add a node at the current position. Returns `None` (adding nothing)
   * when the content doesn't fit the node type.
   */
  addNode(
    type: NodeType<Sc, any>,
    attrs?: Attrs,
    content?: ReadonlyArray<Node<Sc, any>>
  ): Option.Option<Node<Sc, any>> {
    const top = this.top()
    const node = type.createAndFillOption(attrs, content, top ? top.marks : [])
    if (Option.isSome(node)) this.push(node.value)
    return node
  }

  /** Wrap subsequent content in a node of the given type. */
  openNode(type: NodeType<Sc, any>, attrs?: Attrs): void {
    this.stack.push(attrs ? { type, attrs, content: [], marks: Mark.none } : { type, content: [], marks: Mark.none })
  }

  /** Close and return the node that is currently on top of the stack. */
  closeNode(): Option.Option<Node<Sc, any>> {
    const info = this.stack.pop()
    if (!info) return Option.none()
    return this.addNode(info.type, info.attrs, info.content)
  }
}

/**
 * How a type of syntax tree node is read into the document. Exactly one
 * of `node`, `block`, `mark` or `ignore` must be set.
 *
 * @since 0.1.0
 * @category models
 */
export interface ParseSpec<Sc extends AnySchema = AnySchema, N extends MarkdownNode = MarkdownNode> {
  /** Becomes a node of this type, without content. */
  readonly node?: NodeNames<Sc>

  /** Becomes a node of this type, around its content. */
  readonly block?: NodeNames<Sc>

  /** Adds a mark of this type to its content. */
  readonly mark?: MarkNames<Sc>

  /** When true, adds only its content: nothing at all for one without children. */
  readonly ignore?: boolean

  /** Attributes for the node or mark. When `getAttrs` is provided, it takes precedence. */
  readonly attrs?: Attrs

  /** Computes the attributes for the node or mark. */
  readonly getAttrs?: (node: N, parent: Option.Option<MarkdownNode>) => Attrs
}

/**
 * How a parser reads each type of syntax tree node: by a `ParseSpec`, or
 * by a function that adds to the document itself.
 *
 * Text (`text`) is read as text unless there is a rule for it, and link
 * reference definitions (`definition`) add nothing. Raw HTML is read only
 * where there is a rule for `html`; without one, tags are text and what is
 * between them is Markdown. `softBreak` is for a line break within text, which has no
 * node of its own; without that rule it is a space.
 *
 * @since 0.14.0
 * @category models
 */
export type ParseRules<Sc extends AnySchema = AnySchema> = {
  readonly [K in MarkdownNode["type"]]?: ParseSpec<Sc, NodeOf<K>> | MarkdownHandler<NodeOf<K>>
} & {
  readonly softBreak?: ParseSpec<Sc, Ast.Text>
}

const noAttrs: Attrs = Object.freeze(Object.create(null))

const specHandler = <Sc extends AnySchema>(schema: Sc, spec: ParseSpec<Sc, any>): MarkdownHandler<any> => {
  const attrs: NonNullable<typeof spec.getAttrs> = (node, parent) =>
    spec.getAttrs ? spec.getAttrs(node, parent) : (spec.attrs ?? noAttrs)
  if (spec.block) {
    // SAFETY: a node type of `schema`, which is `Sc`.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const type = schema.nodeType(spec.block) as NodeType<Sc, any>
    return (state, node, parent) => {
      state.openNode(type, attrs(node, parent))
      state.parseContent(node)
      state.closeNode()
    }
  }
  if (spec.node) {
    // SAFETY: as above.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const type = schema.nodeType(spec.node) as NodeType<Sc, any>
    return (state, node, parent) => state.addNode(type, attrs(node, parent))
  }
  if (spec.mark) {
    const found = Record.get(schema.marks, spec.mark)
    if (Option.isNone(found)) throw new MarkdownError({ message: "Unknown mark type: " + spec.mark })
    // SAFETY: a mark type of `schema`, which is `Sc`.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const type = found.value as MarkType<Sc, any>
    return (state, node, parent) => {
      state.openMark(type.createUnsafe(attrs(node, parent)))
      state.parseContent(node)
      state.closeMark(type)
    }
  }
  if (spec.ignore) {
    return (state, node) => {
      if ("children" in node) state.parseContent(node)
    }
  }
  throw new MarkdownError({ message: "Unrecognized parsing spec " + showJson(spec) })
}

const makeHandlers = <Sc extends AnySchema>(schema: Sc, { softBreak, ...rules }: ParseRules<Sc>) => {
  const breakLine = softBreak ? specHandler(schema, softBreak) : (state: MarkdownParseState<any>) => state.addText(" ")
  const text: MarkdownHandler<Ast.Text> = (state, node, parent) =>
    node.value.split("\n").forEach((line, index) => {
      if (index > 0) breakLine(state, node, parent)
      state.addText(line)
    })
  const given: Readonly<Record<string, ParseSpec<Sc, any> | MarkdownHandler<any>>> = rules
  return {
    text,
    definition: () => {},
    ...Record.map(given, (rule) => (Predicate.isFunction(rule) ? rule : specHandler(schema, rule)))
  }
}

/**
 * A configuration of a Markdown parser. Such a parser reads
 * [CommonMark](http://commonmark.org/), and the extensions turned on in
 * its options, to a syntax tree with
 * [effect-document](https://github.com/thomasfosterau/effect-document), and
 * creates a document from the tree by the rules it is given.
 *
 * @since 0.1.0
 * @category models
 */
export class MarkdownParser<Sc extends AnySchema = AnySchema> {
  /** @internal */
  readonly handlers: Readonly<Record<string, MarkdownHandler<any>>>

  /**
   * Create a parser with the given configuration.
   *
   * Throws a `MarkdownError` for invalid parsing specs, and a
   * `ContentError` for unknown node types.
   */
  constructor(
    /** The parser's document schema. */
    readonly schema: Sc,
    /**
     * The rules used to construct this parser. Can be useful to copy and
     * modify to base other parsers on.
     */
    readonly rules: ParseRules<NoInfer<Sc>>,
    /** The dialect to read, and limits on what is read. */
    readonly options: MarkdownParserOptions = {}
  ) {
    this.handlers = makeHandlers(schema, rules)
  }

  /**
   * Parse a string as Markdown, and create a document as prescribed by
   * this parser's rules.
   *
   * Fails with a `MarkdownError` when there is no rule for a node of the
   * syntax tree or the text is beyond one of the parser's limits, and
   * with a `ModelError` when a rule produces invalid attributes.
   */
  parse(text: string): Effect.Effect<Node<Sc>, MarkdownError | ModelError> {
    return attempt(
      () => this.parseUnsafe(text),
      (input): input is MarkdownError | ModelError => isMarkdownError(input) || isModelError(input)
    )
  }

  /** Like `parse`, but throws a `MarkdownError` or `ModelError` on failure. */
  parseUnsafe(text: string): Node<Sc> {
    const {
      extensions,
      html = this.rules.html !== undefined,
      maxDepth,
      maxLength,
      urlPolicy = safeUrlPolicy
    } = this.options
    const root = Ast.parse(text, {
      extensions: Option.some({ ...Ast.commonmark, ...extensions }),
      html: Option.some(html),
      maxDepth: Option.fromUndefinedOr(maxDepth),
      maxLength: Option.fromUndefinedOr(maxLength)
    })
    if (Result.isFailure(root)) throw new MarkdownError({ message: root.failure.message })
    const state = new MarkdownParseState(this.schema, text, this.handlers)
    state.parseContent(root.success)
    let doc = state.closeNode()
    // Close every node still open.
    state.stack.slice().forEach(() => (doc = state.closeNode()))
    const result = Option.orElse(doc, () => this.schema.topNodeType.createAndFillOption())
    if (Option.isNone(result)) throw new MarkdownError({ message: "Can't create an empty document for the schema" })
    // `any`, as in `nodeFromJSON`: it is built from this parser's schema, `Sc`.
    const node: any = result.value
    return sanitizeUrls<Node<Sc>>(urlPolicy, node)
  }
}

/**
 * Options for a `MarkdownParser`.
 *
 * @since 0.9.0
 * @category parsing
 */
export interface MarkdownParserOptions {
  /**
   * The extensions to CommonMark to read, each off unless it is `true`.
   *
   * @since 0.14.0
   */
  readonly extensions?: Partial<Ast.Extensions>

  /**
   * Whether tags and comments are raw HTML, for the rule for `html`, rather
   * than text. Defaults to whether the parser has that rule.
   *
   * @since 0.14.0
   */
  readonly html?: boolean

  /**
   * How deep nodes may nest. Defaults to 200.
   *
   * @since 0.14.0
   */
  readonly maxDepth?: number

  /**
   * The longest text to read, in UTF-16 code units. Unlimited by default.
   *
   * @since 0.14.0
   */
  readonly maxLength?: number

  /**
   * The URLs a parsed document may hold in links and images (nodes and
   * marks that play `Role.link` or `Role.image`). Defaults to
   * `safeUrlPolicy`: a link mark it refuses is dropped (its text kept),
   * and a link or image node removed. Pass `unrestrictedUrlPolicy` to keep every URL.
   */
  readonly urlPolicy?: DocumentUrlPolicy
}

// CommonMark's looseness is a list's own: it is tight unless a blank line
// separates its items or their blocks. A list that starts with an empty item
// or another block has no paragraph to show it, and is written as loose.
const isTight = (list: Ast.List): boolean =>
  !list.spread &&
  !list.children.some((item) => item.spread) &&
  Option.exists(Array.head(list.children.flatMap((item) => item.children)), (block) => block.type === "paragraph")

// A URL as CommonMark's HTML has it, for an `href` or `src`: what URLs may
// not hold is percent-encoded, and escapes already there are kept.
const encodeUrl = (url: string): string =>
  url
    .replace(/\p{Surrogate}/gu, "\uFFFD")
    .replace(/%[0-9a-f]{2}|[^%]+|%/gi, (part: string) =>
      part.length === 3 && part[0] === "%" ? part : encodeURI(part)
    )

const titleOf = (node: Ast.Link | Ast.Image) => Option.getOrNull(Option.filter(node.title, (title) => title !== ""))

/** @internal */
export const linkAttrs = (node: Ast.Link): Attrs => ({ href: encodeUrl(node.url), title: titleOf(node) })

/**
 * A parser parsing unextended [CommonMark](http://commonmark.org/),
 * without raw HTML, and producing a document in the Markdown schema.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Effect from "effect/Effect"
 * import { defaultMarkdownParser } from "@thomasfosterau/effect-richtext/Markdown"
 *
 * const doc = Effect.runSync(defaultMarkdownParser.parse("# Hello *world*\n\nSome `code`."))
 * assert.strictEqual(doc.toString(), 'doc(heading("Hello ", em("world")), paragraph("Some ", code("code"), "."))')
 * ```
 *
 * @since 0.1.0
 * @category parsers
 */
export const defaultMarkdownParser: MarkdownParser<typeof markdownSchema> = new MarkdownParser(markdownSchema, {
  blockquote: { block: "blockquote" },
  paragraph: { block: "paragraph" },
  list: (state, list) => {
    const attrs = { tight: isTight(list) }
    if (list.ordered) {
      const order = Option.getOrElse(list.start, () => 1)
      state.openNode(state.schema.nodeType("ordered_list"), { ...attrs, order })
    } else state.openNode(state.schema.nodeType("bullet_list"), attrs)
    state.parseContent(list)
    state.closeNode()
  },
  listItem: { block: "list_item" },
  heading: { block: "heading", getAttrs: ({ depth }) => ({ level: depth }) },
  code: {
    block: "code_block",
    getAttrs: ({ lang, meta }) => ({ params: Array.getSomes([lang, meta]).join(" ") })
  },
  thematicBreak: { node: "horizontal_rule" },
  image: {
    node: "image",
    getAttrs: (node) => ({ src: encodeUrl(node.url), title: titleOf(node), alt: node.alt || null })
  },
  break: { node: "hard_break" },

  emphasis: { mark: "em" },
  strong: { mark: "strong" },
  link: { mark: "link", getAttrs: linkAttrs },
  inlineCode: { mark: "code" }
})
