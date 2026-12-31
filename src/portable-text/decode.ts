import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import type { Walk } from "../internal/tree.ts"
import { type Attrs, Fragment, Mark, type Node, type NodeType, Role } from "../Model.ts"
import { nodePlaying } from "../model/playing.ts"
import { knownAttrs } from "../model/tree_codec.ts"
import { type Format, type ListFormat, runs, type Target } from "./format.ts"
import type { PortableTextObject, PortableTextTextBlock } from "./nodes.ts"

type Nodes = ReadonlyArray<Node<any, any>>

const Key = Schema.optional(Schema.String)
const isObject = Schema.is(
  Schema.StructWithRest(Schema.Struct({ _type: Schema.String, _key: Key }), [
    Schema.Record(Schema.String, Schema.Unknown)
  ])
)
const isSpan = Schema.is(
  Schema.Struct({
    _type: Schema.Literal("span"),
    text: Schema.String,
    marks: Schema.optional(Schema.Array(Schema.String))
  })
)
const isBlockLike = Schema.is(
  Schema.Struct({
    _type: Schema.Literal("block"),
    style: Schema.optional(Schema.String),
    listItem: Schema.optional(Schema.String),
    level: Schema.optional(Schema.Finite),
    markDefs: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
    children: Schema.Array(Schema.Unknown)
  })
)

// Its children and mark definitions are checked as each is read.
const isTextBlock = (input: unknown): input is PortableTextTextBlock => isBlockLike(input)

/** A block of text, its place among the others, and what its style puts around it. */
interface TextEntry {
  readonly kind: "text"
  readonly index: number
  readonly block: PortableTextTextBlock
  readonly wrapper: Option.Option<Target>
}

type Entry = TextEntry | { readonly kind: "object"; readonly index: number; readonly block: PortableTextObject }

interface ListEntry {
  readonly entry: TextEntry
  readonly format: ListFormat
  readonly level: number
}

const wrapperOf = (entry: Entry): Target | undefined =>
  entry.kind === "text" ? Option.getOrUndefined(entry.wrapper) : undefined
const isListItem = (entry: Entry): entry is TextEntry => entry.kind === "text" && entry.block.listItem !== undefined

/** The attributes for a key, of a type that has somewhere to put it. */
const idAttrs = ({ idAttribute }: Format, type: NodeType<any, any>, key: string | undefined): Attrs =>
  key !== undefined && Record.has(type.attrs, idAttribute) && /^[A-Za-z0-9_-]+$/.test(key) ? { [idAttribute]: key } : {}

const fieldsOf = (object: PortableTextObject): Readonly<Record<string, unknown>> =>
  Record.filter(object, (_, name) => name !== "_type" && name !== "_key")

/**
 * Read Portable Text as the content of a document. Throws a `TreeError`.
 *
 * @internal
 */
