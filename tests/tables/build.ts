// Modelled on prosemirror-tables/test/build.ts (MIT, Marijn Haverbeke and others).
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { Content, DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"
import {
  type Command,
  EditorState,
  NodeSelection,
  Selection,
  TextSelection
} from "@thomasfosterau/effect-richtext/State"
import { CellSelection, cellAround, tableNodes } from "@thomasfosterau/effect-richtext/Tables"
import { builders, eq, tagsOf } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"

export const schema = DocSchema.makeUnsafe({
  nodes: {
    ...nodes,
    ...tableNodes({
      tableGroup: "block",
      cellContent: Content.oneOrMore("block"),
      cellAttributes: { test: { default: "default" } }
    })
  },
  marks
})

const buildersResult = builders(schema, { p: { nodeType: "paragraph" }, tr: { nodeType: "table_row" } })
export const { doc, table, tr } = buildersResult
const paragraph = buildersResult.p
export { paragraph as p }
export const td = buildersResult.table_cell
export const th = buildersResult.table_header

const spanningCell = (colspan: number, rowspan: number) => td({ colspan, rowspan }, paragraph("x"))
export { spanningCell as c }
export const c11 = spanningCell(1, 1)
export const cEmpty = td(paragraph())
export const cCursor = td(paragraph("x<cursor>"))
export const cAnchor = td(paragraph("x<anchor>"))
export const cHead = td(paragraph("x<head>"))

const headerCell = (colspan: number, rowspan: number) => th({ colspan, rowspan }, paragraph("x"))
export const h11 = headerCell(1, 1)
export const hEmpty = th(paragraph())
export const hCursor = th(paragraph("x<cursor>"))

const resolveCell = (doc: Node<any>, tag: string) =>
  Option.flatMap(Option.fromUndefinedOr(tagsOf(doc)[tag]), (pos) => cellAround(doc.resolveUnsafe(pos)))

/** `<cursor>` is a text cursor, `<anchor>` / `<head>` a cell selection and `<node>` a node selection. */
export function selectionFor(doc: Node<any>): Selection<any> {
  const tags = tagsOf(doc)
  if (tags.cursor !== undefined) return new TextSelection(doc.resolveUnsafe(tags.cursor))
  const $anchor = resolveCell(doc, "anchor")
  if (Option.isSome($anchor)) {
    return new CellSelection($anchor.value, Option.getOrUndefined(resolveCell(doc, "head")))
  }
  if (tags.node !== undefined) return new NodeSelection(doc.resolveUnsafe(tags.node))
  return Selection.atStart(doc)
}

export const mkState = (doc: Node<any>): EditorState<any> =>
  EditorState.createUnsafe({ doc, selection: selectionFor(doc) })

/** Run a command, applying the transactions it dispatches; `false` when it doesn't apply. */
export function run(state: EditorState<any>, command: Command<any, any>): [boolean, EditorState<any>] {
  const applied = Effect.runSync(
    command(state, (tr) =>
      Effect.sync(() => {
        state = state.applyUnsafe(tr)
      })
    )
  )
  return [applied, state]
}

/** Without `result` the command must not apply; with `"fail"` it must return false. */
export function test(doc: Node<any>, command: Command<any, any>, result?: Node<any>): void {
  const [applied, state] = run(mkState(doc), command)
  if (result) {
    ist(applied, true)
    ist(state.doc, result, eq)
  } else {
    ist(applied, false)
  }
}
