import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import type { Walk } from "../internal/tree.ts"
import { type Attrs, type Mark, type Node, Role } from "../Model.ts"
import { findTarget, type Format, type ListFormat, runs } from "./format.ts"
import type { PortableTextBlock, PortableTextObject, PortableTextSpan } from "./nodes.ts"
import type { FieldsCodec } from "./options.ts"

/** A block that has yet to get its key: its id, when it has one, or else one for its place. */
interface Draft {
  readonly id: Option.Option<string>
  readonly block: PortableTextBlock
}

type Piece = PortableTextObject | Pick<PortableTextSpan, "_type" | "text" | "marks">

const isSpan = (piece: Piece): piece is PortableTextSpan => piece._type === "span"

const fieldsFor = (attrs: Attrs, { fromAttrs }: FieldsCodec): Readonly<Record<string, unknown>> =>
  fromAttrs?.(attrs) ?? Record.filter(attrs, Predicate.isNotNullish)

const sameMarks = (left: PortableTextSpan, right: PortableTextSpan): boolean =>
  left.marks?.join("\n") === right.marks?.join("\n")

// Text in a row with the same marks is one span.
const joined = (pieces: ReadonlyArray<Piece>): ReadonlyArray<Piece> =>
  runs(pieces, (left, right) => isSpan(left) && isSpan(right) && sameMarks(left, right)).map(([first, ...rest]) =>
    isSpan(first)
      ? { _type: "span", text: [first, ...rest.filter(isSpan)].map(({ text }) => text).join(""), marks: first.marks }
      : first
  )

// The object with a key, unless it has one, after its type.
const keyed = ({ _type, ...fields }: Piece | PortableTextBlock, _key: string): PortableTextObject =>
  Object.assign({ _type, _key }, fields)

const withKeys = (drafts: ReadonlyArray<Draft>): ReadonlyArray<PortableTextBlock> => {
  const ids = Array.getSomes(drafts.map(({ id }) => id))
  const unused = (key: string): string => (ids.includes(key) ? unused(`${key}_`) : key)
  // An id given to an earlier block too, as by a copy, is that block's.
  const isFirst = (id: string, index: number) => drafts.findIndex((draft) => Option.contains(draft.id, id)) === index
  return drafts.map(({ block, id }, index) =>
    keyed(
      block,
      id.pipe(
        Option.filter((value) => isFirst(value, index)),
        Option.getOrElse(() => unused(`b${index}`))
      )
    )
  )
}

/**
 * Write a node's content as Portable Text. Throws a `TreeError`.
 *
 * @internal
 */
