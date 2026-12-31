// The shared format, after y-prosemirror (MIT, Kevin Jahns): a node is an XML
// element whose attributes are the node's, a run of text nodes is an XML text
// whose formats are the marks. Unlike y-prosemirror, elements carry marks too.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Result from "effect/Result"
import { encodeAny, toBase64 } from "lib0/buffer"
import { equalityDeep } from "lib0/function"
import { digest } from "lib0/hash/sha256"
import { type AnySchema, Fragment, Mark, type Node, type NodeType } from "@thomasfosterau/effect-richtext/Model"
import * as Y from "yjs"
import { YjsError } from "./errors.ts"

export type Element = Y.XmlElement<Record<string, any>>

/** The node last read from, or written to, each element. */
export type Mapping = WeakMap<Y.AbstractType<any>, Node<any>>

/** An element, or a run of adjacent texts, which hold one run of text nodes between them. */
export type SharedChild = Element | Y.XmlHook | Array.NonEmptyReadonlyArray<Y.XmlText>

/** A node other than text, or a run of text nodes. */
export type NodeChild = Node<any> | Array.NonEmptyReadonlyArray<Node<any>>

type Entries = Record<string, unknown>

export const isRun = <C>(child: C): child is Extract<C, ReadonlyArray<any>> => globalThis.Array.isArray(child)

const runs = <A>(items: ReadonlyArray<A>, isText: (item: A) => boolean): ReadonlyArray<A | Array.NonEmptyArray<A>> => {
  const result: Array<A | Array.NonEmptyArray<A>> = []
  let run = Option.none<Array.NonEmptyArray<A>>()
  items.forEach((item) => {
    if (!isText(item)) {
      run = Option.none()
      result.push(item)
    } else if (Option.isSome(run)) {
      run.value.push(item)
    } else {
      const started: Array.NonEmptyArray<A> = [item]
      run = Option.some(started)
      result.push(started)
    }
  })
  return result
}

export const sharedChildren = (type: Y.XmlFragment): ReadonlyArray<SharedChild> =>
  // SAFETY: only texts are gathered into runs.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  runs(type.toArray(), (child) => child instanceof Y.XmlText) as ReadonlyArray<SharedChild>

export const nodeChildren = (node: Node<any>): ReadonlyArray<NodeChild> => runs(node.children, (child) => child.isText)

// -----------------------------------------------------------------------------
// Attributes and marks
// -----------------------------------------------------------------------------

const elementMarkPrefix = "_mark_"

// y-prosemirror's hash, so that both name a mark alike: the SHA-256 digest
// folded into six bytes.
const hashOfJSON = (json: unknown): string => {
  const bytes = digest(encodeAny(json))
  return toBase64(
    bytes.slice(6).reduce(
      (folded, byte, index) => {
        folded[index % 6] ^= byte
        return folded
      },
      bytes.slice(0, 6)
    )
  )
}

const overlapping = /^(.*)--[a-zA-Z0-9+/=]{8}$/

// Marks that may overlap marks of their own type, such as comments, need a
// key for each, or one would replace the other.
const markEntry = (mark: Mark<any>): readonly [string, Entries] => {
  const json = mark.toJSON()
  const { name } = mark.type
  return [mark.type.excludes(mark.type) ? name : `${name}--${hashOfJSON(json)}`, { ...json.attrs }]
}

/** The name of the mark type a format holds a mark of. */
export const markName = (key: string): string => overlapping.exec(key)?.[1] ?? key

export const markEntries = (marks: ReadonlyArray<Mark<any>>): Entries => Record.fromEntries(marks.map(markEntry))

// An attribute left out reads as its default, so only a null default may be.
const defaultsToNull = (type: NodeType<any>, name: string): boolean => {
  const definition: unknown = type.spec.attrs?.[name]
  return Predicate.hasProperty(definition, "default") && definition.default === null
}

/** The attributes of the element that holds a node: the node's own, and its marks. */
export const elementEntries = (node: Node<any>): Entries => {
  const { attrs = {} } = node.copy(Fragment.empty).toJSON()
  return {
    ...Record.filter(attrs, (value, name) => value !== null || !defaultsToNull(node.type, name)),
    ...Record.mapKeys(markEntries(node.marks), (key) => elementMarkPrefix + key)
  }
}

// -----------------------------------------------------------------------------
// Reading
// -----------------------------------------------------------------------------

export interface Reader {
  readonly schema: AnySchema
  readonly mapping: Mapping
  /** Called with content that doesn't fit the schema, which is then left out. */
  readonly onInvalid: (type: Element | Y.XmlText | Y.XmlHook, error: YjsError) => void
  /** Called with a mark the schema doesn't have, or whose attributes it refuses, which is then left out. */
  readonly onInvalidMark: (error: YjsError) => void
}

const messageOf = (error: unknown): string =>
  Predicate.hasProperty(error, "message") ? String(error.message) : String(error)

const readMarks = (reader: Reader, entries: Entries): ReadonlyArray<Mark<any>> => {
  const marks = Array.flatMap(Record.toEntries(entries), ([key, attrs]) =>
    Result.match(
      Result.try(() => reader.schema.markFromJSONUnsafe({ type: markName(key), attrs })),
      {
        onSuccess: (mark) => [mark],
        onFailure: (error) => {
          reader.onInvalidMark(new YjsError({ message: messageOf(error) }))
          return []
        }
      }
    )
  )
  // Peers may have added marks at once that exclude each other.
  return Mark.setFrom(marks).reduce<ReadonlyArray<Mark<any>>>((set, mark) => mark.addToSet(set), Mark.none)
}

