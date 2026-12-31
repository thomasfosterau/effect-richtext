/**
 * A `prosemirror-test-builder`-compatible module, built on the compat
 * facades: helpers for building documents in tests, with `<tag>`
 * position markers.
 *
 * Ported from prosemirror-test-builder (MIT, Marijn Haverbeke and others).
 *
 * @since 0.1.0
 */
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { type Attrs, type MarkType, Node, type NodeType, Schema } from "./model.ts"
import { schema as bSchema } from "./schema-basic.ts"
import { addListNodes } from "./schema-list.ts"

type Tags = { [tag: string]: number }

/**
 * A child argument of a builder.
 *
 * @since 0.1.0
 * @category models
 */
export type ChildSpec = string | Node | { flat: ReadonlyArray<Node>; tag: Tags }

const noTag: Tags = Object.create(null)
Reflect.set(Node.prototype, "tag", noTag)

// SAFETY: nodes read `tag` from `Node.prototype` unless a builder gave them their own; leaf builders have none.
const tagOf = (child: Node | { readonly tag: Tags }): Tags => (child as { readonly tag?: Tags }).tag ?? noTag

function flatten(
  schema: Schema,
  children: Array<ChildSpec>,
  transform: (node: Node) => Node
): { nodes: Array<Node>; tag: Tags } {
  const result: Array<Node> = []
  let pos = 0,
    tag = noTag

  children.forEach((child) => {
    if (Predicate.isString(child)) {
      let at = 0,
        out = ""
      Array.from(child.matchAll(/<(\w+)>/g)).forEach((match) => {
        out += child.slice(at, match.index)
        pos += match.index - at
        at = match.index + match[0].length
        if (tag == noTag) tag = Object.create(null)
        tag[match[1]] = pos
      })
      out += child.slice(at)
      pos += child.length - at
      if (out) result.push(transform(schema.text(out)))
    } else {
      const childTag = tagOf(child)
      if (childTag != noTag) {
        if (tag == noTag) tag = Object.create(null)
        Record.toEntries(childTag).forEach(([key, at]) => {
          tag[key] = at + ("flat" in child || child.isText ? 0 : 1) + pos
        })
      }
      if ("flat" in child) {
        child.flat.forEach((flat) => {
          const node = transform(flat)
          pos += node.nodeSize
          result.push(node)
        })
      } else {
        const node = transform(child)
        pos += node.nodeSize
        result.push(node)
      }
    }
  })
  return { nodes: result, tag }
}

function id<T>(item: T): T {
  return item
}

function takeAttrs(attrs: Attrs | null, args: [a?: Attrs | ChildSpec | undefined, ...b: Array<ChildSpec>]) {
  const a0 = args[0]
  if (!args.length || (a0 && (Predicate.isString(a0) || a0 instanceof Node || "flat" in a0))) return attrs

  args.shift()
  // SAFETY: a first argument that isn't a child holds the attributes.
  const given = a0 as Attrs
  if (!attrs) return given
  if (!given) return attrs
  return { ...attrs, ...given }
}

/**
 * A node builder.
 *
 * @since 0.1.0
 * @category models
 */
export type NodeBuilder = (attrsOrFirstChild?: Attrs | ChildSpec, ...children: Array<ChildSpec>) => Node & { tag: Tags }

/**
 * A mark builder.
 *
 * @since 0.1.0
 * @category models
 */
export type MarkBuilder = (attrsOrFirstChild?: Attrs | ChildSpec, ...children: Array<ChildSpec>) => ChildSpec

type Builders<S extends Schema> = {
  schema: S
} & {
  [key in keyof S["nodes"]]: NodeBuilder
} & {
  [key in keyof S["marks"]]: MarkBuilder
} & {
  [name: string]: NodeBuilder | MarkBuilder
}

// Create a builder function for nodes with content.
function block(type: NodeType, attrs: Attrs | null = null): NodeBuilder {
  const result = function (...args: [a?: Attrs | ChildSpec, ...b: Array<ChildSpec>]) {
    const myAttrs = takeAttrs(attrs, args)
    // SAFETY: `takeAttrs` removed the attributes, leaving the children.
    const { nodes, tag } = flatten(type.schema, args as Array<ChildSpec>, id)
    const node = type.create(myAttrs, nodes)
    return tag != noTag ? Object.assign(node, { tag }) : node
  }
  if (type.isLeaf) {
    try {
      Object.assign(result, { flat: [type.create(attrs)] })
    } catch {
      // Types with required attributes can't be created without them.
    }
  }
  // SAFETY: untagged nodes read `tag` from `Node.prototype`.
  return result as NodeBuilder
}

