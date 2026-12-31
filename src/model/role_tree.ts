import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type { Walk } from "../internal/tree.ts"
import type { Mark } from "./mark.ts"
import type { Node } from "./node.ts"
import { markPlaying, nodePlaying } from "./playing.ts"
import type * as Role from "./role.ts"
import type { AnySchema, Attrs, NodeType } from "./schema.ts"

type Nodes = ReadonlyArray<Node<any, any>>

/**
 * What making nodes by the roles of a schema needs of a handler's state.
 *
 * @internal
 */
export interface MakeState {
  readonly schema: AnySchema
  readonly node: (type: NodeType<any, any>, attrs?: Attrs, content?: Nodes) => Nodes
  readonly fail: (message: string) => never
}

/**
 * Make a node of the type that plays a role. Attributes that a role's
 * view leaves out are in `extra`, and set on the types that have them.
 *
 * @internal
 */
export const withRole = <R extends Role.Any>(
  state: MakeState,
  role: R,
  view: Role.ViewOf<R>,
  content?: (type: NodeType<any, any>) => Nodes,
  extra: Attrs = {}
): Nodes =>
  Option.match(nodePlaying(state.schema, role, view), {
    onNone: () => state.fail(`No node type of the schema plays the role ${role.id}`),
    onSome: ({ attrs, type }) =>
      state.node(
        type,
        { ...attrs, ...Record.filter(extra, (_, name) => Record.has(type.attrs, name)) },
        content?.(type)
      )
  })

/**
 * Make a mark of the type that plays a role.
 *
 * @internal
 */
export const markWithRole = <R extends Role.Any>(state: MakeState, role: R, view: Role.ViewOf<R>): Mark<any, any> =>
  Option.match(markPlaying(state.schema, role, view), {
    onNone: () => state.fail(`No mark type of the schema plays the role ${role.id}`),
    onSome: ({ attrs, type }) => type.createUnsafe(attrs)
  })

/**
 * The entry for the first role a type plays that has one.
 *
 * @internal
 */
export const byRole = <A extends { readonly role: Role.Any }>(
  entries: ReadonlyArray<A>,
  { type }: Node<any, any> | Mark<any, any>
): Option.Option<A> =>
  Array.findFirst(Record.keys(type.roles), (id) => Array.findFirst(entries, (entry) => entry.role.id === id))

/**
 * The language of a code block, and what follows it: `/Markdown`'s code blocks keep the whole info string.
 *
 * @internal
 */
export const codeInfo = (node: Node<any, any>, language: Option.Option<string>) => {
  const info = Predicate.isString(node.attrs.params) ? node.attrs.params.trim() : Option.getOrElse(language, () => "")
  return { lang: /^\S*/.exec(info)?.[0] ?? "", meta: info.replace(/^\S*\s*/, "") }
}

/**
 * Whether a list is tight. Lists without the attribute are, as a list in an editor looks.
 *
 * @internal
 */
export const isTightList = (list: Node<any, any>): boolean => list.attrs.tight !== false

/** An inline node, with the marks not yet written around it. */
interface Inline {
  readonly node: Node<any, any>
  readonly index: number
  readonly marks: ReadonlyArray<Mark<any, any>>
}

/**
 * How `writeInlines` writes nodes and marks.
 *
 * @internal
 */
export interface InlineWriter<A> {
  readonly node: (node: Node<any, any>) => ReadonlyArray<A>
  readonly mark: (mark: Mark<any, any>, children: Array<A>) => A
  /** Whether a mark is written by `node`, and not around it. */
  readonly isOnNode: (mark: Mark<any, any>) => boolean
}

// How many of the nodes from the first have a mark.
const runLength = (items: ReadonlyArray<Inline>, mark: Mark<any, any>): number => {
  const end = items.findIndex(({ marks }) => !mark.isInSet(marks))
  return end < 0 ? items.length : end
}

/**
 * Write a node's children to a tree where marks nest. The mark that
 * reaches furthest goes around the others, so that it is written once.
 *
 * @internal
 */
export const writeInlines = <A>(parent: Node<any, any>, writer: InlineWriter<A>, walk: Walk): Array<A> => {
  const write = (items: ReadonlyArray<Inline>): Array<A> =>
    Array.unfold(items, (rest) =>
      Array.isReadonlyArrayNonEmpty(rest) ? Option.some(writeFirst(rest)) : Option.none()
    ).flat()

  // What the first node, and those that share its outer mark, become; and the nodes left.
  const writeFirst = (
    items: Array.NonEmptyReadonlyArray<Inline>
  ): readonly [ReadonlyArray<A>, ReadonlyArray<Inline>] => {
    const [first] = items
    const runs = first.marks.map((mark) => ({ mark, length: runLength(items, mark) }))
    const [longest] = Array.sortWith(runs, ({ length }) => -length, Order.Number)
    if (!longest) return [walk.at(["content", first.index], () => writer.node(first.node)), items.slice(1)]
    const { length, mark } = longest
    const inner = items
      .slice(0, length)
      .map(({ index, marks, node }) => ({ index, node, marks: mark.removeFromSet(marks) }))
    return [[walk.at(["content", first.index], () => writer.mark(mark, write(inner)))], items.slice(length)]
  }

  return write(
    parent.children.map((node, index) => ({
      node,
      index,
      marks: node.marks.filter((mark) => !writer.isOnNode(mark))
    }))
  )
}
