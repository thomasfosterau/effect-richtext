/**
 * Stable block ids: an `id` attribute on block nodes that survives
 * edits, so links can target a block inside a document.
 *
 * `withBlockIds` adds the attribute to a schema's block nodes (opt in
 * per schema, or per node type) and renders it as an HTML `id`, so
 * `#block-id` anchors work in rendered documents. `blockIdPlugin` keeps
 * the ids unique while editing: a split block's second half and pasted
 * or duplicated blocks get fresh ids, a joined block keeps the first
 * block's id, and content edits keep it. Outside an editor, `assign`
 * fills in missing and repeated ids, `find` looks a block up and
 * `UniqueBlockIds` makes a document codec reject duplicates.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { assign, find, withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
 * import { DocSchema } from "@thomasfosterau/effect-richtext/Model"
 * import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
 *
 * const schema = DocSchema.makeUnsafe(withBlockIds({ nodes, marks }))
 * const doc = assign(
 *   schema.nodeFromJSONUnsafe({
 *     type: "doc",
 *     content: [{ type: "paragraph", attrs: { id: "intro" }, content: [{ type: "text", text: "Hi" }] }]
 *   })
 * )
 * assert.strictEqual(Option.getOrThrow(find(doc, "intro")).node.textContent, "Hi")
 * ```
 *
 * @since 0.9.0
 */
import * as Array from "effect/Array"
import * as MutableHashMap from "effect/MutableHashMap"
import * as MutableHashSet from "effect/MutableHashSet"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type { NodeSerializer } from "./Markdown.ts"
import type {
  Attrs,
  DOMOutputSpec,
  MarkSpecs,
  Migration,
  Node,
  NodeJSON,
  NodeSpec,
  NodeSpecs,
  SchemaSpec,
  TagParseRule
} from "./Model.ts"
import { Fragment, Slice } from "./Model.ts"
import { type EditorState, Plugin, PluginKey, type Transaction } from "./State.ts"

/**
 * The attribute that holds a block's id, unless an option names another.
 *
 * @since 0.9.0
 * @category constants
 */
export const defaultAttribute = "id"

/**
 * Options shared by the functions of this module.
 *
 * @since 0.9.0
 * @category models
 */
export interface BlockIdOptions {
  /** The attribute that holds the id. Defaults to `"id"`. */
  readonly attribute?: string
  /**
   * Makes a fresh id. Defaults to `generate`: ten random lowercase
   * letters and digits.
   */
  readonly generate?: () => string
}

/**
 * Options for `withBlockIds`.
 *
 * @since 0.9.0
 * @category models
 */
export interface WithBlockIdsOptions {
  /** The attribute that holds the id. Defaults to `"id"`. */
  readonly attribute?: string
  /**
   * The node types that get ids. Defaults to every node type in the
   * `block` group that is not inline.
   */
  readonly types?: ReadonlyArray<string>
}

const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"

/**
 * Make a fresh block id: ten random lowercase letters and digits (about
 * 51 bits), from `crypto.getRandomValues`.
 *
 * @since 0.9.0
 * @category constructors
 */
export const generate = (): string =>
  Array.map(Array.fromIterable(globalThis.crypto.getRandomValues(new Uint8Array(10))), (byte) =>
    alphabet.charAt(byte % alphabet.length)
  ).join("")

const idPattern = /^[A-Za-z0-9_-]+$/

/**
 * The Schema of a block id: letters, digits, `-` and `_`, so an id is
 * a valid HTML `id`, URL fragment and Markdown block marker.
 *
 * @since 0.9.0
 * @category schemas
 */
export const BlockIdString = Schema.String.check(Schema.isPattern(idPattern))

/**
 * A block id: text that `BlockIdString` accepts.
 *
 * @since 0.9.0
 * @category models
 */
export type BlockIdString = typeof BlockIdString.Type

const attributeOf = (options: { readonly attribute?: string }): string => options.attribute ?? defaultAttribute
const freshOf = (options: BlockIdOptions): (() => string) => options.generate ?? generate

