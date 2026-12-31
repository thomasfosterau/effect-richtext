import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import {
  autocomplete,
  type AutocompleteOptions,
  charTrigger,
  closeQuery,
  getQuery,
  queryEquivalence,
  replaceQuery,
  trigger
} from "@thomasfosterau/effect-richtext/Autocomplete"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState, TextSelection } from "@thomasfosterau/effect-richtext/State"
import { code, doc, eq, img, p, pre, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import { run } from "../commands/apply.ts"
import { selFor } from "../state/state.ts"
import ist from "../utils/ist.ts"

const triggers = [charTrigger("mention", "@"), charTrigger("note", "[["), trigger("tag", /#(\w*)$/)]

const make = (node: Node<any>, options: Partial<AutocompleteOptions> = {}) =>
  EditorState.createUnsafe({ doc: node, selection: selFor(node), plugins: [autocomplete({ triggers, ...options })] })

const type = (state: EditorState<any>, text: string) => state.applyUnsafe(state.tr.insertTextUnsafe(text))

const query = (state: EditorState<any>) => getQuery(state)

describe("autocomplete", () => {
  it("opens a query after a trigger at the start of a textblock or after whitespace", () => {
    assert.deepStrictEqual(
      query(make(doc(p("@jo<a>")))),
      Option.some({ trigger: "mention", from: 1, to: 4, text: "jo" })
    )
    assert.deepStrictEqual(
      query(make(doc(p("hi @jo<a>")))),
      Option.some({ trigger: "mention", from: 4, to: 7, text: "jo" })
    )
    assert.deepStrictEqual(
      query(make(doc(p("see [[note<a>")))),
      Option.some({ trigger: "note", from: 5, to: 11, text: "note" })
    )
  })

  it("opens nothing after a word character, a space, or before the cursor", () => {
    ist(Option.isNone(query(make(doc(p("me@jo<a>"))))))
    ist(Option.isNone(query(make(doc(p("@jo bar<a>"))))))
    ist(Option.isNone(query(make(doc(p("<a>@jo"))))))
  })

  it("allows spaces when asked", () => {
    const state = make(doc(p("[[My note<a>")), { triggers: [charTrigger("note", "[[", { allowSpaces: true })] })
    assert.deepStrictEqual(query(state), Option.some({ trigger: "note", from: 1, to: 10, text: "My note" }))
  })

  it("uses a custom pattern's capture group", () => {
    assert.deepStrictEqual(
      query(make(doc(p("a#tag<a>")))),
      Option.some({ trigger: "tag", from: 2, to: 6, text: "tag" })
    )
  })

  it("stops at inline nodes", () => {
    ist(Option.isNone(query(make(doc(p("@a", img(), "b<a>"))))))
  })

  it("tracks the query as it is typed and closes when it ends", () => {
    let state = make(doc(p("x <a>")))
    ist(Option.isNone(query(state)))
    state = type(state, "@")
    assert.deepStrictEqual(query(state), Option.some({ trigger: "mention", from: 3, to: 4, text: "" }))
    state = type(state, "ma")
    assert.deepStrictEqual(query(state), Option.some({ trigger: "mention", from: 3, to: 6, text: "ma" }))
    state = type(state, " ")
    ist(Option.isNone(query(state)))
  })

  it("doesn't open in code unless asked", () => {
    ist(Option.isNone(query(make(doc(pre("@jo<a>"))))))
    ist(Option.isNone(query(make(doc(p(code("@jo<a>")))))))
    ist(Option.isSome(query(make(doc(pre("@jo<a>")), { inCode: true }))))
  })

  it("doesn't open with a range selection", () => {
    const state = make(doc(p("@jo")))
    const ranged = state.applyUnsafe(state.tr.setSelectionUnsafe(TextSelection.createUnsafe(state.doc, 1, 4)))
    ist(Option.isNone(query(ranged)))
  })

  it("keeps a closed query closed until it ends", () => {
    let state = run(make(doc(p("@jo<a>"))), closeQuery)
    ist(Option.isNone(query(state)))
    state = type(state, "e")
    ist(Option.isNone(query(state)))
    state = type(state, " @")
    ist(Option.isSome(query(state)))
  })

  it("keeps a closed query closed when text is inserted before it", () => {
    let state = run(make(doc(p("a @jo<a>"))), closeQuery)
    state = state.applyUnsafe(state.tr.insertTextUnsafe("zz", 1))
    ist(Option.isNone(query(state)))
  })

  it("closeQuery fails without a query", () => {
    const state = make(doc(p("jo<a>")))
    ist(run(state, closeQuery), state)
  })

  it("replaces the query with text and a suffix", () => {
    const state = run(make(doc(p("hi @jo<a>!"))), replaceQuery("@joan", { suffix: " " }))
    ist(state.doc, doc(p("hi @joan !")), eq)
    ist(state.selection.from, 10)
    ist(Option.isNone(query(state)))
  })

  it("replaces the query with a node", () => {
    const state = run(make(doc(p("hi [[x<a>"))), replaceQuery(schema.nodes.image.createUnsafe({ src: "img.png" })))
    ist(state.doc, doc(p("hi ", img({ src: "img.png" }))), eq)
  })

  it("does nothing without a query", () => {
    const state = make(doc(p("jo<a>")))
    ist(run(state, replaceQuery("x")), state)
  })

  it("compares queries", () => {
    const value = { trigger: "mention", from: 1, to: 2, text: "" }
    ist(queryEquivalence(Option.some(value), Option.some({ ...value })))
    ist(!queryEquivalence(Option.some(value), Option.some({ ...value, text: "a" })))
    ist(!queryEquivalence(Option.some(value), Option.none()))
    ist(queryEquivalence(Option.none(), Option.none()))
  })
})
