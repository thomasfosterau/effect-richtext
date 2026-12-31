import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as String from "effect/String"

/**
 * A highlighted run of a code block's text: offsets into the text, and
 * the classes its span gets.
 *
 * @since 0.9.0
 * @category models
 */
export interface Token {
  readonly from: number
  readonly to: number
  readonly className: string
}

/**
 * Turns code in a language into tokens, or `none` for a language it
 * doesn't know. It runs on every edit of a code block, so it must be
 * synchronous; an asynchronous engine (Shiki, say) needs its grammars
 * loaded first. Tokens are sorted and don't overlap; text between them
 * stays plain.
 *
 * @since 0.9.0
 * @category models
 */
export type Highlighter = (code: string, language: string) => Option.Option<ReadonlyArray<Token>>

/**
 * The kinds of token the built-in grammars emit. Each renders as the
 * class `tok-<kind>` (see `tokenClass`).
 *
 * @since 0.9.0
 * @category models
 */
export type TokenKind =
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "constant"
  | "operator"
  | "punctuation"
  | "function"
  | "type"
  | "variable"
  | "property"
  | "tag"
  | "attribute"
  | "meta"
  | "regexp"

/**
 * The class a token of a kind gets: `tok-keyword`, `tok-string` and so on.
 *
 * @since 0.9.0
 * @category constructors
 */
export const tokenClass = (kind: TokenKind): string => `tok-${kind}`

/**
 * One rule of a grammar: text its pattern matches at the current
 * position becomes a token of that kind. `"plain"` consumes text
 * without a token, so that, say, a keyword isn't found inside a longer
 * name.
 *
 * @since 0.9.0
 * @category models
 */
export type Rule = readonly [kind: TokenKind | "plain", pattern: RegExp]

/**
 * A language for `regexHighlighter`: its name, other names it goes by,
 * and its rules, tried in order at each position.
 *
 * @since 0.9.0
 * @category models
 */
export interface Grammar {
  readonly name: string
  readonly aliases: ReadonlyArray<string>
  readonly rules: ReadonlyArray<Rule>
}

interface Compiled {
  readonly className: Option.Option<string>
  readonly pattern: RegExp
}

const compile = (grammar: Grammar): ReadonlyArray<Compiled> =>
  Array.map(grammar.rules, ([kind, pattern]) => ({
    className: kind === "plain" ? Option.none() : Option.some(tokenClass(kind)),
    pattern: new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "") + "y")
  }))

const matchAt = (
  rules: ReadonlyArray<Compiled>,
  code: string,
  pos: number
): Option.Option<readonly [Compiled, number]> =>
  Array.findFirst(rules, (rule) => {
    rule.pattern.lastIndex = pos
    const found = rule.pattern.exec(code)
    return found !== null && String.isNonEmpty(found[0])
  }).pipe(Option.map((rule) => [rule, rule.pattern.lastIndex] as const))

const run = (rules: ReadonlyArray<Compiled>, code: string): ReadonlyArray<Token> => {
  const tokens: Array<Token> = []
  let pos = 0
  // oxlint-disable-next-line effect/imperative-loops -- a scanner over the text, once per keystroke
  while (pos < code.length) {
    const found = matchAt(rules, code, pos)
    if (Option.isNone(found)) {
      pos += 1
      continue
    }
    const [rule, end] = found.value
    if (Option.isSome(rule.className)) tokens.push({ from: pos, to: end, className: rule.className.value })
    pos = end
  }
  return tokens
}

/**
 * Tokenize code with a grammar.
 *
 * @since 0.9.0
 * @category highlighting
 */
export const tokenize = (grammar: Grammar, code: string): ReadonlyArray<Token> => run(compile(grammar), code)

/**
 * A highlighter over regular-expression grammars, matched by name or
 * alias, case-insensitively. Import only the grammars you need: each is
 * its own export, so a bundler drops the rest.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import { json, regexHighlighter } from "@thomasfosterau/effect-richtext/CodeHighlight"
 *
 * const highlight = regexHighlighter([json])
 * const tokens = Option.getOrThrow(highlight('{"a": 1}', "JSON"))
 * assert.deepStrictEqual(tokens.map((token) => token.className), [
 *   "tok-punctuation", "tok-property", "tok-punctuation", "tok-number", "tok-punctuation"
 * ])
 * assert.ok(Option.isNone(highlight("x", "cobol")))
 * ```
 *
 * @since 0.9.0
 * @category highlighting
 */
export const regexHighlighter = (grammars: ReadonlyArray<Grammar>): Highlighter => {
  const byName = HashMap.fromIterable(
    Array.flatMap(grammars, (grammar) => {
      const rules = compile(grammar)
      return Array.map([grammar.name, ...grammar.aliases], (name) => [name.toLowerCase(), rules] as const)
    })
  )
  return (code, language) => Option.map(HashMap.get(byName, language.toLowerCase()), (rules) => run(rules, code))
}