// The DOM attribute an id renders to: `id` for the default attribute,
// `data-<attribute>` for another.
const domAttribute = (attribute: string): string => (attribute === defaultAttribute ? "id" : `data-${attribute}`)

const isBlockSpec = (spec: NodeSpec): boolean =>
  spec.inline !== true && Predicate.isString(spec.group) && spec.group.split(" ").includes("block")

// A render spec's second element is its attributes when it is a plain
// object (not a child spec, a hole or a DOM node).
const specAttrs = (spec: ReadonlyArray<unknown>): Option.Option<Attrs> => {
  const second = spec[1]
  return Predicate.isObject(second) && !globalThis.Array.isArray(second) && !Predicate.hasProperty(second, "nodeType")
    ? Option.some(second)
    : Option.none()
}

// Put the id on the outermost element of a render spec.
const addIdToSpec = (spec: DOMOutputSpec, id: string, attribute: string): DOMOutputSpec => {
  if (!globalThis.Array.isArray(spec)) return spec
  const [tag, ...rest] = spec
  const name = domAttribute(attribute)
  return Option.match(specAttrs(spec), {
    onNone: () => [tag, { [name]: id }, ...rest],
    onSome: (attrs) => [tag, { ...attrs, [name]: id }, ...rest.slice(1)]
  })
}

const readId = (dom: HTMLElement, attribute: string): Option.Option<string> =>
  Option.filter(Option.fromNullishOr(dom.getAttribute(domAttribute(attribute))), (value) => idPattern.test(value))

const withIdRule = (rule: TagParseRule, attribute: string): TagParseRule => {
  const { getAttrs, attrs } = rule
  return {
    ...rule,
    getAttrs: (dom: HTMLElement) => {
      const base = getAttrs === undefined ? (attrs ?? {}) : getAttrs(dom)
      if (base === false) return false
      const own: Attrs = base === true ? {} : base
      return { ...own, [attribute]: Option.getOrNull(readId(dom, attribute)) }
    }
  }
}

const idOf = (node: Node<any, any>, attribute: string): Option.Option<string> => {
  const value: unknown = node.attrs[attribute]
  return Predicate.isString(value) ? Option.some(value) : Option.none()
}

const addIdToNodeSpec = (spec: NodeSpec, attribute: string): NodeSpec => {
  const { toDOM, parseDOM } = spec
  const withAttrs: NodeSpec = {
    ...spec,
    attrs: { ...spec.attrs, [attribute]: { schema: Schema.NullOr(BlockIdString), default: null } }
  }
  const rendered: NodeSpec =
    toDOM === undefined
      ? withAttrs
      : {
          ...withAttrs,
          toDOM: (node: Node<any, any>) =>
            Option.match(idOf(node, attribute), {
              onNone: () => toDOM(node),
              onSome: (id) => addIdToSpec(toDOM(node), id, attribute)
            })
        }
  return parseDOM === undefined
    ? rendered
    : { ...rendered, parseDOM: Array.map(parseDOM, (rule) => withIdRule(rule, attribute)) }
}

/**
 * Add a block id attribute (defaulting to `null`) to a schema spec's
 * block node types, or to `options.types`. Rendering puts the id on the
 * node's outermost element (as `id`, or `data-<attribute>` for another
 * attribute name), and parsing reads it back.
 *
 * @since 0.9.0
 * @category constructors
 */
export function withBlockIds<
  const Spec extends { readonly nodes: NodeSpecs; readonly marks?: MarkSpecs },
  const Attribute extends string = typeof defaultAttribute,
  const Types extends string = never
