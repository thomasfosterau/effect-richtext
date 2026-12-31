import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as String from "effect/String"
import { type AnySchema, type DOMOutputSpec, DOMSerializer, type Node, Role } from "../Model.ts"
import { Plugin, PluginKey, type Transaction } from "../State.ts"
import type { StepMap } from "../Transform.ts"
import { Decoration, DecorationSet } from "../View.ts"
import type { Highlighter, Token } from "./highlighter.ts"

/**
 * The language of a code block: its `Role.codeBlock` language, or else
 * the first word of a `language` or `params` attribute (the Markdown
 * schema keeps a fence's info string in `params`). `none` for a node
 * that isn't a code block or names no language.
 *
 * @since 0.9.0
 * @category getters
 */
export const languageOf = (node: Node<any, any>): Option.Option<string> => {
  if (!node.isTextblock || !node.type.spec.code) return Option.none()
  return Option.orElse(
    Option.flatMap(Role.get(node, Role.codeBlock), (view) => view.language),
    () =>
      Array.findFirst(["language", "params"], (name) => {
        const value: unknown = node.attrs[name]
        return Predicate.isString(value)
          ? Array.head(String.split(value.trim(), /\s+/)).pipe(Option.filter(String.isNonEmpty))
          : Option.none()
      })
  ).pipe(Option.filter(String.isNonEmpty))
}

/**
 * The tokens of a code block, when it names a language the highlighter
 * knows.
 *
 * @since 0.9.0
 * @category highlighting
 */
export const highlightNode = (node: Node<any, any>, highlighter: Highlighter): Option.Option<ReadonlyArray<Token>> =>
  Option.flatMap(languageOf(node), (language) => highlighter(node.textContent, language))

const blockDecorations = (node: Node<any, any>, pos: number, highlighter: Highlighter): Array<Decoration> =>
  Option.match(highlightNode(node, highlighter), {
    onNone: () => [],
    onSome: (tokens) =>
      Array.map(tokens, (token) =>
        Decoration.inline(pos + 1 + token.from, pos + 1 + token.to, { class: token.className })
      )
  })

/**
 * Decorations highlighting every code block in a document.
 *
 * @since 0.9.0
 * @category highlighting
 */
export const highlightDecorations = (doc: Node<any, any>, highlighter: Highlighter): DecorationSet => {
  const decorations: Array<Decoration> = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    decorations.push(...blockDecorations(node, pos, highlighter))
    return false
  })
  return DecorationSet.create(doc, decorations)
}

// The ranges of the new document that a transaction changed.
const changedRanges = (tr: Transaction<any>): ReadonlyArray<readonly [number, number]> => {
  const ranges: Array<readonly [number, number]> = []
  tr.mapping.maps.forEach((map: StepMap, index: number) => {
    const rest = tr.mapping.slice(index + 1)
    map.forEach((_oldStart: number, _oldEnd: number, newStart: number, newEnd: number) => {
      ranges.push([rest.map(newStart, -1), rest.map(newEnd, 1)])
    })
  })
  return ranges
}

// Map the old decorations, then re-highlight only the code blocks the transaction touched.
const update = (tr: Transaction<any>, set: DecorationSet, highlighter: Highlighter): DecorationSet => {
  const mapped = set.map(tr.mapping, tr.doc)
  const found: Array<readonly [number, Node<any, any>]> = []
  changedRanges(tr).forEach(([from, to]) =>
    tr.doc.nodesBetween(Math.max(0, from), Math.min(tr.doc.content.size, to), (node: Node<any, any>, pos: number) => {
      if (!node.isTextblock) return true
      if (node.type.spec.code) found.push([pos, node])
      return false
    })
  )
  const touched = Array.dedupeWith(found, (left, right) => left[0] === right[0])
  return Array.match(touched, {
    onEmpty: () => mapped,
    onNonEmpty: (blocks) => {
      const stale = Array.flatMap(blocks, ([pos, node]) => mapped.find(pos + 1, pos + node.nodeSize - 1))
      const fresh = Array.flatMap(blocks, ([pos, node]) => blockDecorations(node, pos, highlighter))
      return mapped.remove(stale).add(tr.doc, fresh)
    }
  })
}

/**
 * The plugin key of `codeHighlight`; its state is the highlighting
 * `DecorationSet`.
 *
 * @since 0.9.0
 * @category plugins
 */
export const codeHighlightKey: PluginKey<DecorationSet> = new PluginKey<DecorationSet>("codeHighlight")

/**
 * Highlight code blocks in an editor, as inline decorations with the
 * tokens' classes. An edit re-highlights only the code blocks it
 * touches. Style the classes with `codeHighlightCSS` or your own theme.
 *
 * @since 0.9.0
 * @category plugins
 */
export const codeHighlight = <Sc extends AnySchema = AnySchema>(options: {
  readonly highlighter: Highlighter
}): Plugin<DecorationSet, Sc> =>
  new Plugin<DecorationSet, Sc>({
    key: codeHighlightKey,
    state: {
      init: (_config, state) => highlightDecorations(state.doc, options.highlighter),
      apply: (tr, set) => (tr.docChanged ? update(tr, set, options.highlighter) : set)
    },
    props: {
      decorations: (state) => Option.getOrElse(codeHighlightKey.getState(state), () => DecorationSet.empty)
    }
  })

type DomAttrs = Readonly<Record<string, string>>

const isAttrs = (value: unknown): value is DomAttrs =>
  Predicate.isObject(value) && !globalThis.Array.isArray(value) && !Predicate.hasProperty(value, "nodeType")

