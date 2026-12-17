// A stand-in for prosemirror-flat-list's test/setup-editor and test/markdown
// helpers (MIT, © 2022 ocavue), which its package doesn't publish. The ported
// suites in this directory call it the way the originals call theirs.
import { expect } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import MarkdownIt, { type Token } from "markdown-it"
import { baseKeymap, chainCommands } from "@thomasfosterau/effect-richtext/Commands"
import { createListSpec, listInputRules, listKeymap } from "@thomasfosterau/effect-richtext/FlatList"
import { Content, DocSchema, DOMParser, Node } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import {
  type Command,
  EditorState,
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction
} from "@thomasfosterau/effect-richtext/State"
import { builders, type ChildSpec, tagsOf } from "@thomasfosterau/effect-richtext/TestBuilder"

const listSpec = createListSpec()
// An extra attribute that new list nodes inherit when a list splits.
const marker = { default: "-", splittable: true }

const otherNodes = {
  paragraph: nodes.paragraph,
  blockquote: nodes.blockquote,
  horizontal_rule: nodes.horizontal_rule,
  heading: nodes.heading,
  code_block: nodes.code_block,
  text: nodes.text,
  image: nodes.image,
  hard_break: nodes.hard_break
}

export const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    ...otherNodes,
    list: { ...listSpec, attrs: { ...listSpec.attrs, marker } }
  },
  marks
})

/** `schema`, except that a list node must name its `kind`: it has no default. */
export const requiredKindSchema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("block") },
    ...otherNodes,
    list: { ...listSpec, attrs: { ...listSpec.attrs, kind: { schema: listSpec.attrs.kind.schema }, marker } }
  },
  marks
})

const b = builders(schema, {
  p: { nodeType: "paragraph" },
  h1: { nodeType: "heading", level: 1 },
  h2: { nodeType: "heading", level: 2 },
  horizontalRule: { nodeType: "horizontal_rule" },
  bulletList: { nodeType: "list", kind: "bullet" },
  orderedList: { nodeType: "list", kind: "ordered" },
  ordered99List: { nodeType: "list", kind: "ordered", order: 99 },
  checkedTaskList: { nodeType: "list", kind: "task", checked: true },
  uncheckedTaskList: { nodeType: "list", kind: "task", checked: false },
  collapsedToggleList: { nodeType: "list", kind: "toggle", collapsed: true },
  expandedToggleList: { nodeType: "list", kind: "toggle", collapsed: false }
})

type Child = ChildSpec<typeof schema>

/** `<a>` is the anchor (or a node selection before a non-text node), `<b>` the head. */
export const selectionFor = (doc: Node<any>): Selection<any> => {
  const tags = tagsOf(doc)
  const a = tags.a
  if (a === undefined) return Selection.atStart(doc)
  const $a = doc.resolveUnsafe(a)
  if (!$a.parent.inlineContent && tags.b === undefined) {
    const after = $a.nodeAfter
    if (Option.exists(after, (node) => NodeSelection.isSelectable(node))) return NodeSelection.createUnsafe(doc, a)
  }
  return TextSelection.createUnsafe(doc, a, tags.b ?? a)
}

const stateFor = (doc: Node<any>): EditorState<any> => EditorState.createUnsafe({ doc, selection: selectionFor(doc) })

/** Runs `command` on `state`, applying each transaction it dispatches. */
const run = (state: EditorState<any>, command: Command<any, any>, view?: any): [boolean, EditorState<any>] => {
  let current = state
  const applied = Effect.runSync(
    command(
      state,
      (tr) =>
        Effect.sync(() => {
          current = current.applyUnsafe(tr)
        }),
      view
    )
  )
  return [applied, current]
}

// ---- markdown`...` -------------------------------------------------------

const md = new MarkdownIt("commonmark")

const dedent = (text: string): string => {
  const lines = text.split("\n")
  while (lines.length > 0 && lines[0].trim() === "") lines.shift()
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop()
  const indents = lines.filter((line) => line.trim() !== "").map((line) => line.length - line.trimStart().length)
  const min = Math.min(...indents)
  return lines.map((line) => line.slice(min)).join("\n")
}