>(
  spec: Spec,
  options?: WithBlockIdsOptions & {
    readonly attribute?: Attribute
    readonly types?: ReadonlyArray<Types>
  }
): WithBlockIds<Spec, Attribute, Types>
export function withBlockIds(spec: SchemaSpec, options: WithBlockIdsOptions = {}): SchemaSpec {
  const attribute = attributeOf(options)
  const specs = spec.nodes
  const chosen = options.types ?? Record.keys(Record.filter<string, NodeSpec>(specs, isBlockSpec))
  return {
    ...spec,
    nodes: Record.map<string, NodeSpec, NodeSpec>(specs, (nodeSpec, name) =>
      chosen.includes(name) ? addIdToNodeSpec(nodeSpec, attribute) : nodeSpec
    )
  }
}

/**
 * The attribute spec {@link withBlockIds} adds.
 *
 * @since 0.9.0
 * @category Schema
 */
export interface BlockIdAttributeSpec {
  readonly schema: Schema.NullOr<typeof BlockIdString>
  readonly default: null
}

type GetsId<Name, Spec, Types extends string> = [Types] extends [never]
  ? Spec extends { readonly inline: true }
    ? false
    : Spec extends { readonly group: infer G extends string }
      ? G extends `${string}block${string}`
        ? true
        : false
      : false
  : Name extends Types
    ? true
    : false

type AddId<Spec, Attribute extends string> = Omit<Spec, "attrs"> & {
  readonly attrs: (Spec extends { readonly attrs: infer A } ? A : unknown) & {
    readonly [K in Attribute]: BlockIdAttributeSpec
  }
}

/**
 * A schema spec after {@link withBlockIds}: the chosen node types carry the id attribute.
 *
 * @since 0.9.0
 * @category Schema
 */
export type WithBlockIds<
  Spec extends { readonly nodes: NodeSpecs },
  Attribute extends string,
  Types extends string
> = Omit<Spec, "nodes"> & {
  readonly nodes: {
    readonly [Name in keyof Spec["nodes"]]: GetsId<Name, Spec["nodes"][Name], Types> extends true
      ? AddId<Spec["nodes"][Name], Attribute>
      : Spec["nodes"][Name]
  }
}

/**
 * Whether a node's type carries the block id attribute.
 *
 * @since 0.9.0
 * @category predicates
 */
export const hasBlockId = (node: Node<any, any>, attribute: string = defaultAttribute): boolean =>
  Record.has(node.type.attrs, attribute)

/**
 * A block found by its id, with its position in the document.
 *
 * @since 0.9.0
 * @category models
 */
export interface FoundBlock {
  readonly node: Node<any, any>
  readonly pos: number
}

/**
 * Find the block with the given id.
 *
 * @since 0.9.0
 * @category getters
 */
export const find = (doc: Node<any, any>, id: string, options: BlockIdOptions = {}): Option.Option<FoundBlock> => {
  const attribute = attributeOf(options)
  let found = Option.none<FoundBlock>()
  doc.descendants((node, pos) => {
    if (Option.isSome(found)) return false
    if (Option.contains(idOf(node, attribute), id)) found = Option.some({ node, pos })
    return true
  })
  return found
}

interface IdentifiedBlock {
  readonly pos: number
  readonly id: Option.Option<string>
}

const blocksOf = (doc: Node<any, any>, attribute: string): ReadonlyArray<IdentifiedBlock> => {
  const blocks: Array<IdentifiedBlock> = []
  doc.descendants((node, pos) => {
    if (hasBlockId(node, attribute)) blocks.push({ pos, id: idOf(node, attribute) })
  })
  return blocks
}

/**
 * Every block id in a document, in document order (repeats included).
 *
 * @since 0.9.0
 * @category getters
 */
export const ids = (doc: Node<any, any>, options: BlockIdOptions = {}): ReadonlyArray<string> =>
  Array.getSomes(Array.map(blocksOf(doc, attributeOf(options)), (block) => block.id))

