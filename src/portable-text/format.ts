import * as Array from "effect/Array"
import * as Equal from "effect/Equal"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { type AnySchema, type Attrs, type MarkType, type Node, type NodeType, Role } from "../Model.ts"
import { markPlaying, nodePlaying } from "../model/playing.ts"
import type { AnnotationCodec, ListTarget, NodeTarget, ObjectCodec, PortableTextOptions } from "./options.ts"

/**
 * A node type to make with some attributes, and those that its nodes are recognised by.
 *
 * @internal
 */
export interface Target {
  readonly type: NodeType<any, any>
  readonly attrs: Attrs
  readonly match: Attrs
}

/**
 * @internal
 */
export interface ListFormat {
  readonly name: string
  readonly list: Target
  readonly item: Target
  /** The block field that tells apart formats of one name. */
  readonly checked?: boolean
}

/**
 * What each name in Portable Text stands for in a schema.
 *
 * @internal
 */
export interface Format {
  readonly schema: AnySchema
  readonly styles: Readonly<Record<string, Target>>
  readonly lists: ReadonlyArray<ListFormat>
  readonly decorators: Readonly<Record<string, MarkType<any, any>>>
  readonly annotations: Readonly<Record<string, AnnotationCodec<any>>>
  readonly objects: Readonly<Record<string, ObjectCodec<any>>>
  readonly fallback: NonNullable<PortableTextOptions<any>["fallback"]>
  readonly idAttribute: string
}

const roleTarget = <R extends Role.Any>(
  schema: AnySchema,
  role: R,
  view: Role.ViewOf<R>,
  match?: Attrs
): Option.Option<Target> =>
  Option.map(nodePlaying(schema, role, view), ({ attrs, type }) => ({ type, attrs, match: match ?? attrs }))

const namedTarget = (schema: AnySchema, { attrs = {}, node }: NodeTarget<any>): Target => ({
  type: schema.nodes[node],
  attrs,
  match: attrs
})

const defaultStyles = (schema: AnySchema): Readonly<Record<string, Target>> =>
  Record.getSomes({
    normal: roleTarget(schema, Role.paragraph, {}),
    ...Record.fromEntries(
      Array.range(1, 6).map((level) => [`h${level}`, roleTarget(schema, Role.heading, { level })] as const)
    ),
    blockquote: roleTarget(schema, Role.blockquote, {})
  })

const defaultLists = (schema: AnySchema): ReadonlyArray<ListFormat> => {
  const bullet = roleTarget(schema, Role.bulletList, {})
  // Portable Text doesn't say what number a list starts from.
  const number = roleTarget(schema, Role.orderedList, { start: 1 }, {})
  const item = roleTarget(schema, Role.listItem, {})
  const task = (isChecked: boolean) => roleTarget(schema, Role.taskItem, { isChecked })
  return Array.getSomes([
    Option.all({ name: Option.some("bullet"), list: bullet, item }),
    Option.all({ name: Option.some("number"), list: number, item }),
    Option.all({ name: Option.some("task"), list: bullet, item: task(true), checked: Option.some(true) }),
    Option.all({ name: Option.some("task"), list: bullet, item: task(false), checked: Option.some(false) })
  ])
}

const namedList = (schema: AnySchema, name: string, { item, list }: ListTarget<any>): ListFormat => ({
  name,
  list: namedTarget(schema, list),
  item: namedTarget(schema, item)
})

const defaultDecorators = (schema: AnySchema): Readonly<Record<string, MarkType<any, any>>> =>
  Record.map(
    Record.getSomes({
      strong: markPlaying(schema, Role.strong, {}),
      em: markPlaying(schema, Role.emphasis, {}),
      code: markPlaying(schema, Role.code, {}),
      "strike-through": markPlaying(schema, Role.strikethrough, {})
    }),
    ({ type }) => type
  )

const text = (value: unknown): Option.Option<string> => Option.liftPredicate(value, Predicate.isString)
const orEmpty = (key: string, value: Option.Option<string>): Readonly<Record<string, string>> =>
  Record.getSomes({ [key]: value })

const defaultAnnotations = (schema: AnySchema): Readonly<Record<string, AnnotationCodec<any>>> =>
  Option.match(markPlaying(schema, Role.link, { href: "", title: Option.none() }), {
    onNone: () => ({}),
    onSome: ({ type }) => ({
      link: {
        mark: type.name,
        toAttrs: ({ href, title }, fail) =>
          Predicate.isString(href)
            ? Option.match(markPlaying(schema, Role.link, { href, title: text(title) }), {
                onNone: () => ({}),
                onSome: ({ attrs }) => attrs
              })
            : fail("Expected a link to have an href"),
        fromAttrs: (attrs) =>
          Option.match(Role.get(type.createUnsafe(attrs), Role.link), {
            onNone: () => ({}),
            onSome: ({ href, title }) => ({ href, ...orEmpty("title", title) })
          })
      }
    })
  })