const readText = (reader: Reader, text: Y.XmlText): ReadonlyArray<Node<any>> => {
  const delta: ReadonlyArray<{ readonly insert: unknown; readonly attributes?: Entries }> = text.toDelta()
  if (!delta.every((run) => Predicate.isString(run.insert))) {
    reader.onInvalid(text, new YjsError({ message: "A shared text holds something other than text" }))
    return []
  }
  return delta.map((run) => reader.schema.textUnsafe(String(run.insert), readMarks(reader, run.attributes ?? {})))
}

const withContent = (shell: Node<any>, content: Fragment<any>): Option.Option<Node<any>> => {
  if (shell.type.validContent(content)) return Option.some(shell.copy(content))
  // A mark may have been added while the node around it changed type.
  const plain = Fragment.fromArray(content.content.map((child) => child.mark(shell.type.allowedMarks(child.marks))))
  return shell.type.validContent(plain) ? Option.some(shell.copy(plain)) : Option.none()
}

const isMark = (_: unknown, key: string): boolean => key.startsWith(elementMarkPrefix)

const readElement = (reader: Reader, element: Element): Option.Option<Node<any>> => {
  const known = Option.fromUndefinedOr(reader.mapping.get(element))
  if (Option.isSome(known)) return known
  const content = readContent(reader, element)
  const entries: Entries = element.getAttributes()
  const attrs = Record.filter(entries, (value, key) => !isMark(value, key))
  const marks = Record.filter(entries, isMark)
  const node = Result.try(() =>
    reader.schema.nodeFromJSONUnsafe({ type: element.nodeName, attrs }).mark(
      readMarks(
        reader,
        Record.mapKeys(marks, (key) => key.slice(elementMarkPrefix.length))
      )
    )
  ).pipe(
    Result.mapError(messageOf),
    Result.flatMap((shell) =>
      Result.fromOption(withContent(shell, content), () => `Invalid content for node type ${shell.type.name}`)
    )
  )
  if (Result.isFailure(node)) {
    reader.onInvalid(element, new YjsError({ message: node.failure }))
    return Option.none()
  }
  reader.mapping.set(element, node.success)
  return Option.some(node.success)
}

/** Read the nodes a fragment holds, reusing those that `mapping` has. */
export const readContent = (reader: Reader, fragment: Y.XmlFragment): Fragment<any> =>
  Fragment.fromArray(
    Array.flatMap(fragment.toArray(), (child) => {
      if (child instanceof Y.XmlText) return readText(reader, child)
      if (child instanceof Y.XmlElement) return Option.toArray(readElement(reader, child))
      reader.onInvalid(child, new YjsError({ message: "Y.XmlHook is not supported" }))
      return []
    })
  )

// -----------------------------------------------------------------------------
// Writing
// -----------------------------------------------------------------------------

const createText = (nodes: ReadonlyArray<Node<any>>): Y.XmlText => {
  const text = new Y.XmlText()
  text.applyDelta(nodes.map((node) => ({ insert: node.textContent, attributes: markEntries(node.marks) })))
  return text
}

const createElement = (node: Node<any>, mapping: Mapping): Element => {
  const element: Element = new Y.XmlElement(node.type.name)
  Record.toEntries(elementEntries(node)).forEach(([key, value]) => element.setAttribute(key, value))
  element.insert(0, createChildren(nodeChildren(node), mapping))
  mapping.set(element, node)
  return element
}

export const createChildren = (children: ReadonlyArray<NodeChild>, mapping: Mapping): Array<Y.XmlElement | Y.XmlText> =>
  Array.map(children, (child) => (isRun(child) ? createText(child) : createElement(child, mapping)))

// -----------------------------------------------------------------------------
// Comparing
// -----------------------------------------------------------------------------

interface TextRun {
  readonly insert: unknown
  readonly attributes?: Entries
}

// Adjacent texts may split a run that is one text node.
const joinRuns = (delta: ReadonlyArray<TextRun>): ReadonlyArray<TextRun> =>
  delta.reduce<Array<TextRun>>((joined, run) => {
    const last = joined.at(-1)
    if (last && equalityDeep(last.attributes ?? {}, run.attributes ?? {})) {
      joined[joined.length - 1] = { ...last, insert: `${String(last.insert)}${String(run.insert)}` }
    } else joined.push(run)
    return joined
  }, [])

const equalText = (texts: ReadonlyArray<Y.XmlText>, nodes: ReadonlyArray<Node<any>>): boolean => {
  const delta = joinRuns(Array.flatMap(texts, (text): ReadonlyArray<TextRun> => text.toDelta()))
  return (
    delta.length === nodes.length &&
    delta.every(
      (run, index) =>
        run.insert === nodes[index].textContent && equalityDeep(run.attributes ?? {}, markEntries(nodes[index].marks))
    )
  )
}

const equalElement = (element: Element, node: Node<any>, mapping: Mapping): boolean => {
  if (mapping.get(element) === node) return true
  if (element.nodeName !== node.type.name) return false
  if (!equalityDeep(element.getAttributes(), elementEntries(node))) return false
  const shared = sharedChildren(element)
  const nodes = nodeChildren(node)
  return shared.length === nodes.length && shared.every((child, index) => equalChild(child, nodes[index], mapping))
}

/** Whether shared content holds exactly the given nodes. */
export const equalChild = (shared: SharedChild, child: NodeChild, mapping: Mapping): boolean => {
  if (isRun(shared)) return isRun(child) && equalText(shared, child)
  return !isRun(child) && shared instanceof Y.XmlElement && equalElement(shared, child, mapping)
}