const TAG_OPEN = "\uE000"
const TAG_CLOSE = "\uE001"
const hideTags = (text: string) => text.replace(/<(\w+)>/g, `${TAG_OPEN}$1${TAG_CLOSE}`)
const showTags = (text: string) => text.replace(new RegExp(`${TAG_OPEN}(\\w+)${TAG_CLOSE}`, "g"), "<$1>")

interface Frame {
  readonly build: (children: Array<Child>) => Child
  readonly children: Array<Child>
}

const listItem = (kind: string, children: Array<Child>, inline: Array<string>): Child => {
  const content = children.length === 0 ? [b.p()] : children
  if (kind === "bullet") {
    const first = inline[0]
    const task = first === undefined ? null : /^\[( |x)\] ?/.exec(first)
    if (task) {
      const [head, ...rest] = content
      const text = first.slice(task[0].length)
      const firstNode = head instanceof Node && head.type.name === "paragraph" ? b.p(text) : head
      return b.list({ kind: "task", checked: task[1] === "x" }, firstNode, ...rest)
    }
  }
  return b.list({ kind }, ...content)
}

const parseMarkdown = (source: string): Node<any> => {
  const tokens: Array<Token> = md.parse(hideTags(dedent(source)), {})
  const root: Frame = { build: (children) => b.doc(...children), children: [] }
  const stack: Array<Frame> = [root]
  const kinds: Array<string> = []
  // The raw inline text of each open list item's first paragraph.
  const itemInline: Array<Array<string>> = []
  const top = () => stack[stack.length - 1]
  const push = (build: Frame["build"]) => stack.push({ build, children: [] })
  const pop = () => {
    const frame = stack.pop()
    if (frame) top().children.push(frame.build(frame.children))
  }
  for (const token of tokens) {
    switch (token.type) {
      case "bullet_list_open":
        kinds.push("bullet")
        break
      case "ordered_list_open":
        kinds.push("ordered")
        break
      case "bullet_list_close":
      case "ordered_list_close":
        kinds.pop()
        break
      case "list_item_open": {
        const kind = kinds[kinds.length - 1]
        const inline: Array<string> = []
        itemInline.push(inline)
        push((children) => listItem(kind, children, inline))
        break
      }
      case "list_item_close":
        itemInline.pop()
        pop()
        break
      case "paragraph_open":
        push((children) => b.p(...children))
        break
      case "heading_open": {
        const level = Number(token.tag.slice(1))
        push((children) => b.heading({ level }, ...children))
        break
      }
      case "blockquote_open":
        push((children) => b.blockquote(...children))
        break
      case "paragraph_close":
      case "heading_close":
      case "blockquote_close":
        pop()
        break
      case "inline": {
        const text = showTags(token.content)
        const inline = itemInline[itemInline.length - 1]
        if (inline !== undefined && inline.length === 0 && top().children.length === 0) inline.push(text)
        if (text !== "") top().children.push(text)
        break
      }
      case "hr":
        top().children.push(b.horizontalRule())
        break
      case "code_block":
      case "fence":
        top().children.push(b.code_block(showTags(token.content.replace(/\n$/, ""))))
        break
      default:
        throw new Error(`Unsupported markdown token ${token.type}`)
    }
  }
  return b.doc(...root.children)
}

/** Builds a document from Markdown; `<a>` / `<b>` tags mark the selection. */
export const markdown = (strings: TemplateStringsArray, ...values: Array<unknown>): Node<any> =>
  parseMarkdown(String.raw({ raw: strings }, ...values))

// ---- the testing editor ----------------------------------------------------

/** Asserts that `state` holds `expected`, and its selection when `expected` has `<a>`. */
export const expectStateToEqual = (state: EditorState<any, any, any>, expected: Node<any>): void => {
  expect(state.doc.toJSON()).toEqual(expected.toJSON())
  const tags = tagsOf(expected)
  if (tags.a !== undefined) {
    const selection = selectionFor(expected)
    expect({ anchor: state.selection.anchor, head: state.selection.head }).toEqual({
      anchor: selection.anchor,
      head: selection.head
    })
  }
}