const withClass = (attrs: DomAttrs, className: string) => {
  const existing = Array.filter((attrs.class ?? "").split(/\s+/), String.isNonEmpty)
  return { ...attrs, class: Array.join(Array.dedupe([...existing, className]), " ") }
}

const spans = (text: string, tokens: ReadonlyArray<Token>): ReadonlyArray<DOMOutputSpec> => {
  const out: Array<DOMOutputSpec> = []
  const end = tokens.reduce((pos, token) => {
    if (token.from > pos) out.push(text.slice(pos, token.from))
    out.push(["span", { class: token.className }, text.slice(token.from, token.to)])
    return token.to
  }, 0)
  if (end < text.length) out.push(text.slice(end))
  return out
}

// Put the spans in the spec's hole, and the language class on the element holding it.
const fillHole = (
  spec: DOMOutputSpec | 0,
  children: ReadonlyArray<DOMOutputSpec>,
  className: string
): Option.Option<DOMOutputSpec> => {
  if (!globalThis.Array.isArray(spec) || !Predicate.isString(spec[0])) return Option.none()
  const second: unknown = spec[1]
  const attrs: Option.Option<DomAttrs> = isAttrs(second) ? Option.some(second) : Option.none()
  const rest: ReadonlyArray<DOMOutputSpec | 0> = spec.slice(Option.isSome(attrs) ? 2 : 1)
  if (rest.length === 1 && rest[0] === 0) {
    return Option.some([
      spec[0],
      withClass(
        Option.getOrElse(attrs, () => ({})),
        className
      ),
      ...children
    ])
  }
  return Array.findFirst(rest, (child, index) =>
    Option.map(fillHole(child, children, className), (filled): DOMOutputSpec => [
      spec[0],
      ...Option.toArray(attrs),
      ...Array.map(rest, (other, at) => (at === index ? filled : other))
    ])
  )
}

/**
 * A serializer that writes highlighted code blocks: the base
 * serializer's output for the block, with `language-<name>` on the
 * element that holds the code and a span per token inside it. The page
 * needs no script, only styles for the classes. Code blocks in a
 * language the highlighter doesn't know are written as before. Pass it
 * as `toHTML`'s `serializer`.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { codeBlockSpec, highlightSerializer, regexHighlighter, typescript } from "@thomasfosterau/effect-richtext/CodeHighlight"
 * import { makeDocument, toHTML } from "@thomasfosterau/effect-richtext/Html"
 * import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes: { doc: { content: Content.oneOrMore("code_block") }, code_block: codeBlockSpec, text: {} }
 * })
 * const doc = schema.nodes.doc.createUnsafe(undefined, [
 *   schema.nodes.code_block.createUnsafe({ language: "ts" }, schema.textUnsafe("let x = 1"))
 * ])
 * const serializer = highlightSerializer(schema, regexHighlighter([typescript]))
 * assert.strictEqual(
 *   toHTML(doc, { serializer, document: makeDocument() }),
 *   '<pre data-language="ts"><code class="language-ts"><span class="tok-keyword">let</span> x <span class="tok-operator">=</span> <span class="tok-number">1</span></code></pre>'
 * )
 * ```
 *
 * @since 0.9.0
 * @category serialization
 */
export const highlightSerializer = <Sc extends AnySchema>(
  schema: Sc,
  highlighter: Highlighter,
  base: DOMSerializer<Sc> = DOMSerializer.fromSchema(schema)
): DOMSerializer<Sc> => {
  const nodes = { ...base.nodes }
  Record.values(schema.nodes).forEach((type) => {
    const serialize = nodes[type.name]
    if (!type.isTextblock || !type.spec.code || serialize === undefined) return
    nodes[type.name] = (node) => {
      const spec = serialize(node)
      return Option.flatMap(languageOf(node), (language) =>
        Option.flatMap(highlighter(node.textContent, language), (tokens) =>
          fillHole(spec, spans(node.textContent, tokens), `language-${language}`)
        )
      ).pipe(Option.getOrElse(() => spec))
    }
  })
  return new DOMSerializer(nodes, base.marks)
}

/**
 * A light and dark theme for the built-in token classes.
 *
 * @since 0.9.0
 * @category styles
 */
export const codeHighlightCSS: string = `.tok-keyword, .tok-tag { color: #8839ef; }
.tok-string, .tok-regexp { color: #40a02b; }
.tok-comment { color: #7c7f93; font-style: italic; }
.tok-number, .tok-constant { color: #fe640b; }
.tok-function { color: #1e66f5; }
.tok-type { color: #df8e1d; }
.tok-variable, .tok-attribute { color: #d20f39; }
.tok-property { color: #179299; }
.tok-meta { color: #ea76cb; }
.tok-operator, .tok-punctuation { color: #5c5f77; }
@media (prefers-color-scheme: dark) {
  .tok-keyword, .tok-tag { color: #cba6f7; }
  .tok-string, .tok-regexp { color: #a6e3a1; }
  .tok-comment { color: #9399b2; }
  .tok-number, .tok-constant { color: #fab387; }
  .tok-function { color: #89b4fa; }
  .tok-type { color: #f9e2af; }
  .tok-variable, .tok-attribute { color: #f38ba8; }
  .tok-property { color: #94e2d5; }
  .tok-meta { color: #f5c2e7; }
  .tok-operator, .tok-punctuation { color: #bac2de; }
}
`