// The positions of each id's blocks, in document order.
const positionsById = (
  blocks: ReadonlyArray<IdentifiedBlock>
): MutableHashMap.MutableHashMap<string, Array<number>> => {
  const positions = MutableHashMap.empty<string, Array<number>>()
  blocks.forEach(({ id, pos }) =>
    Option.map(id, (value) =>
      Option.match(MutableHashMap.get(positions, value), {
        onNone: () => MutableHashMap.set(positions, value, [pos]),
        onSome: (list) => list.push(pos)
      })
    )
  )
  return positions
}

/**
 * The ids that more than one block of a document carries.
 *
 * @since 0.9.0
 * @category getters
 */
export const duplicates = (doc: Node<any, any>, options: BlockIdOptions = {}): ReadonlyArray<string> =>
  Array.map(
    Array.filter(
      Array.fromIterable(positionsById(blocksOf(doc, attributeOf(options)))),
      ([, positions]) => positions.length > 1
    ),
    ([id]) => id
  )

// Rebuild a fragment, giving each node that carries the attribute the
// id `idFor` returns for it (`Option.none` clears it).
const mapIds = (
  fragment: Fragment<any>,
  attribute: string,
  idFor: (current: Option.Option<string>) => Option.Option<string>
): Fragment<any> => {
  let changed = false
  const children: Array<Node<any, any>> = []
  fragment.forEach((child) => {
    const content = child.isLeaf ? child.content : mapIds(child.content, attribute, idFor)
    let next = content === child.content ? child : child.copy(content)
    if (hasBlockId(child, attribute)) {
      const current = idOf(child, attribute)
      const id = idFor(current)
      if (Option.getOrNull(id) !== Option.getOrNull(current)) {
        const attrs: Attrs = { ...child.attrs, [attribute]: Option.getOrNull(id) }
        next = child.type.createDecodedUnsafe(Option.some(attrs), content, child.marks)
      }
    }
    if (next !== child) changed = true
    children.push(next)
  })
  return changed ? Fragment.fromArray(children) : fragment
}

const withContent = <D extends Node<any, any>>(doc: D, content: Fragment<any>): D =>
  // SAFETY: `copy` keeps the node's type, and so its type parameters.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  content === doc.content ? doc : (doc.copy(content) as D)

/**
 * Give every block that lacks an id, or repeats an id an earlier block
 * carries, a fresh one. Use it for documents made outside an editor
 * (parsed from Markdown, written by an agent, imported).
 *
 * @since 0.9.0
 * @category combinators
 */
export const assign = <D extends Node<any, any>>(doc: D, options: BlockIdOptions = {}): D => {
  const fresh = freshOf(options)
  const seen = MutableHashSet.empty<string>()
  const content = mapIds(doc.content, attributeOf(options), (current) => {
    const id = Option.getOrElse(
      Option.filter(current, (value) => !MutableHashSet.has(seen, value)),
      fresh
    )
    MutableHashSet.add(seen, id)
    return Option.some(id)
  })
  return withContent(doc, content)
}

/**
 * Remove the ids from a slice, so the blocks it inserts get fresh ones.
 *
 * @since 0.9.0
 * @category combinators
 */
export const stripSlice = (slice: Slice<any>, options: BlockIdOptions = {}): Slice<any> => {
  const content = mapIds(slice.content, attributeOf(options), () => Option.none())
  return content === slice.content ? slice : new Slice(content, slice.openStart, slice.openEnd)
}

/**
 * A migration rewrite that gives each node of the listed types without
 * an id a fresh one, for documents stored before the schema had ids
 * (see `Migration.step`).
 *
 * @since 0.9.0
 * @category migrations
 */
export const migrate =
  (types: ReadonlyArray<string>, options: BlockIdOptions = {}): Migration.Rewrite =>
  (node: NodeJSON): NodeJSON => {
    const attribute = attributeOf(options)
    const current: unknown = node.attrs?.[attribute]
    if (!types.includes(node.type) || Predicate.isString(current)) return node
    return { ...node, attrs: { ...node.attrs, [attribute]: freshOf(options)() } }
  }

/**
 * Check a document codec's output for repeated block ids: decoding a
 * document in which two blocks share an id fails.
 *
 * @since 0.9.0
 * @category schemas
 */
