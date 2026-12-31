import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as String from "effect/String"
import { Content, nodeSpec, Role } from "../Model.ts"

const languageOfPre = (pre: HTMLElement): string =>
  Option.fromNullishOr(pre.getAttribute("data-language")).pipe(
    Option.orElse(() =>
      Option.flatMapNullishOr(
        Option.fromNullishOr(pre.querySelector("code")),
        (code) => /(?:^|\s)(?:language|lang)-(\S+)/.exec(code.className)?.[1]
      )
    ),
    Option.getOrElse(() => "")
  )

/**
 * A code block with a `language` attribute (empty when none): the basic
 * schema's `code_block` plus its language. It reads the language from
 * `data-language` on a `<pre>`, or a `language-*` class on its
 * `<code>`, writes `<pre data-language>`, and plays `Role.codeBlock`
 * with the language, so Markdown fences keep it.
 *
 * @since 0.9.0
 * @category schema
 */
export const codeBlockSpec = nodeSpec({
  content: Content.zeroOrMore("text"),
  marks: "",
  group: "block",
  code: true,
  defining: true,
  attrs: { language: { schema: Schema.String, default: "" } },
  roles: [
    Role.play(Role.codeBlock, {
      set: ({ language }) => ({ language: Option.getOrElse(language, () => "") }),
      get: ({ language }) => ({ language: Option.liftPredicate(language, String.isNonEmpty) })
    })
  ],
  parseDOM: [
    { tag: "pre", preserveWhitespace: "full", getAttrs: (dom: HTMLElement) => ({ language: languageOfPre(dom) }) }
  ],
  toDOM: (node) =>
    String.isNonEmpty(node.attrs.language)
      ? ["pre", { "data-language": node.attrs.language }, ["code", 0]]
      : ["pre", ["code", 0]]
})