// Create a builder function for marks.
function mark(type: MarkType, attrs: Attrs | null): MarkBuilder {
  return function (...args) {
    const createResult = type.create(takeAttrs(attrs, args))
    // SAFETY: `takeAttrs` removed the attributes, leaving the children.
    const { nodes, tag } = flatten(type.schema, args as Array<ChildSpec>, (node) => {
      const newMarks = createResult.addToSet(node.marks)
      return newMarks.length > node.marks.length ? node.mark(newMarks) : node
    })
    return { flat: nodes, tag }
  }
}

/**
 * Create a set of builder functions for the given schema.
 *
 * @since 0.1.0
 * @category constructors
 */
export function builders<Nodes extends string = any, Marks extends string = any>(
  schema: Schema<Nodes, Marks>,
  names?: { [name: string]: Attrs }
): Builders<Schema<Nodes, Marks>> {
  const result: { [name: string]: unknown } = { schema }
  Record.toEntries(schema.nodes).forEach(([name, type]) => (result[name] = block(type, {})))
  Record.toEntries(schema.marks).forEach(([name, type]) => (result[name] = mark(type, {})))

  if (names) {
    // ProseMirror's for-in copies inherited properties too, so this keeps it.
    // oxlint-disable-next-line effect/imperative-loops
    for (const name in names) {
      const value = names[name],
        typeName = value.nodeType || value.markType || name
      let type
      if ((type = schema.nodes[typeName])) result[name] = block(type, value)
      else if ((type = schema.marks[typeName])) result[name] = mark(type, value)
    }
  }
  // SAFETY: holds `schema`, a builder for each node and mark type, and one for each name.
  return result as Builders<Schema<Nodes, Marks>>
}

/**
 * The test schema: the basic schema plus list nodes.
 *
 * @since 0.1.0
 * @category schemas
 */
export const schema = new Schema({
  nodes: addListNodes(bSchema.spec.nodes, "paragraph block*", "block"),
  marks: bSchema.spec.marks
})

const buildersResult: { [name: string]: any } = builders(schema, {
  p: { nodeType: "paragraph" },
  pre: { nodeType: "code_block" },
  h1: { nodeType: "heading", level: 1 },
  h2: { nodeType: "heading", level: 2 },
  h3: { nodeType: "heading", level: 3 },
  li: { nodeType: "list_item" },
  ul: { nodeType: "bullet_list" },
  ol: { nodeType: "ordered_list" },
  br: { nodeType: "hard_break" },
  img: { nodeType: "image", src: "img.png" },
  hr: { nodeType: "horizontal_rule" },
  a: { markType: "link", href: "foo" }
})

/**
 * Compare two values with their `eq` method.
 *
 * @since 0.1.0
 * @category utils
 */
export function eq<T extends { eq(other: T): boolean }>(left: T, right: T): boolean {
  return left.eq(right)
}

/** @since 0.1.0 */
export const doc: NodeBuilder = buildersResult.doc
const paragraph: NodeBuilder = buildersResult.p
export {
  /** @since 0.1.0 */
  paragraph as p
}
/** @since 0.1.0 */
export const code_block: NodeBuilder = buildersResult.code_block
/** @since 0.1.0 */
export const pre: NodeBuilder = buildersResult.pre
/** @since 0.1.0 */
export const h1: NodeBuilder = buildersResult.h1
/** @since 0.1.0 */
export const h2: NodeBuilder = buildersResult.h2
/** @since 0.1.0 */
export const h3: NodeBuilder = buildersResult.h3
/** @since 0.1.0 */
export const li: NodeBuilder = buildersResult.li
/** @since 0.1.0 */
export const ul: NodeBuilder = buildersResult.ul
/** @since 0.1.0 */
export const ol: NodeBuilder = buildersResult.ol
/** @since 0.1.0 */
export const img: NodeBuilder = buildersResult.img
/** @since 0.1.0 */
export const hr: NodeBuilder = buildersResult.hr
/** @since 0.1.0 */
export const br: NodeBuilder = buildersResult.br
/** @since 0.1.0 */
export const blockquote: NodeBuilder = buildersResult.blockquote
const anchor: MarkBuilder = buildersResult.a
export {
  /** @since 0.1.0 */
  anchor as a
}
/** @since 0.1.0 */
export const em: MarkBuilder = buildersResult.em
/** @since 0.1.0 */
export const strong: MarkBuilder = buildersResult.strong
/** @since 0.1.0 */
export const code: MarkBuilder = buildersResult.code
