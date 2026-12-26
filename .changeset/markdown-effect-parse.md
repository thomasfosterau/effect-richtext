---
"@thomasfosterau/effect-richtext": minor
---

**Breaking:** `/Markdown` parses with `@thomasfosterau/effect-document` instead of markdown-it. effect-document is now a dependency rather than an optional peer. A parser is now configured by rules for the nodes of a syntax tree, and `markdown-it` is no longer a dependency. The default parsers and the serializers are used as before.

To migrate a custom parser:

- `new MarkdownParser(schema, tokenizer, tokens, options)` is `new MarkdownParser(schema, rules, options)`. The dialect is in the options: `{ extensions: { tables: true, … } }`.
- Rules are keyed by the types of [mdast](https://github.com/syntax-tree/mdast), such as `list`, `listItem`, `thematicBreak`, `code`, `inlineCode` and `emphasis` (and `softBreak`), not by token names. `getAttrs` is given the node and its parent. A rule can also be a function that adds to the document itself. `parser.tokens` is `parser.rules`, and `noCloseToken` is gone.
- `gfmTokenizer` is gone, and `gfmParser`'s `tokens` option is `rules`.
- In `/FlatList`, `listMarkdownTokens` is `listMarkdownRules`; turn on the `taskListItems` extension with it.
- In `/Maths`, `mathMarkdownIt` and `mathMarkdownTokens` are `mathMarkdownRules`; turn on the `math` extension with it, or pass it to `gfmParser` as `rules`.
- markdown-it plugins no longer apply.

Some Markdown reads differently, mostly closer to the specs:

- Documents that nest more than 200 deep fail with a `MarkdownError`. The `maxDepth` and `maxLength` options set the limits.
- A link whose URL the policy refuses, such as `[a](javascript:b)`, is read as its text, not as its source.
- International host names in URLs are percent-encoded, not turned into Punycode.
- In GFM, `~one~` tilde strikes through as two do, tables may have a single column, and autolink literals end where the GFM spec says.
- `$$x$$ and more` on a line is maths in text, not a block that takes in what follows.
- Raw HTML is still text, unless the parser has a rule for `html`.
