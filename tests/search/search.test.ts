// Ported from prosemirror-search/test/test-search.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import { DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import {
  findNext,
  findNextNoWrap,
  findPrev,
  findPrevNoWrap,
  getMatchHighlights,
  getMatchStatus,
  getSearchState,
  replaceAll,
  replaceCurrent,
  replaceNext,
  replaceNextNoWrap,
  search,
  type SearchCommand,
  SearchQuery,
  type SearchQueryConfig,
  type SearchRange,
  setSearchState
} from "@thomasfosterau/effect-richtext/Search"
import { EditorState, Selection, TextSelection, type Transaction } from "@thomasfosterau/effect-richtext/State"
import { blockquote, builders, doc, em, eq, img, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
import ist from "../utils/ist.ts"
import { getSome } from "../utils/option.ts"
import { tagsOf } from "../utils/tags.ts"

type Query = SearchQueryConfig & { readonly range?: SearchRange }

const mkState = ({ range, ...config }: Query, start: Node<any>): EditorState<any> => {
  const { a: first, b: second } = tagsOf(start)
  const initialQuery = new SearchQuery(config)
  return EditorState.createUnsafe({
    doc: start,
    selection: first == null ? Selection.atStart(start) : TextSelection.createUnsafe(start, first, second),
    plugins: [search(range ? { initialQuery, initialRange: range } : { initialQuery })]
  })
}

const run = (state: EditorState<any>, command: SearchCommand) => {
  let current = state
  const result = Effect.runSync(
    command(state, (tr) =>
      Effect.sync(() => {
        current = current.applyUnsafe(tr)
      })
    )
  )
  return { result, state: current }
}

const testSelection = (query: Query, start: Node<any>, command: SearchCommand) => {
  const { result, state } = run(mkState(query, start), command)
  const { c: third, d: delta } = tagsOf(start)
  ist(result, third != null)
  if (third != null) ist(state.selection, TextSelection.createUnsafe(start, third, delta), eq)
}

const testReplace = (query: Query, start: Node<any>, next: Node<any>, command: SearchCommand) => {
  const { result, state } = run(mkState(query, start), command)
  assert.isTrue(result)
  const expected = mkState(query, next)
  ist(state.doc, expected.doc, eq)
  ist(state.selection, expected.selection, eq)
}

const filter: SearchQueryConfig["filter"] = (state, result) =>
  state.doc.rangeHasMark(result.from, result.to, state.schema.marks.em)

const buildersResult = builders(
  DocSchema.makeUnsafe({
    nodes: {
      ...schema.spec.nodes,
      // The view treats it as a leaf, even though it has content.
      footnote: { group: "inline", content: "text*", inline: true, atom: true, toDOM: () => ["footnote", 0] }
    },
    marks: schema.spec.marks
  }),
  { p: { nodeType: "paragraph" } }
)

describe("search", () => {
  describe("findNext", () => {
    it("can find the next match", () => {
      testSelection({ search: "two" }, p("one <c>two<d> two"), findNext)
    })
    it("can find the next match from selection", () => {
      testSelection({ search: "two" }, p("one <a>two<b> <c>two<d>"), findNext)
    })
    it("wraps around at end of document", () => {
      testSelection({ search: "two" }, p("one <c>two<d> <a>two<b>"), findNext)
    })
    it("doesn't wrap around in no-wrap mode", () => {
      testSelection({ search: "two" }, p("one two <a>two<b>"), findNextNoWrap)
    })
    it("can search a limited range", () => {
      testSelection({ search: "two", range: { from: 7, to: 11 } }, p("one two <a>two<b>"), findNext)
    })
    it("wraps within the given range", () => {
      testSelection({ search: "two", range: { from: 3, to: 11 } }, p("two <c>two<d> <a>two<b>"), findNext)
    })
    it("can match in nested structure", () => {
      testSelection(
        { search: "one" },
        doc(blockquote(p("para <a>one<b>"), p("para two")), p("and <c>one<d>")),
        findNext
      )
    })
  })

  describe("findPrev", () => {
    it("can find the previous match", () => {
      testSelection({ search: "two" }, p("one <c>two<d> <a>two<b>"), findPrev)
    })
    it("wraps around at start of document", () => {
      testSelection({ search: "two" }, p("one <a>two<b> <c>two<d>"), findPrev)
    })
    it("doesn't wrap around in no-wrap mode", () => {
      testSelection({ search: "two" }, p("one <a>two<b> two"), findPrevNoWrap)
    })
    it("can search a limited range", () => {
      testSelection({ search: "two", range: { from: 7, to: 11 } }, p("one two <a>two<b>"), findPrev)
    })
    it("wraps within the given range", () => {
      testSelection({ search: "two", range: { from: 3, to: 11 } }, p("two <a>two<b> <c>two<d>"), findPrev)
    })
    it("can match in nested structure", () => {
      testSelection(
        { search: "one" },
        doc(blockquote(p("para <c>one<d>"), p("para two")), p("and <a>one<b>")),
        findPrev
      )
    })
  })

  describe("replaceNext", () => {
    it("moves to a match when not already on one", () => {
      testReplace({ search: "one", replace: "two" }, p("one one"), p("<a>one<b> one"), replaceNext)
    })
    it("can replace the current match", () => {
      testReplace({ search: "one", replace: "two" }, p("<a>one<b> two"), p("<a>two<b> two"), replaceNext)
    })
    it("moves selection to the next match", () => {
      testReplace({ search: "one", replace: "two" }, p("<a>one<b> one"), p("two <a>one<b>"), replaceNext)
    })
    it("wraps around the end of the document", () => {
      testReplace({ search: "one", replace: "two" }, p("one <a>one<b>"), p("<a>one<b> two"), replaceNext)
    })
    it("doesn't wrap with wrapping disabled", () => {
      testReplace({ search: "one", replace: "two" }, p("one <a>one<b>"), p("one <a>two<b>"), replaceNextNoWrap)
    })
    it("can replace within a limited range", () => {
      testReplace(
        { search: "one", replace: "two", range: { from: 0, to: 7 } },
        p("one <a>one<b> one"),
        p("<a>one<b> two one"),
        replaceNext
      )
    })
    it("can reuse parts of the match", () => {
      testReplace(
        { search: "\\((.*?)\\)", regexp: true, replace: "[$1]" },
        p("<a>(hi)<b> (x)"),
        p("[hi] <a>(x)<b>"),
        replaceNext
      )
    })
    it("can reuse matched leaf nodes", () => {
      testReplace(
        { search: "\\((.*?)\\)", regexp: true, replace: "[$1]" },
        p("<a>(", img(), ")<b> (x)"),
        p("[", img(), "] <a>(x)<b>"),
        replaceNext
      )
    })
    it("can replace in nested structure", () => {
      testReplace(
        { search: "one", replace: "two" },
        doc(blockquote(p("para <a>one<b>"), p("para two")), p("and one")),
        doc(blockquote(p("para two"), p("para two")), p("and <a>one<b>")),
        replaceNext
      )
    })
    it("doesn't replace reused content", () => {
      const state = mkState({ search: ".(eu).", regexp: true, replace: "p$1t" }, p("<a>deux<b> trois"))
      const trs: Array<Transaction<any>> = []
      Effect.runSync(replaceNext(state, (tr) => Effect.sync(() => trs.push(tr))))
      ist(trs[0].doc, p("peut trois"), eq)
      ist(trs[0].mapping.map(2), 2)
    })
    it("can handle multiple references to groups", () => {
      testReplace(
        { search: "(ab)-(cd)", regexp: true, replace: "$2$1$2" },
        p("<a>ab-cd<b>"),
        p("<a>cdabcd<b>"),
        replaceNext
      )
    })
    it("replaces non-matched groups with nothing", () => {
      testReplace({ search: "(ab)|(cd)", regexp: true, replace: "x$2" }, p("<a>ab<b>"), p("<a>x<b>"), replaceNext)
    })
    it("supports matches in string replacements", () => {
      testReplace({ search: "one", replace: "$&$&" }, p("<a>one<b>"), p("<a>oneone<b>"), replaceNext)
    })
  })

  describe("replaceCurrent", () => {
    it("does nothing when not at a match", () => {
      assert.isFalse(run(mkState({ search: "one", replace: "two" }, p("one")), replaceCurrent).result)
    })
    it("selects the replacement", () => {
      testReplace({ search: "one", replace: "two" }, p("<a>one<b>"), p("<a>two<b>"), replaceCurrent)
    })
    it("replaces delimiters with regexp", () => {
      testReplace(
        { search: "“([^”]+)”", replace: "$1", regexp: true },
        p("This is the <a>“footnote”<b> text"),
        p("This is the <a>footnote<b> text"),
        replaceCurrent
      )
    })
    it("replaces inside non-leaf atoms", () => {
      testReplace(
        { search: "footnote", replace: "NOTE" },
        buildersResult.p("text", buildersResult.footnote("This is the <a>footnote<b> text")),
        buildersResult.p("text", buildersResult.footnote("This is the <a>NOTE<b> text")),
        replaceCurrent
      )
    })
    it("replaces delimiters with regexp inside non-leaf atoms", () => {
      testReplace(
        { search: "“([^”]+)”", replace: "$1", regexp: true },
        buildersResult.p("text", buildersResult.footnote("This is the <a>“footnote”<b> text")),
        buildersResult.p("text", buildersResult.footnote("This is the <a>footnote<b> text")),
        replaceCurrent
      )
    })
  })

  describe("replaceAll", () => {
    it("replaces all instances", () => {
      testReplace(
        { search: "one", replace: "two" },
        doc(p("this one"), p("that one"), blockquote(p("another one"))),
        doc(p("this two"), p("that two"), blockquote(p("another two"))),
        replaceAll
      )
    })
    it("support using parts of the match", () => {
      testReplace(
        { search: "(\\d+)-(\\d+)", replace: "$1:$2", regexp: true },
        p("50-20 vs 40-15"),
        p("50:20 vs 40:15"),
        replaceAll
      )
    })
    it("works within a limited range", () => {
      testReplace(
        { search: "one", replace: "two", range: { from: 2, to: 17 } },
        p("one one one one one"),
        p("one two two two one"),
        replaceAll
      )
    })
  })

  describe("filter", () => {
    it("lets you replace only emphasized texts", () => {
      testReplace(
        { search: "one", replace: "two", filter },
        doc(p("this one"), p("that ", em("one")), blockquote(p("another ", em("one")))),
        doc(p("this one"), p("that ", em("two")), blockquote(p("another ", em("two")))),
        replaceAll
      )
    })
  })
})

const status = (state: EditorState<any>) => {
  const { count, current } = getMatchStatus(state)
  return [count, Option.getOrElse(current, () => -1)]
}

describe("search state", () => {
  it("counts the matches and tells which is selected", () => {
    const state = mkState({ search: "one" }, p("one two one"))
    assert.deepStrictEqual(status(state), [2, -1])
    const { state: next } = run(state, findPrev)
    assert.deepStrictEqual(status(next), [2, 1])
    assert.deepStrictEqual(
      getMatchHighlights(next)
        .find()
        .map((deco) => [deco.from, deco.to]),
      [
        [0, 3],
        [8, 11]
      ]
    )
  })

  it("follows edits, and maps the range through them", () => {
    const state = mkState({ search: "one", range: { from: 1, to: 9 } }, doc(p("one one one")))
    const next = state.applyUnsafe(state.tr.insertTextUnsafe("xx", 1))
    assert.deepStrictEqual(getSome(getSome(getSearchState(next)).range), { from: 3, to: 11 })
    assert.deepStrictEqual(status(next), [2, -1])
  })

  it("takes a new query from a transaction", () => {
    const state = mkState({ search: "one" }, p("one two"))
    const next = state.applyUnsafe(setSearchState(state.tr, new SearchQuery({ search: "tw", regexp: true })))
    assert.deepStrictEqual(status(next), [1, -1])
    const invalid = state.applyUnsafe(setSearchState(state.tr, new SearchQuery({ search: "(", regexp: true })))
    assert.deepStrictEqual(status(invalid), [0, -1])
    assert.isFalse(run(invalid, findNext).result)
  })

  it("moves on from matches of no length", () => {
    const { state } = run(mkState({ search: "x*", regexp: true, replace: "-" }, p("ab")), replaceAll)
    ist(state.doc, p("-a-b"), eq)
  })
})

describe("replacement text", () => {
  it("writes a dollar sign for $$", () => {
    testReplace({ search: "one", replace: "$$5" }, p("<a>one<b>"), p("<a>$5<b>"), replaceNext)
  })

  it("copies a group nested in one that stays", () => {
    testReplace({ search: "((a)b)", regexp: true, replace: "$1$2" }, p("<a>ab<b>"), p("<a>aba<b>"), replaceNext)
  })
})