const defaultObject = <R extends Role.Any>(
  schema: AnySchema,
  role: R,
  empty: Role.ViewOf<R>,
  read: (
    object: Readonly<Record<string, unknown>>,
    fail: (message: string) => never
  ) => { readonly view: Role.ViewOf<R>; readonly text?: string },
  write: (view: Role.ViewOf<R>, node: Node<any, any>) => Readonly<Record<string, unknown>>
): Option.Option<ObjectCodec<any>> =>
  Option.map(nodePlaying(schema, role, empty), ({ type }) => ({
    node: type.name,
    decode: (object, state) => {
      const { text: content, view } = read(object, state.fail)
      return state.node(
        Option.match(nodePlaying(schema, role, view), { onNone: () => ({}), onSome: ({ attrs }) => attrs }),
        content ? [schema.textUnsafe(content)] : []
      )
    },
    encode: (node, state) =>
      Option.match(Role.get(node, role), {
        onNone: () => state.fail(`Invalid ${type.name} node`),
        onSome: (view) => write(view, node)
      })
  }))

const defaultObjects = (schema: AnySchema): Readonly<Record<string, ObjectCodec<any>>> =>
  Record.getSomes({
    code: defaultObject(
      schema,
      Role.codeBlock,
      { language: Option.none() },
      ({ code, language }, fail) =>
        Predicate.isString(code)
          ? { view: { language: text(language) }, text: code }
          : fail("Expected a code object to have its code as a string"),
      ({ language }, node) => ({ ...orEmpty("language", language), code: node.textContent })
    ),
    "horizontal-rule": defaultObject(
      schema,
      Role.horizontalRule,
      {},
      () => ({ view: {} }),
      () => ({})
    ),
    image: defaultObject(
      schema,
      Role.image,
      { src: "", alt: Option.none(), title: Option.none() },
      ({ alt, src, title }, fail) =>
        Predicate.isString(src)
          ? { view: { src, alt: text(alt), title: text(title) } }
          : fail("Expected an image to have a src: give the type a codec in `customBlocks` if it holds something else"),
      ({ alt, src, title }) => ({ src, ...orEmpty("alt", alt), ...orEmpty("title", title) })
    )
  })

/**
 * @internal
 */
export const formatFor = (schema: AnySchema, options: PortableTextOptions<any>): Format => {
  const lists = options.lists ?? {}
  return {
    schema,
    // In order of precedence when written, so given ones come first.
    styles: {
      ...Record.map(options.styles ?? {}, (target) => namedTarget(schema, target)),
      ...Record.filter(defaultStyles(schema), (_, name) => !Record.has(options.styles ?? {}, name))
    },
    lists: [
      ...Record.toEntries(lists).map(([name, target]) => namedList(schema, name, target)),
      ...defaultLists(schema).filter(({ name }) => !Record.has(lists, name))
    ],
    decorators: {
      ...defaultDecorators(schema),
      ...Record.map(options.decorators ?? {}, (name: string) => schema.marks[name])
    },
    annotations: { ...defaultAnnotations(schema), ...options.annotations },
    objects: { ...defaultObjects(schema), ...options.customBlocks },
    fallback: options.fallback ?? {},
    idAttribute: options.idAttribute ?? "id"
  }
}

/**
 * Split an array where neighbours differ.
 *
 * @internal
 */
export const runs = <A>(
  items: ReadonlyArray<A>,
  isSame: (a: A, b: A) => boolean
): ReadonlyArray<Array.NonEmptyArray<A>> => (Array.isReadonlyArrayNonEmpty(items) ? Array.groupWith(items, isSame) : [])

const matches = (target: Target, node: Node<any, any>): boolean =>
  node.type === target.type &&
  Record.toEntries(target.match).every(([name, value]) => Equal.equals(node.attrs[name], value))

/**
 * The entry whose target asks most of a node, of those it meets.
 *
 * @internal
 */
export const findTarget = <A>(
  entries: ReadonlyArray<A>,
  checks: (entry: A) => ReadonlyArray<readonly [Target, Node<any, any>]>
): Option.Option<A> =>
  Array.head(
    Array.sortWith(
      entries.filter((entry) => checks(entry).every(([target, node]) => matches(target, node))),
      (entry) => -Array.reduce(checks(entry), 0, (count, [{ match }]) => count + Record.size(match)),
      Order.Number
    )
  )