export const UniqueBlockIds = <D extends Node<any, any>, I>(
  codec: Schema.Codec<D, I>,
  options: BlockIdOptions = {}
): Schema.Codec<D, I> =>
  codec.check(
    Schema.makeFilter((doc: D) =>
      Array.match(duplicates(doc, options), {
        onEmpty: () => true,
        onNonEmpty: (repeated) => `Duplicate block ids: ${repeated.join(", ")}`
      })
    )
  )

/**
 * The plugin key of `blockIdPlugin`.
 *
 * @since 0.9.0
 * @category plugins
 */
export const blockIdPluginKey = new PluginKey<undefined>("blockId")

// Where each id's old block ended up after the transactions, for blocks
// that survived them.
const ownerPositions = (
  oldDoc: Node<any, any>,
  transactions: ReadonlyArray<Transaction<any>>,
  attribute: string
): MutableHashMap.MutableHashMap<string, number> => {
  const owners = MutableHashMap.empty<string, number>()
  blocksOf(oldDoc, attribute).forEach(({ id, pos }) =>
    Option.map(id, (value) => {
      const mapped = Array.reduce(transactions, Option.some(pos), (at, tr) =>
        Option.flatMap(at, (position) => {
          const result = tr.mapping.mapResult(position, 1)
          return result.deletedAfter ? Option.none() : Option.some(result.pos)
        })
      )
      Option.map(mapped, (position) => {
        if (!MutableHashMap.has(owners, value)) MutableHashMap.set(owners, value, position)
      })
    })
  )
  return owners
}

// Fix the ids after `transactions` took `oldDoc` to `state.doc`: a
// repeated id stays on the block its old block maps to (or, with no old
// block there, on its first block), and every other block that lacks an
// id, or repeats one, gets a fresh one.
const fixIds = (
  transactions: ReadonlyArray<Transaction<any>>,
  oldDoc: Node<any, any>,
  state: EditorState<any, any, any>,
  attribute: string,
  fresh: () => string
): Option.Option<Transaction<any>> => {
  const blocks = blocksOf(state.doc, attribute)
  const positions = positionsById(blocks)
  const repeated = (id: string): ReadonlyArray<number> => Option.getOrElse(MutableHashMap.get(positions, id), () => [])
  const broken = Array.filter(blocks, ({ id }) => Option.isNone(id) || repeated(id.value).length > 1)
  if (Array.isReadonlyArrayEmpty(broken)) return Option.none()
  const owners = ownerPositions(oldDoc, transactions, attribute)
  const keeper = (id: string): number => {
    const at = repeated(id)
    return Option.getOrElse(
      Option.flatMap(MutableHashMap.get(owners, id), (owner) => Array.findFirst(at, (pos) => pos === owner)),
      () => at[0]
    )
  }
  const tr = state.tr
  broken.forEach(({ id, pos }) => {
    if (Option.isNone(id) || keeper(id.value) !== pos) tr.setNodeAttributeUnsafe(pos, attribute, fresh())
  })
  tr.setMeta("addToHistory", false)
  return Option.some(tr)
}

/**
 * A plugin that keeps block ids present and unique while editing:
 *
 * - Editing a block's content keeps its id.
 * - Splitting a block keeps the id on the first half and gives the
 *   second a fresh one.
 * - Joining blocks keeps the first block's id.
 * - Pasted, dropped (unless moved) and duplicated blocks get fresh ids.
 *
 * @since 0.9.0
 * @category plugins
 */
export const blockIdPlugin = (options: BlockIdOptions = {}): Plugin<undefined, any> => {
  const attribute = attributeOf(options)
  const fresh = freshOf(options)
  return new Plugin<undefined, any>({
    key: blockIdPluginKey,
    props: {
      transformPasted(slice, view) {
        const moving = Option.exists(view.dragging, (dragging) => dragging.move)
        return moving ? slice : stripSlice(slice, { attribute })
      }
    },
    appendTransaction(transactions, oldState, newState) {
      if (!transactions.some((tr) => tr.docChanged)) return Option.none()
      return fixIds(transactions, oldState.doc, newState, attribute, fresh)
    }
  })
}

