// Ported from prosemirror-search/test/test-query.ts (MIT, Marijn Haverbeke and others)
import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { SearchQuery, type SearchQueryConfig, type SearchRange } from "@thomasfosterau/effect-richtext/Search"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { doc, em, p } from "@thomasfosterau/effect-richtext/TestBuilder"
import { tagsOf } from "../utils/tags.ts"

const range = ({ from, to }: SearchRange): SearchRange => ({ from, to })

const testSearch = (config: SearchQueryConfig, node: Node<any>) => {
  const tags = tagsOf(node)
  const matches = Array.takeWhile(
    Array.makeBy(5, (index) => ({ from: tags[`s${index + 1}`], to: tags[`e${index + 1}`] })),
    ({ from }) => from != null
  )
  const state = EditorState.createUnsafe({ doc: node })
  const query = new SearchQuery(config)
  assert.deepStrictEqual(query.findAll(state).map(range), matches)
  const backward = Array.unfold(node.content.size, (pos) =>
    Option.map(query.findPrev(state, pos), (found) => [range(found), found.from] as const)
  )
  assert.deepStrictEqual(backward, Array.reverse(matches))
}

describe("SearchQuery", () => {
  it("can match plain strings", () => {
    testSearch({ search: "abc" }, p("<s1>abc<e1> flakdj a<s2>abc<e2> aabbcc"))
  })

  it("skips overlapping matches", () => {
    testSearch({ search: "aba" }, p("<s1>aba<e1>b<s2>aba<e2>."))
  })

  it("goes through multiple textblocks", () => {
    testSearch({ search: "12" }, doc(p("a<s1>12<e1>b"), p("..."), p("and <s2>12<e2>")))
  })

  it("matches across mark boundaries", () => {
    testSearch({ search: "two" }, p("ab<s1>t", em("w"), "o<e1>oo"))
  })

  it("can match case-insensitive strings", () => {
    testSearch({ search: "abC", caseSensitive: false }, p("<s1>aBc<e1> flakdj a<s2>ABC<e2>"))
  })

  it("can match literally", () => {
    testSearch({ search: "a\\nb", literal: true }, p("a\nb <s1>a\\nb<e1>"))
  })

  it("can match by word", () => {
    testSearch({ search: "hello", wholeWord: true }, p("<s1>hello<e1> hellothere <s2>hello<e2>\nello ahello ohellop"))
  })

  it("doesn't match non-words by word", () => {
    testSearch({ search: "^_^", wholeWord: true }, p("x<s1>^_^<e1>y <s2>^_^<e2>"))
  })

  it("can match regular expressions", () => {
    testSearch({ search: "a..b", regexp: true }, p("<s1>appb<e1> apb"))
  })

  it("can match case-insensitive regular expressions", () => {
    testSearch({ search: "a..b", regexp: true, caseSensitive: false }, p("<s1>Appb<e1> Apb"))
  })

  it("can match regular expressions through multiple textblocks", () => {
    testSearch({ search: "12", regexp: true }, doc(p("a<s1>12<e1>b"), p("..."), p("and <s2>12<e2>")))
  })

  it("can match regular expressions by word", () => {
    testSearch({ search: "a..", regexp: true, wholeWord: true }, p("<s1>aap<e1> baap aapje <s2>a--<e2>w"))
  })

  it("keeps positions when lower case is longer", () => {
    testSearch({ search: "x" }, p("\u0130\u0130<s1>x<e1>"))
  })

  it("matches regular expressions beside surrogate pairs", () => {
    testSearch({ search: "\\u{1D4B3}|b", regexp: true }, p("<s1>\u{1D4B3}<e1>a<s2>\u{1D4B3}<e2><s3>b<e3>"))
  })

  it("equals only a query with the same options", () => {
    const config: SearchQueryConfig = { search: "a", replace: "b" }
    const query = new SearchQuery(config)
    assert.isTrue(query.eq(new SearchQuery(config)))
    const changes: ReadonlyArray<Partial<SearchQueryConfig>> = [
      { search: "c" },
      { replace: "c" },
      { caseSensitive: true },
      { literal: true },
      { regexp: true },
      { wholeWord: true },
      { filter: () => true }
    ]
    changes.forEach((change) => assert.isFalse(query.eq(new SearchQuery({ ...config, ...change }))))
  })
})