const press = (key: "Enter" | "Backspace" | "Delete"): Command<any, any> =>
  chainCommands(listKeymap[key], baseKeymap[key])

interface Current {
  readonly dispatchCommand: (command: Command<any, any>) => boolean
  readonly type: (text: string) => void
}

let current: Current | undefined

// Types one character the way the input rules plugin sees it: the first of
// `listInputRules` that matches the text before the caret handles it,
// otherwise the character is inserted.
const typeChar = (state: EditorState<any>, char: string): Transaction<any> => {
  const { from, to, $from } = state.selection
  const textBefore =
    $from.parent.textBetween(Math.max(0, $from.parentOffset - 500), $from.parentOffset, undefined, "\uFFFC") + char
  for (const rule of listInputRules) {
    const match = rule.match.exec(textBefore)
    if (!match || match[0].length < char.length) continue
    const result = rule.handler(state, match, from - (match[0].length - char.length), to)
    const tr = Effect.isEffect(result) ? Effect.runSync(result) : result
    if (!Option.isOption(tr)) return tr
    if (Option.isSome(tr)) return tr.value
  }
  return state.tr.insertTextUnsafe(char, from, to)
}

/** Presses a key in the editor `setupTestingEditor` made last (Enter, Backspace and Delete only). */
export const keyboard = {
  press: (key: "Enter" | "Backspace" | "Delete"): void => {
    current?.dispatchCommand(press(key))
  },
  type: (text: string): void => {
    current?.type(text)
  }
}

export const setupTestingEditor = () => {
  let state = stateFor(b.doc(b.p()))
  const view = {
    get state() {
      return state
    },
    dispatch(tr: Transaction<any>) {
      state = state.applyUnsafe(tr)
    }
  }
  const editor = {
    get state() {
      return state
    },
    view
  }
  const add = (doc: Node<any>) => {
    state = stateFor(doc)
    return editor
  }
  const dispatchCommand = (command: Command<any, any>): boolean => {
    const [applied, next] = run(state, command)
    state = next
    return applied
  }
  /** Runs `command` on the current state without applying what it dispatches. */
  const capture = (command: Command<any, any>): [boolean, Array<Transaction<any>>] => {
    const trs: Array<Transaction<any>> = []
    const applied = Effect.runSync(command(state, (tr) => Effect.sync(() => trs.push(tr))))
    return [applied, trs]
  }
  /** Runs `command` on `before` and compares the result with `after`; `null` when it must not apply. */
  const applyCommand = (command: Command<any, any>, before: Node<any>, after: Node<any> | null): void => {
    add(before)
    const applied = dispatchCommand(command)
    if (after === null) {
      expect(applied).toBe(false)
      expect(state.doc.toJSON()).toEqual(before.toJSON())
    } else {
      expectStateToEqual(state, after)
    }
  }
  const type = (text: string) => {
    for (const char of text) state = state.applyUnsafe(typeChar(state, char))
  }
  current = { dispatchCommand, type }
  const listWithAttrs =
    (attrs: Record<string, unknown>) =>
    (...children: Array<Child>) =>
      b.list(attrs, ...children)
  return {
    listWithAttrs,
    ...b,
    markdown,
    editor,
    view,
    add,
    applyCommand,
    capture,
    dispatchCommand
  }
}

/** Adapts a ProseMirror-style synchronous command to this package's `Command`. */
export const syncCommand =
  (body: (state: EditorState<any, any, any>, dispatch?: (tr: Transaction<any>) => void) => boolean): Command<any> =>
  (state, dispatch) =>
    Effect.suspend(() => {
      if (!dispatch) return Effect.succeed(body(state))
      const trs: Array<Transaction<any>> = []
      const applied = body(state, (tr) => trs.push(tr))
      return Effect.as(Effect.forEach(trs, dispatch, { concurrency: 1, discard: true }), applied)
    })

/** Parses an HTML string with `schema`'s parse rules. */
export const nodeFromHTML = (html: string, options: { readonly schema: typeof schema }): Node<any> => {
  const element = document.createElement("div")
  element.innerHTML = html
  return DOMParser.fromSchema(options.schema).parseUnsafe(element)
}