/**
 * The transaction that gives every block of an editor state an id, for
 * documents loaded without them (the plugin only fixes ids after
 * changes). `Option.none` when every block already has a unique id.
 *
 * @since 0.9.0
 * @category combinators
 */
export const assignTransaction = (
  state: EditorState<any, any, any>,
  options: BlockIdOptions = {}
): Option.Option<Transaction<any>> => fixIds([], state.doc, state, attributeOf(options), freshOf(options))

/**
 * The Markdown marker of a block id: `^id` at the end of a paragraph or
 * heading, as Obsidian writes block references.
 *
 * @since 0.9.0
 * @category markdown
 */
export const markdownMarker = (id: string): string => ` ^${id}`

/**
 * Wrap a Markdown serializer's node functions so a paragraph or heading
 * with a block id ends with its `^id` marker. Pass the result to
 * `new MarkdownSerializer(...)`, and read the markers back with
 * `fromMarkdownMarkers`. Ids on other blocks are not written, so those
 * blocks get fresh ids when the Markdown is read back.
 *
 * @since 0.9.0
 * @category markdown
 */
export const markdownNodes = (
  nodes: { readonly [node: string]: NodeSerializer<any> },
  options: BlockIdOptions = {}
): { readonly [node: string]: NodeSerializer<any> } => {
  const attribute = attributeOf(options)
  return Record.map({ ...nodes }, (serialize): NodeSerializer<any> => (state, node, parent, index) => {
    serialize(state, node, parent, index)
    if (!node.isTextblock || node.type.spec.code === true) return
    // The block is closed but its separator not yet written, so the
    // marker lands at the end of its last line.
    Option.map(idOf(node, attribute), (id) => {
      state.out += markdownMarker(id)
    })
  })
}

const markerPattern = /\s\^([A-Za-z0-9_-]+)$/

// The textblock without its trailing `^id` marker, holding the id.
const takeMarker = (block: Node<any, any>, attribute: string): Option.Option<Node<any, any>> =>
  Option.flatMap(
    Option.filter(block.lastChild, (last) => last.isTextNode()),
    (last) =>
      Option.map(Option.fromNullishOr(last.isTextNode() ? markerPattern.exec(last.text) : null), (match) => {
        const children: Array<Node<any, any>> = []
        block.content.forEach((inline, _, index) => {
          if (index < block.childCount - 1) children.push(inline)
        })
        const text = last.isTextNode() ? last.text.slice(0, match.index) : ""
        if (text !== "" && last.isTextNode()) children.push(last.withText(text))
        const attrs: Attrs = { ...block.attrs, [attribute]: match[1] }
        return block.type.createDecodedUnsafe(Option.some(attrs), Fragment.fromArray(children), block.marks)
      })
  )

/**
 * Move `^id` markers at the end of paragraphs and headings into their
 * block id attribute, after parsing Markdown that `markdownNodes`
 * wrote.
 *
 * @since 0.9.0
 * @category markdown
 */
export const fromMarkdownMarkers = <D extends Node<any, any>>(doc: D, options: BlockIdOptions = {}): D => {
  const attribute = attributeOf(options)
  const rewrite = (fragment: Fragment<any>): Fragment<any> => {
    let changed = false
    const children: Array<Node<any, any>> = []
    fragment.forEach((child) => {
      const next =
        child.isTextblock && hasBlockId(child, attribute)
          ? Option.getOrElse(takeMarker(child, attribute), () => child)
          : child.isLeaf
            ? child
            : withContent(child, rewrite(child.content))
      if (next !== child) changed = true
      children.push(next)
    })
    return changed ? Fragment.fromArray(children) : fragment
  }
  return withContent(doc, rewrite(doc.content))
}