export const readBlocks = (input: unknown, format: Format, walk: Walk): Nodes => {
  const { schema } = format
  const fail = (message: string): never => walk.fail(message)

  // Content is as it was written, or doesn't fit: only a node with none gets what its type requires.
  const make = (type: NodeType<any, any>, attrs: Attrs, content: Nodes, marks: ReadonlyArray<Mark<any, any>> = []) =>
    type.createAndFillOption(attrs, content, marks).pipe(
      Option.filter((node) => !Array.isReadonlyArrayNonEmpty(content) || node.content.eq(Fragment.fromArray(content))),
      Option.getOrElse(() => walk.fail(`Content doesn't fit in a ${type.name} node`))
    )

  const readObject = (object: PortableTextObject, fallback: string | undefined): Node<any, any> => {
    const codec = Record.get(format.objects, object._type)
    if (Option.isNone(codec)) {
      return fallback === undefined
        ? walk.fail(`There is no codec for objects of type ${object._type}`)
        : make(schema.nodes[fallback], { value: object }, [])
    }
    const { decode, node: name } = codec.value
    const type = schema.nodes[name]
    const node = (attrs: Attrs = {}, content: Nodes = []) =>
      make(type, { ...knownAttrs(type, attrs, fail), ...idAttrs(format, type, object._key) }, content)
    if (!decode) return node(codec.value.toAttrs?.(fieldsOf(object), fail) ?? fieldsOf(object))
    return decode(object, {
      schema,
      node,
      blocks: (field) => walk.at([field], () => readBlocks(object[field], format, walk)),
      fail
    })
  }

  const readAnnotation = (definition: unknown): readonly [string, Mark<any, any>] => {
    if (!isObject(definition) || definition._key === undefined) {
      return walk.fail("Expected a mark definition with a _type and a _key")
    }
    return Option.match(Record.get(format.annotations, definition._type), {
      onNone: () => walk.fail(`There is no codec for annotations of type ${definition._type}`),
      onSome: ({ mark, toAttrs }) => {
        const type = schema.marks[mark]
        const fields = fieldsOf(definition)
        return [definition._key ?? "", type.createUnsafe(knownAttrs(type, toAttrs?.(fields, fail) ?? fields, fail))]
      }
    })
  }

  const readLine = (text: string, marks: ReadonlyArray<Mark<any, any>>): Nodes =>
    text === "" ? [] : [schema.textUnsafe(text, marks)]

  // A line ending in a span is a hard break.
  const readText = (text: string, marks: ReadonlyArray<Mark<any, any>>): Nodes =>
    Option.match(nodePlaying(schema, Role.hardBreak, {}), {
      onNone: () => readLine(text, marks),
      onSome: ({ attrs, type }) =>
        text
          .split("\n")
          .flatMap((line, index) =>
            index === 0 ? readLine(line, marks) : Array.prepend(readLine(line, marks), make(type, attrs, [], marks))
          )
    })

  const readChildren = ({ children, markDefs }: PortableTextTextBlock): Nodes => {
    const annotations = Record.fromEntries(
      (markDefs ?? []).map((definition, index) => walk.at(["markDefs", index], () => readAnnotation(definition)))
    )
    const readMark = (name: string): Mark<any, any> =>
      Record.get(annotations, name).pipe(
        Option.orElse(() => Option.map(Record.get(format.decorators, name), (type) => type.createUnsafe())),
        Option.getOrElse(() => walk.fail(`${name} is neither a decorator nor the key of a mark definition`))
      )
    return children.flatMap((child, index) =>
      walk.at(["children", index], () => {
        if (isSpan(child)) {
          const marks = (child.marks ?? []).map((name, at) => walk.at(["marks", at], () => readMark(name)))
          return readText(
            child.text,
            Array.reduce(marks, Mark.none, (set, mark) => mark.addToSet(set))
          )
        }
        if (!isObject(child) || child._type === "span") return walk.fail("Expected a span or an inline object")
        return [readObject(child, format.fallback.inline)]
      })
    )
  }

  const styled = (style: string): Target =>
    Option.getOrElse(Record.get(format.styles, style), () => walk.fail(`There is no node type for the style ${style}`))

  const readTextBlock = ({ block, index, wrapper }: TextEntry): Node<any, any> =>
    walk.at([index], () => {
      const { attrs, type } = styled(Option.isSome(wrapper) ? "normal" : (block.style ?? "normal"))
      return make(type, { ...attrs, ...idAttrs(format, type, block._key) }, readChildren(block))
    })

  // An inline object among the blocks, such as an image, is in a paragraph of its own.
  const readBlockObject = (block: PortableTextObject, index: number): Node<any, any> =>
    walk.at([index], () => {
      const node = readObject(block, format.fallback.block)
      if (!node.isInline) return node
      const { attrs, type } = styled("normal")
      return make(type, { ...attrs, ...idAttrs(format, type, block._key) }, [node])
    })

  const listEntry = (entry: TextEntry): ListEntry =>
    walk.at([entry.index], () => {
      const { checked: isChecked, level = 1, listItem } = entry.block
      const found = format.lists.find(
        ({ checked, name }) => name === listItem && (checked === undefined || checked === (isChecked === true))
      )
      return found ? { entry, format: found, level } : walk.fail(`There is no node type for the list ${listItem}`)
    })

  // Each item holds the ones after it that are deeper, whatever levels they skip.
  const readList = (entries: ReadonlyArray<ListEntry>): Nodes => {
    const items = Array.unfold(entries, (rest) =>
      Option.map(Array.head(rest), (first) => {
        const [inner, after] = Array.span(rest.slice(1), ({ level }) => level > first.level)
        return [{ ...first, inner }, after] as const
      })
    )
    return runs(items, (left, right) => left.format.list === right.format.list).map((group) => {
      const { entry, format: listFormat } = group[0]
      const content = group.map((item) => {
        const { attrs, type } = item.format.item
        const block = readTextBlock(item.entry)
        const nested = readList(item.inner)
        const id = Record.has(block.type.attrs, format.idAttribute) ? {} : idAttrs(format, type, item.entry.block._key)
        return walk.at([item.entry.index], () => make(type, { ...attrs, ...id }, [block, ...nested]))
      })
      return walk.at([entry.index], () => make(listFormat.list.type, listFormat.list.attrs, content))
    })
  }

  const readRun = (entries: ReadonlyArray<Entry>): Nodes =>
    runs(entries, (left, right) => isListItem(left) && isListItem(right)).flatMap((group) =>
      isListItem(group[0])
        ? readList(group.filter(isListItem).map(listEntry))
        : group.map((entry) =>
            entry.kind === "text" ? readTextBlock(entry) : readBlockObject(entry.block, entry.index)
          )
    )

  const readEntry = (block: unknown, index: number): Entry => {
    if (isTextBlock(block)) {
      const wrapper = Option.liftPredicate(styled(block.style ?? "normal"), ({ type }) => !type.isTextblock)
      return { kind: "text", index, block, wrapper }
    }
    if (!isObject(block)) return walk.fail("Expected a block with a _type")
    return block._type === "block" ? walk.fail("Invalid block") : { kind: "object", index, block }
  }

  if (!globalThis.Array.isArray(input)) return walk.fail("Expected an array of blocks")
  const entries = input.map((block: unknown, index) => walk.at([index], () => readEntry(block, index)))
  return runs(entries, (left, right) => wrapperOf(left) === wrapperOf(right)).flatMap((group) => {
    const wrapper = wrapperOf(group[0])
    const content = readRun(group)
    return wrapper ? [walk.at([group[0].index], () => make(wrapper.type, wrapper.attrs, content))] : content
  })
}
