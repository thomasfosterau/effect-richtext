import type { Grammar, Rule } from "./highlighter.ts"

const words = (list: string, flags = ""): RegExp => new RegExp(`\\b(?:${list.trim().split(/\s+/).join("|")})\\b`, flags)

const doubleQuoted: Rule = ["string", /"(?:\\[\s\S]|[^"\\\n])*"?/]
const singleQuoted: Rule = ["string", /'(?:\\[\s\S]|[^'\\\n])*'?/]
const number: Rule = [
  "number",
  /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)n?\b|\.\d+\b/
]
const slashComment: Rule = ["comment", /\/\/.*/]
const blockComment: Rule = ["comment", /\/\*[\s\S]*?(?:\*\/|$)/]
const hashComment: Rule = ["comment", /#.*/]
const call: Rule = ["function", /[A-Za-z_$][\w$]*(?=\s*\()/]
const identifier: Rule = ["plain", /[A-Za-z_$][\w$]*/]
const operator: Rule = ["operator", /[-+*/%=<>!&|^~?:@]+/]
const punctuation: Rule = ["punctuation", /[{}()[\];,.]/]

const scriptRules = (keywords: string, types: ReadonlyArray<Rule>): ReadonlyArray<Rule> => [
  slashComment,
  blockComment,
  doubleQuoted,
  singleQuoted,
  ["string", /`(?:\\[\s\S]|[^`\\])*`?/],
  // Bounded, so a line of unfinished literals isn't scanned to its end from every slash.
  ["regexp", /\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n]){0,200}\]|[^/\\\n[]){1,500}\/[dgimsuvy]*(?=\s*(?:[),;.\]}]|$))/],
  number,
  ["keyword", words(keywords)],
  ["constant", words("true false null undefined NaN Infinity this super")],
  ...types,
  call,
  ["type", /\b[A-Z][\w$]*/],
  identifier,
  operator,
  punctuation
]

const javascriptKeywords = `async await break case catch class const continue debugger default delete do else export
  extends finally for from function get if import in instanceof let new of return set static switch throw try typeof
  var void while with yield`

/**
 * JavaScript, also `js`, `jsx`, `mjs` and `cjs`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const javascript: Grammar = {
  name: "javascript",
  aliases: ["js", "jsx", "mjs", "cjs"],
  rules: scriptRules(javascriptKeywords, [])
}

/**
 * TypeScript, also `ts`, `tsx`, `mts` and `cts`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const typescript: Grammar = {
  name: "typescript",
  aliases: ["ts", "tsx", "mts", "cts"],
  rules: scriptRules(
    `${javascriptKeywords} abstract as asserts declare enum implements infer interface is keyof namespace override
      private protected public readonly satisfies type unique`,
    [["type", words("any bigint boolean never number object string symbol unknown void")]]
  )
}

/**
 * JSON, also `jsonc` and `json5`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const json: Grammar = {
  name: "json",
  aliases: ["jsonc", "json5"],
  rules: [
    slashComment,
    blockComment,
    ["property", /"(?:\\[\s\S]|[^"\\\n])*"(?=\s*:)/],
    doubleQuoted,
    ["number", /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/],
    ["constant", words("true false null")],
    punctuation,
    ["punctuation", /:/]
  ]
}

/**
 * CSS, also `scss` and `less`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const css: Grammar = {
  name: "css",
  aliases: ["scss", "less"],
  rules: [
    blockComment,
    doubleQuoted,
    singleQuoted,
    ["keyword", /@[\w-]+/],
    ["number", /#[\da-fA-F]{3,8}\b/],
    // A name before a colon, unless the colon starts a pseudo-class in a selector (`a:hover {`).
    ["property", /-{0,2}[A-Za-z][\w-]*(?=\s*:(?!:?[\w-]+(?:\([^()]*\))?\s*[{,]))/],
    ["number", /-?(?:\d+\.?\d*|\.\d+)(?:%|[a-zA-Z]+)?/],
    ["function", /[\w-]+(?=\()/],
    ["keyword", /!important\b/],
    ["plain", /[\w-]+/],
    ["operator", /[>+~*=|^$]/],
    punctuation,
    ["punctuation", /:/]
  ]
}

/**
 * HTML, also `xml`, `svg` and `vue`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const html: Grammar = {
  name: "html",
  aliases: ["xml", "svg", "vue", "svelte"],
  rules: [
    ["comment", /<!--[\s\S]*?(?:-->|$)/],
    ["meta", /<![\w-][^>]*>?/],
    ["tag", /<\/?[A-Za-z][\w:.-]*/],
    ["punctuation", /\/?>/],
    ["attribute", /[A-Za-z_:@][\w:.-]*(?=\s*=)/],
    ["string", /"[^"]*"?|'[^']*'?/],
    ["constant", /&#?\w+;/],
    // A whole name at once: the attribute rule has already read it to its end.
    ["plain", /[A-Za-z_:@][\w:.-]*|[^<&"'\w]+|\w+/]
  ]
}

/**
 * Shell scripts and sessions: `shell`, also `sh`, `bash`, `zsh` and
 * `console`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const shell: Grammar = {
  name: "shell",
  aliases: ["sh", "bash", "zsh", "console", "shellsession"],
  rules: [
    ["comment", /(?<![^\s;|&(])#.*/],
    doubleQuoted,
    ["string", /'[^']*'?/],
    ["variable", /\$(?:\{[^}\n]*\}?|\w+|[@#?$!*-])/],
    ["keyword", words("if then else elif fi for while until do done case esac in function select return local export")],
    ["function", /\b(?:cd|echo|printf|read|source|set|unset|exit|eval|exec|test|alias|trap|shift)\b/],
    ["plain", /[\w./-]+/],
    ["operator", /&&|\|\||[|&;<>]=?|=/],
    ["punctuation", /[{}()[\]]/]
  ]
}

/**
 * Python, also `py`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const python: Grammar = {
  name: "python",
  aliases: ["py", "python3"],
  rules: [
    hashComment,
    ["string", /[rRbBuUfF]{0,2}(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$))/],
    ["string", /[rRbBuUfF]{0,2}(?:"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?)/],
    ["meta", /@[\w.]+/],
    number,
    [
      "keyword",
      words(`and as assert async await break class continue def del elif else except finally for from global if import
        in is lambda match case nonlocal not or pass raise return try while with yield`)
    ],
    ["constant", words("True False None self cls")],
    call,
    ["type", /\b[A-Z]\w*/],
    identifier,
    operator,
    punctuation
  ]
}

/**
 * Rust, also `rs`.
 *
 * @since 0.9.0
 * @category grammars
 */
export const rust: Grammar = {
  name: "rust",
  aliases: ["rs"],
  rules: [
    slashComment,
    blockComment,
    ["string", /b?r(#*)"[\s\S]*?(?:"\1|$)/],
    ["string", /b?"(?:\\[\s\S]|[^"\\])*"?/],
    ["string", /b?'(?:\\.|[^'\\\n])'/],
    ["meta", /#!?\[[^\]\n]*\]?/],
    ["variable", /'[A-Za-z_]\w*/],
    [
      "number",
      /\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?(?:[iu](?:8|16|32|64|128|size)|f32|f64)?\b|\b0[xob][\da-fA-F_]+\b/
    ],
    [
      "keyword",
      words(`as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move
        mut pub ref return static struct trait type unsafe use where while`)
    ],
    ["constant", words("true false self Self super")],
    ["type", words("bool char str u8 u16 u32 u64 u128 usize i8 i16 i32 i64 i128 isize f32 f64")],
    ["function", /[A-Za-z_]\w*!?(?=\s*(?:\(|::<))|[a-z_]\w*!/],
    ["type", /\b[A-Z]\w*/],
    identifier,
    operator,
    punctuation
  ]
}

/**
 * SQL, also `postgresql`, `postgres`, `sqlite` and `mysql`. Keywords
 * match in any case.
 *
 * @since 0.9.0
 * @category grammars
 */
export const sql: Grammar = {
  name: "sql",
  aliases: ["postgresql", "postgres", "psql", "pgsql", "sqlite", "mysql"],
  rules: [
    ["comment", /--.*/],
    blockComment,
    ["string", /'(?:''|[^'])*'?/],
    ["property", /"(?:""|[^"])*"?/],
    ["string", /\$(\w*)\$[\s\S]*?(?:\$\1\$|$)/],
    ["variable", /\$\d+|:\w+|\?/],
    number,
    [
      "keyword",
      words(
        `select from where and or not insert into values update set delete create table view index drop alter add
        column primary key foreign references unique check default constraint join inner left right full outer cross
        on using group by order having limit offset as distinct union all intersect except case when then else end
        exists in is like ilike between returning with recursive begin commit rollback transaction grant revoke if
        cascade asc desc nulls first last over partition window function returns language trigger`,
        "i"
      )
    ],
    ["constant", words("null true false", "i")],
    [
      "type",
      words(
        "int integer bigint smallint serial bigserial text varchar char boolean bool date time timestamp timestamptz interval numeric decimal real double precision json jsonb uuid bytea",
        "i"
      )
    ],
    call,
    identifier,
    ["operator", /[-+*/%=<>!|&~^:]+/],
    punctuation
  ]
}

/**
 * Every built-in grammar. Pass only the ones you need to
 * `regexHighlighter` to keep the rest out of a bundle.
 *
 * @since 0.9.0
 * @category grammars
 */
export const allGrammars: ReadonlyArray<Grammar> = [javascript, typescript, json, css, html, shell, python, rust, sql]