export const writeBlocks = (parent: Node<any, any>, format: Format, walk: Walk): ReadonlyArray<PortableTextBlock> => {
  const eachChild = <A>(node: Node<any, any>, write: (child: Node<any, any>, index: number) => A): ReadonlyArray<A> =>
    node.children.map((child, index) => walk.at(["content", index], () => write(child, index)))

  const idOf = (node: Node<any, any>): Option.Option<string> =>
    Option.liftPredicate(node.attrs[format.idAttribute], Predicate.isString).pipe(Option.filter((id) => id !== ""))

  const objectOf = (node: Node<any, any>): Option.Option<PortableTextObject> => {
    const { block, inline } = format.fallback
    if (node.type.name === block || node.type.name === inline) return Option.some(node.attrs.value)
    return Option.map(
      Array.findFirst(Record.toEntries(format.objects), ([, codec]) => codec.node === node.type.name),
      ([_type, codec]) => ({
        _type,
        ...(codec.encode
          ? codec.encode(node, {
              blocks: (inner) => writeBlocks(inner, format, walk),
              fail: (message) => walk.fail(message)
            })
          : fieldsFor(Record.remove(node.attrs, format.idAttribute), codec))
      })
    )
  }

  const decoratorOf = (mark: Mark<any, any>): Option.Option<string> =>
    Option.map(
      Array.findFirst(Record.toEntries(format.decorators), ([, type]) => type === mark.type),
      ([name]) => name
    )

  const annotationOf = (mark: Mark<any, any>): PortableTextObject =>
    Option.match(
      Array.findFirst(Record.toEntries(format.annotations), ([, codec]) => codec.mark === mark.type.name),
      {
        onNone: () => walk.fail(`There is no decorator or annotation for ${mark.type.name} marks`),
        onSome: ([_type, codec]) => ({ _type, ...fieldsFor(mark.attrs, codec) })
      }
    )

  // A block's text, with an entry in `markDefs` for each distinct mark that isn't a decorator.
  const writeText = (block: Node<any, any>, id: Option.Option<string>) => {
    const prefix = Option.match(id, { onNone: () => "", onSome: (value) => `${value}-` })
    const annotations = Array.dedupeWith(
      block.children
        .filter(({ isText, type }) => isText || Record.has(type.roles, Role.hardBreak.id))
        .flatMap(({ marks }) => marks.filter((mark) => Option.isNone(decoratorOf(mark)))),
      (left, right) => left.eq(right)
    )
    const markKey = (mark: Mark<any, any>): string =>
      Option.getOrElse(decoratorOf(mark), () => `${prefix}m${annotations.findIndex((other) => other.eq(mark))}`)
    const markDefs = annotations.map((mark, index) => keyed(annotationOf(mark), `${prefix}m${index}`))
    const pieces = eachChild(block, (child): Piece => {
      if (child.isText) return { _type: "span", text: child.textContent, marks: child.marks.map(markKey) }
      return Option.getOrElse(objectOf(child), () =>
        Record.has(child.type.roles, Role.hardBreak.id)
          ? { _type: "span", text: "\n", marks: child.marks.map(markKey) }
          : walk.fail(`There is no inline object for ${child.type.name} nodes`)
      )
    })
    const children = Array.match(joined(pieces), {
      onEmpty: (): ReadonlyArray<Piece> => [{ _type: "span", text: "", marks: [] }],
      onNonEmpty: (all) => all
    }).map((piece, index) => keyed(piece, `${prefix}s${index}`))
    return { markDefs, children }
  }

  const styleOf = (node: Node<any, any>): Option.Option<string> =>
    Option.map(
      findTarget(Record.toEntries(format.styles), ([, target]) => [[target, node]]),
      ([style]) => style
    )

  const writeTextBlock = (
    node: Node<any, any>,
    wrapper: Option.Option<string>,
    extra: Readonly<Record<string, unknown>>,
    outerId: Option.Option<string> = Option.none()
  ): Draft => {
    const style = Option.getOrElse(styleOf(node), () => walk.fail(`There is no style for ${node.type.name} nodes`))
    if (Option.isSome(wrapper) && style !== "normal") return walk.fail(`A ${wrapper.value} can't hold a ${style} block`)
    const id = Option.orElse(idOf(node), () => outerId)
    return {
      id,
      block: { _type: "block", style: Option.getOrElse(wrapper, () => style), ...extra, ...writeText(node, id) }
    }
  }

  const listOf = (list: Node<any, any>, item: Node<any, any>): Option.Option<ListFormat> =>
    findTarget(format.lists, (entry) => [
      [entry.list, list],
      [entry.item, item]
    ])

  const isList = (node: Node<any, any>): boolean => format.lists.some(({ list }) => list.type === node.type)

  const writeList = (list: Node<any, any>, wrapper: Option.Option<string>, level: number): ReadonlyArray<Draft> =>
    eachChild(list, (item) => {
      const { checked, name } = Option.getOrElse(listOf(list, item), () =>
        walk.fail(`There is no list for ${item.type.name} nodes in ${list.type.name} nodes`)
      )
      const extra = checked === undefined ? { listItem: name, level } : { listItem: name, level, checked }
      return eachChild(item, (child, index) => {
        if (index === 0 && child.isTextblock && Option.isSome(styleOf(child)))
          return [writeTextBlock(child, wrapper, extra, idOf(item))]
        return index > 0 && isList(child)
          ? writeList(child, wrapper, level + 1)
          : walk.fail("A Portable Text list item can hold only one block of text, then other lists")
      }).flat()
    }).flat()

  // An object that the reader would put in a paragraph of its own.
  const aloneIn = (node: Node<any, any>): Option.Option<PortableTextObject> =>
    node.childCount === 1 && Option.contains(styleOf(node), "normal")
      ? Option.flatMap(node.firstChild, (child) =>
          child.isText ? Option.none() : walk.at(["content", 0], () => objectOf(child))
        )
      : Option.none()

  const objectDraft = (node: Node<any, any>, { _key, ...object }: PortableTextObject): Draft => ({
    id: Option.orElse(idOf(node), () => Option.fromUndefinedOr(_key)),
    block: object
  })

  const writeBlock = (node: Node<any, any>, wrapper: Option.Option<string>): ReadonlyArray<Draft> => {
    if (isList(node)) return writeList(node, wrapper, 1)
    if (Option.isSome(wrapper)) {
      return node.isTextblock
        ? [writeTextBlock(node, wrapper, {})]
        : walk.fail(`A ${wrapper.value} can't hold a ${node.type.name} node`)
    }
    const object = Option.orElse(objectOf(node), () => aloneIn(node))
    if (Option.isSome(object)) return [objectDraft(node, object.value)]
    if (node.isTextblock) return [writeTextBlock(node, wrapper, {})]
    const style = styleOf(node)
    return Option.isSome(style)
      ? eachChild(node, (child) => writeBlock(child, style)).flat()
      : walk.fail(`There is no style or custom block for ${node.type.name} nodes`)
  }

  return withKeys(eachChild(parent, (node) => writeBlock(node, Option.none())).flat())
}
