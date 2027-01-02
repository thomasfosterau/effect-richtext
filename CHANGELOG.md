# @thomasfosterau/effect-richtext

## 0.15.4

### Patch Changes

- [#322](https://github.com/thomasfosterau/effect-richtext/pull/322) [`b64273d`](https://github.com/thomasfosterau/effect-richtext/commit/b64273d81a77f992f73e9fa8a944ef5cbe5a0e3c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Html.makeDocument()`'s parser closes a table at `</table>` when its last cell or caption was left open, as browsers do. What followed the table used to end up inside that cell.

## 0.15.3

### Patch Changes

- [#320](https://github.com/thomasfosterau/effect-richtext/pull/320) [`c3cfe0c`](https://github.com/thomasfosterau/effect-richtext/commit/c3cfe0c61abbde19305bca3618a80c75386cd9cc) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The Markdown serializer no longer lets a value end the construct it is written in, which could let raw HTML through. In link and image titles and code block info strings, backslashes and character references are escaped, and line breaks (and backticks in an info string) are written as references, so these read back as they were. A line break in inline code is written as a space, which is how Markdown reads it, and a carriage return in text counts as a line break.

## 0.15.2

### Patch Changes

- [#318](https://github.com/thomasfosterau/effect-richtext/pull/318) [`22761e3`](https://github.com/thomasfosterau/effect-richtext/commit/22761e3f0d07e6855ad03134644ab64ca2344369) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Bundlers now drop the parts of the library an app doesn't use: the calls each module makes while loading are marked pure.

## 0.15.1

### Patch Changes

- [#314](https://github.com/thomasfosterau/effect-richtext/pull/314) [`c98d133`](https://github.com/thomasfosterau/effect-richtext/commit/c98d1337221f4be2005290d13a25c08013b31579) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The `RangeError` that `compat/state` and `compat/transform` throw from `Selection.jsonID` and `Step.jsonID` carries the original error as its `cause`.

- [#314](https://github.com/thomasfosterau/effect-richtext/pull/314) [`815fe83`](https://github.com/thomasfosterau/effect-richtext/commit/815fe833e535d09187c3c9df2b04b7983d416afb) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/HtmlParser` needs `@thomasfosterau/effect-xml` 0.8.2 or later. With 0.8.0 it moved the items of a definition list inside another, as in `<dl><dd><dl><dt>a</dt></dl></dd></dl>`, into the outer list.

- [#317](https://github.com/thomasfosterau/effect-richtext/pull/317) [`982cafb`](https://github.com/thomasfosterau/effect-richtext/commit/982cafbaeb612101eb1ff694f833299f86015515) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged. `BlockIdString` and the native manifest schemas (`AttrManifest`, `NodeManifest`, …) are now also exported as types.

## 0.15.0

### Minor Changes

- [#310](https://github.com/thomasfosterau/effect-richtext/pull/310) [`6cae8d0`](https://github.com/thomasfosterau/effect-richtext/commit/6cae8d05724c4de8473490511fbafc6da20f8c94) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/HtmlParser` module: an HTML parser that builds the tree a browser builds, for use where there is no DOM. Pass it to `/Html`'s functions: `fromHTML(schema, html, { htmlParser: HtmlParser.make() })`. It repairs misnested formatting, and moves text out of tables, as browsers do. It needs `@thomasfosterau/effect-xml`, a new optional peer dependency. Without it, `/Html` parses as before.

## 0.14.0

### Minor Changes

- [#308](https://github.com/thomasfosterau/effect-richtext/pull/308) [`6368ca0`](https://github.com/thomasfosterau/effect-richtext/commit/6368ca0b1069b1451b28afaa689fe56a27e62018) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - **Breaking:** `/Markdown` parses with `@thomasfosterau/effect-document` instead of markdown-it. effect-document is now a dependency rather than an optional peer. A parser is now configured by rules for the nodes of a syntax tree, and `markdown-it` is no longer a dependency. The default parsers and the serializers are used as before.
  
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

### Patch Changes

- [#311](https://github.com/thomasfosterau/effect-richtext/pull/311) [`b1e501b`](https://github.com/thomasfosterau/effect-richtext/commit/b1e501b3bfc050e8fd01ffb55e54994a1186dda3) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `DocJSONSchema` and `NodeJSONSchemaOf` accept a node with thousands of children. Checking its content expression recursed once per child, so a long document overflowed the stack and the check threw.

## 0.13.0

### Minor Changes

- [#306](https://github.com/thomasfosterau/effect-richtext/pull/306) [`6111036`](https://github.com/thomasfosterau/effect-richtext/commit/61110362adcf3c3e61c82f4919a890259e1a9135) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/Pandoc` module: `Pandoc.codec(schema)` is a `Schema` between a document and the `Document` of `@thomasfosterau/effect-document`, a new optional peer dependency whose document model is Pandoc's. Its readers and writers then take the document to Pandoc's JSON, and to and from Word and other formats. Nodes are matched by role, with footnotes, tasks, tables with merged cells and `/Maths` included, and typed handlers for the rest.

## 0.12.0

### Minor Changes

- [#295](https://github.com/thomasfosterau/effect-richtext/pull/295) [`4c6162e`](https://github.com/thomasfosterau/effect-richtext/commit/4c6162e69a9d1bc4d428c8165966e4dddd788238) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/Changeset` module: a port of prosemirror-changeset 2.5.0 for tracked changes and suggestions. It records what edits inserted and deleted, with data such as an author for each stretch, simplifies the changes for display, and has a schema (`ChangeJSON`) for storing them. New `diff` in `/Transform`: the steps that turn one revision of a document into another, by character or by word.

- [#303](https://github.com/thomasfosterau/effect-richtext/pull/303) [`94ad166`](https://github.com/thomasfosterau/effect-richtext/commit/94ad166182add6536c1c0576a629f524954e480c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/PortableText` and `/EffectMarkdown` modules convert documents to and from two more JSON formats. `PortableText.codec(schema)` is a `Schema` between a document and Portable Text, with its styles, lists, decorators, link annotations and common objects matched by role, and options for your own, including custom blocks that hold content. `EffectMarkdown.codec(schema)` is one between a document and the encoded form of `effect/ui/html`'s `Markdown.Document`, with a codec for each island. Both fail with the path of anything they can't convert, and neither needs another package.
  
  `Mdast.codec`'s handlers for marks are now given the same state as those for nodes.

- [#295](https://github.com/thomasfosterau/effect-richtext/pull/295) [`ebe4931`](https://github.com/thomasfosterau/effect-richtext/commit/ebe4931000badbfcd9bdce7f776e052fd46bda7d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/Search` module: a port of prosemirror-search, with `SearchQuery`, a `search` plugin that highlights matches, the find and replace commands, and `getMatchStatus` for a "2 of 5" label. New `/TextProjection` module: a document's plain text with a map from text offsets to document positions and back, and each block's id, for search indexes, spell checkers and models.

- [#300](https://github.com/thomasfosterau/effect-richtext/pull/300) [`647c44d`](https://github.com/thomasfosterau/effect-richtext/commit/647c44db7b0eb704b417d0e975d5006ab575f38a) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/Mdast` and `/Hast` modules convert documents to and from the syntax trees of the unified ecosystem, so that remark and rehype plugins can work on them. `Mdast.codec(schema)` is a `Schema` between a document and an mdast tree, for CommonMark and GitHub Flavored Markdown on any schema whose types play the matching roles, with typed handlers to replace or add node types. `Hast.fromDoc` renders a document as a hast tree through its schema's `toDOM`, and `Hast.toDoc` reads one through its parse rules. Neither needs a unified package or a DOM.

### Patch Changes

- [#304](https://github.com/thomasfosterau/effect-richtext/pull/304) [`c99bd49`](https://github.com/thomasfosterau/effect-richtext/commit/c99bd495681d7978eca2dc51d7deaa3aef1429ca) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/History` now puts the cursor at the change when it is redone, or undone again, as prosemirror-history 1.5.2 does, rather than where the cursor was when it was last undone or redone.

- [#305](https://github.com/thomasfosterau/effect-richtext/pull/305) [`cbbdcab`](https://github.com/thomasfosterau/effect-richtext/commit/cbbdcabb2dbe07293c4464d77f1f4d228fd20292) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The Markdown serializers no longer write some documents as text that reads back differently:
  
  - emphasis that touches both other emphasis and a letter, as in `**b***c*d`, no longer loses its marks;
  - a quote, code block or heading in an item of a tight list follows without a blank line, which made the list loose;
  - lists that hold nothing but each other no longer read as a horizontal rule, nor a line of `=` after a hard break as a heading;
  - `_` beside another `_` is escaped unless the run is within a word;
  - control characters are written as they are, since a reference to one reads as U+FFFD.

## 0.11.0

### Minor Changes

- [#291](https://github.com/thomasfosterau/effect-richtext/pull/291) [`dde497b`](https://github.com/thomasfosterau/effect-richtext/commit/dde497b6c06f48528a06e5116ff80a53f160d24e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New `/Collab` module: a port of prosemirror-collab (`collab`, `sendableSteps`, `receiveTransaction`, `getVersion`), a `CollabAuthority` service with an in-memory layer, a schema for the messages a transport carries, and `connect`, which keeps an editor in sync with an authority. `compat/collab` offers prosemirror-collab's own API.

- [#293](https://github.com/thomasfosterau/effect-richtext/pull/293) [`a3486be`](https://github.com/thomasfosterau/effect-richtext/commit/a3486be9308ee3fcee0bdae756519b2d0b5f2d4e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - GitHub Flavored Markdown in `/Markdown`: `gfmParser` and `gfmSerializer` read and write strikethrough, tables with column alignment, task list items, autolink literals and footnotes, on `gfmSchema` or any schema whose types play the matching roles. `Role` gains `strikethrough`, `taskItem`, `footnoteReference` and `footnoteDefinition`. The default parser and serializer are unchanged.

### Patch Changes

- [#289](https://github.com/thomasfosterau/effect-richtext/pull/289) [`434a3f2`](https://github.com/thomasfosterau/effect-richtext/commit/434a3f20acae7359a3ae68d19749d662670200c9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Maths' TeX parser and printer, and the built-in code highlighter's JavaScript, TypeScript, CSS and HTML grammars, now take time proportional to the input. A few tens of kilobytes of repeated text could block for seconds.

- [#298](https://github.com/thomasfosterau/effect-richtext/pull/298) [`7490cc2`](https://github.com/thomasfosterau/effect-richtext/commit/7490cc201396de2161155f55b90cbc7c86ebf560) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Fix `replace` and `delete` throwing "doesn't fit in" for a range that ends in a node its parent can't start with, such as a code block after the first paragraph of a list item.

## 0.10.0

### Minor Changes

- [#279](https://github.com/thomasfosterau/effect-richtext/pull/279) [`06e0c60`](https://github.com/thomasfosterau/effect-richtext/commit/06e0c609ed57ee4dc6cf0667bcb99c17661ec877) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Annotation`: W3C Web Annotation selectors for document ranges. `describe` turns a range into a quote, a position and, for blocks with ids, fragment selectors; `anchor` finds them again after edits, following a block when it moves and falling back to fuzzy text matching. Selectors made from the rendered page with effect-platform-browser's `TextSelection` anchor in the document and the other way round. `mapRange` keeps a range in step with transactions, and the `highlights` plugin draws and maps annotation highlights. Needs the new optional peer `@thomasfosterau/effect-ext` (^0.13.0), which needs `effect` ^4.2.

### Patch Changes

- [#282](https://github.com/thomasfosterau/effect-richtext/pull/282) [`445a538`](https://github.com/thomasfosterau/effect-richtext/commit/445a538eff79135a580617ff16e32e0a33530699) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Markdown: a price no longer joins later maths, so in `From $5 to $10, $x^2$` only `x^2` is maths. Highlighted code: `highlightSerializer` no longer repeats a `language-*` class the base serializer already wrote.

## 0.9.2

### Patch Changes

- [#275](https://github.com/thomasfosterau/effect-richtext/pull/275) [`a85000b`](https://github.com/thomasfosterau/effect-richtext/commit/a85000bcc6b5fa9b637e770dc0c098164f0faad7) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Round-trip `em` and `strong` marks when their Markdown delimiters meet other emphasis runs, links, images, code spans, or punctuation. Choose flanking-safe delimiters and preserve shared link and code marks across inline boundaries.

## 0.9.1

### Patch Changes

- [#272](https://github.com/thomasfosterau/effect-richtext/pull/272) [`9621efb`](https://github.com/thomasfosterau/effect-richtext/commit/9621efbf3ee53a92d479a10905fa4f3e868c3e09) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Restrict `data:` URLs admitted by URL policies and the stock image schemas to PNG, JPEG, GIF, WebP and AVIF raster images. Reject standalone DOM comment data that could break out of HTML comment serialization, including `--`, leading `>` or `->`, and trailing `-`.

## 0.9.0

### Minor Changes

- [#260](https://github.com/thomasfosterau/effect-richtext/pull/260) [`8a1ef96`](https://github.com/thomasfosterau/effect-richtext/commit/8a1ef963397c678b442c4a9deb0ec64af6b21044) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/CodeHighlight`: syntax highlighting for code blocks. A `Highlighter` turns code in a language into tokens, so a host can plug in any engine; `regexHighlighter` with small built-in grammars (JavaScript, TypeScript, JSON, CSS, HTML, shell, Python, Rust, SQL) is the default, each grammar its own export. `codeHighlight` highlights code blocks in the editor as decorations that follow edits, `highlightSerializer` writes token spans with stable `tok-*` classes into HTML so pages need no script, `codeBlockSpec` is a code block with a `language` attribute, and `defineCodeHighlight` adds both to an `/Extensions` editor. `languageOf` also reads the Markdown schema's fence info string.

- [#263](https://github.com/thomasfosterau/effect-richtext/pull/263) [`92c9ca2`](https://github.com/thomasfosterau/effect-richtext/commit/92c9ca2ab442d0a3cac933f09e9c6b5619e10b67) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Embed`: transclusion nodes (another document, or one block of it by its block id) and link card nodes (a URL as a preview card). The host resolves them through the `EmbedResolver` service. `resolveEmbeds` resolves a document's embeds and those of the content they show, refusing transclusions that would show a document inside itself (`TransclusionCycle`) or nest too deep, and `checkTransclusion` refuses such a reference before it is saved. `embedSerializer`, `embedsToHTML` and `resolveToHTML` render the resolved content and previews, or a fallback link that parses back to the node. `EmbedView` shows a placeholder while it resolves. `embedToMarkdown` writes embeds as links, and `defineEmbeds` adds the nodes and view to an editor. Link card URLs and preview images follow the URL policy.

- [#254](https://github.com/thomasfosterau/effect-richtext/pull/254) [`e3fb52b`](https://github.com/thomasfosterau/effect-richtext/commit/e3fb52be594f37b6e8452ee3076b3efa4e5a3485) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The Markdown schema is now built from `SchemaBasic`'s and `SchemaList`'s specs, so its nodes and marks play the shared roles (`Native.renderJSON` and role-based serializers now see its headings, links, lists and the rest; a code block's language is the first word of its info string). `makeSchema({ link, image })`, `makeNodes` and `makeMarks` build one with its own link and image URL policies. Its blockquote is now `defining`, like `SchemaBasic`'s.
  
  Heading `level` in `SchemaBasic` and the Markdown schema must now be an integer from 1 to 6. A stored document with another level no longer loads: clamp the level in your next document version's migration step. `compat/schema-basic` is unchanged.

- [#259](https://github.com/thomasfosterau/effect-richtext/pull/259) [`ed6f692`](https://github.com/thomasfosterau/effect-richtext/commit/ed6f6929490ab6e18db3a31b762fadda8af30d22) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Maths`: maths stored as a typed AST (`MathNode`), parsed from TeX and printed back, rendered as MathML with a TeX annotation, and read back from MathML. It adds `math_inline` and `math_block` nodes, Markdown `$…$` and `$$…$$` support for markdown-it and the serializer, input rules, a node view that edits the TeX in place, and `defineMaths()` for `/Extensions`.

- [#257](https://github.com/thomasfosterau/effect-richtext/pull/257) [`288047f`](https://github.com/thomasfosterau/effect-richtext/commit/288047fcc0b3bf7e5d62f5831e736e19b0881f13) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Native.renderJSON` applies the URL policy to role views: an unsafe link `href` or image `src` (such as `javascript:` or `file:`) becomes `null`. Pass `{ urlPolicy }` to change it; it defaults to `UrlPolicy.safe`. The Kotlin, Swift and .NET renderers gain a `UrlPolicy` and render a link outside it as plain text and an image outside it as its alt text.

- [#253](https://github.com/thomasfosterau/effect-richtext/pull/253) [`eeefca0`](https://github.com/thomasfosterau/effect-richtext/commit/eeefca09ed7ef3dffd0ab4b63c47db43935b4e22) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/BlockId`: stable block ids that survive edits, splits, joins, copies and pastes, so links can point at a block. `withBlockIds` adds an `id` attribute to a schema's block nodes (rendered as an HTML `id` and parsed back), `blockIdPlugin` keeps ids present and unique as a document is edited, and `find`, `ids`, `duplicates`, `assign`, `UniqueBlockIds` and `migrate` look ids up, check them and fill them into stored documents. `markdownNodes` and `fromMarkdownMarkers` write and read ids as `^id` markers at the end of paragraphs and headings.

- [#255](https://github.com/thomasfosterau/effect-richtext/pull/255) [`53efa0b`](https://github.com/thomasfosterau/effect-richtext/commit/53efa0bb04a11f3cb0eb6b3767b126e385fd9941) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/UrlPolicy`, and apply `UrlPolicy.safe` by default to the links and images (any node or mark that plays `Role.link` or `Role.image`) in documents from `DocFromJSON`, `Html.fromHTML` / `parse` / `parseSlice`, `MarkdownParser` and the view's clipboard, and in `Html.toHTML` / `serialize` output. `safe` admits relative URLs, `http:`, `https:`, `mailto:` and `tel:` in links, plus `data:` in images. A refused link mark is dropped (its text kept) and a refused link or image node removed; `DocFromJSON(schema, { onDisallowed: "fail" })` fails instead.
  
  This changes behaviour: a document with, say, an `ftp:` link now loses that link on load and on output. Pass `urlPolicy: UrlPolicy.make({ schemes: [...] })` (or `clipboardUrlPolicy` on the view, or a fourth `MarkdownParser` argument) to widen it, or `UrlPolicy.unrestricted` for the old behaviour. The Markdown schema's `link` mark and `image` node now play `Role.link` and `Role.image`.

### Patch Changes

- [#252](https://github.com/thomasfosterau/effect-richtext/pull/252) [`b408951`](https://github.com/thomasfosterau/effect-richtext/commit/b40895105d53efaac5ba645aabf4e5581be22a7f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Parsing and validation fixes.
  
  - HTML parsing reads integer attributes (`<ol start>`, a cell's `colspan` and `rowspan`) as browsers do, taking leading digits and falling back to the default, instead of failing the whole parse on a value like `start="x"`.
  - The standalone HTML parser ends `<!-->` and `<!--->` as empty comments instead of swallowing the text up to the next `-->`.
  - `ResolvedPos.blockRange` applies its predicate when `other` is before the position.
  - `DocJSONSchema` / `NodeJSONSchemaOf` say where content fails its content expression (`list_item can't hold blockquote here; expected paragraph`, at the child's path) and which marks broke a mark set, instead of `Expected <filter>`.

- [#251](https://github.com/thomasfosterau/effect-richtext/pull/251) [`8a0bb34`](https://github.com/thomasfosterau/effect-richtext/commit/8a0bb340fa497b3dd49cb1de1523ec2bb3b3f2e7) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Markdown round-trips more documents and runs in linear time.
  
  - The serializer escapes entity references (`&amp;`), autolinks and tags (`<…`), `N)` list markers, a paragraph's leading whitespace (as `&[#32](https://github.com/thomasfosterau/effect-richtext/issues/32);`), and line-start text after a hard break.
  - Two adjacent lists of the same kind are written with different markers (`*` / `+`, `.` / `)`), so they stay two lists.
  - Inline code that starts and ends with a space keeps both spaces.
  - `defaultRoleSerializers` covers the `bulletList`, `orderedList`, `listItem` and `mention` roles.
  - The parser keeps an image's whole alt text and an ordered list that starts at 0.
  - Serializing and parsing long documents no longer take quadratic time: the serializer's output is kept in chunks, and the parser and the hard-break serializers no longer copy the rest of a stream or a paragraph at each list or break.
  - A line that is only `+`, and a heading's trailing `#` run (which would close the heading), are escaped; so is an `!` before a link when a backslash precedes it.

## 0.8.1

### Patch Changes

- [#249](https://github.com/thomasfosterau/effect-richtext/pull/249) [`588c10f`](https://github.com/thomasfosterau/effect-richtext/commit/588c10f4442aa1f320e64e5c0514e20fa40b3572) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Reject element and attribute names that would change the structure of serialized HTML. `DOMSerializer.renderSpec` (and so `Html.toHTML`) fails with a `DOMSpecError` for a `toDOM` tag or attribute name that is empty or contains whitespace, `/`, `>`, `"`, `'`, `=` or `<`, and the built-in DOM (`Html.makeDocument`) throws an `InvalidCharacterError` from `createElement`, `createElementNS`, `setAttribute` and `setAttributeNS` for such a name, as browsers do, instead of writing it into the HTML verbatim. Parsing HTML is unchanged.

- [#249](https://github.com/thomasfosterau/effect-richtext/pull/249) [`588c10f`](https://github.com/thomasfosterau/effect-richtext/commit/588c10f4442aa1f320e64e5c0514e20fa40b3572) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Svelte: `Editor` keeps `editor.state` up to date after `editor.setProps({ plugins })`. It now follows the view with `view.subscribe` instead of a plugin that a new plugin list replaced.

## 0.8.0

### Minor Changes

- [#233](https://github.com/thomasfosterau/effect-richtext/pull/233) [`207598a`](https://github.com/thomasfosterau/effect-richtext/commit/207598aa597dabb952788b4a6e45ecff7cb633b8) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `FlatList`: indent, dedent and splitting a list for a block node selection no longer need the `list` spec to give `kind` a default, so a schema can require every stored list to name its kind. A list node these commands add takes the `kind` (and `splittable` attributes) of the closest list around it, instead of the spec's defaults: when dedenting an item out of an ordered list wraps the blocks that followed it in a new list, that list is ordered, not a bullet list.
  
  `FlatList` adds `createSafariInputMethodWorkaroundPlugin` (ported from prosemirror-safari-ime-span), which `createListPlugins` now includes: it keeps Safari's IME from losing text composed at the start of an empty list item. `createListRenderingPlugin` now moves a selection read from the DOM out of a collapsed list's hidden content.
  
  `EditorView` gains prosemirror-view's `adjustSelectionFromDOM` prop, which checks and can adjust a selection read from the DOM; the `compat/view` facade passes it through.

## 0.7.0

### Minor Changes

- [#227](https://github.com/thomasfosterau/effect-richtext/pull/227) [`5e74132`](https://github.com/thomasfosterau/effect-richtext/commit/5e74132383f8b2af3d6b0e5b15d937de6a062a47) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/FlatList`, a port of prosemirror-flat-list: a single `list` node (`kind` bullet, ordered, task or toggle, with `order`, `checked` and `collapsed`) that reads and writes the same JSON as prosemirror-flat-list, so documents stored by it or by ProseKit's list extension load unchanged. It brings the list commands (`createToggleListCommand`, `createWrapInListCommand`, `createUnwrapListCommand`, `createIndentListCommand`, `createDedentListCommand`, `createSplitListCommand`, `createMoveListCommand`, `createToggleCollapsedCommand`, `protectCollapsed`), `listKeymap`, `listInputRules`, the DOM spec, parse rules, node view, click and clipboard plugins (`createListPlugins`), `flatListCSS`, Markdown rules (`listToMarkdown`, `listMarkdownTokens`), `migrateDocJSON` for nested `bulletList` / `orderedList` / `taskList` documents, and `defineFlatList()` for `/Extensions`, whose `toggleList`, `indentList`, `dedentList` and related commands an editor gets as `editor.commands.*`.

- [#213](https://github.com/thomasfosterau/effect-richtext/pull/213) [`f24761d`](https://github.com/thomasfosterau/effect-richtext/commit/f24761dc1430f8f576a6fa834825f32d6924b8df) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Harden the stock schemas and the built-in HTML parser against untrusted content.
  
  - The stock `link` and `image` specs (`SchemaBasic`, `compat/schema-basic` and the Markdown schema) check URLs with the new `Model.isSafeUrl`. A link's `href` must be relative or `http:`, `https:` or `mailto:` (`Model.linkUrlSchemes`). An image's `src` must be relative or `http:`, `https:` or `data:` (`Model.imageUrlSchemes`). A URL outside the policy is not parsed from HTML and not rendered, so `javascript:` links in pasted HTML or stored documents no longer reach `Html.toHTML` or the view. To admit other schemes, use `SchemaBasic.linkSpec({ allowedSchemes })` and `SchemaBasic.imageSpec({ allowedSchemes })`.
  - The Markdown serializer escapes `\`, `<` and `>` in link and image destinations and percent-encodes spaces and control characters, and writes an autolink only for a URL that can't break out of `<…>`.
  - The built-in HTML parser (`Html.makeDocument`) runs in linear time on hostile input: repeated attributes are dropped in one pass, an element keeps at most 1024 attributes, and nesting stops at 512 levels, after which elements become siblings as in browsers. `makeDocument({ maxAttributes, maxDepth })` changes the limits. The DOM parser trims trailing whitespace without a backtracking regex.
  - Table cells' `colspan` and `rowspan` are now whole numbers from 1 to 1000 (`tableNodes({ maxCellSpan })`, `Tables.defaultMaxCellSpan`). Breaking: a stored document with a larger or fractional span no longer validates. A span outside the range in parsed HTML is read as 1.

## 0.6.0

### Minor Changes

- [#190](https://github.com/thomasfosterau/effect-richtext/pull/190) [`8bbdf40`](https://github.com/thomasfosterau/effect-richtext/commit/8bbdf400408ec816ff60b73d7994a5c84cd2252c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Native`, for renderers and editors in Swift, Kotlin or C#: `manifest(schema)` describes a schema as JSON (content expressions compiled to automata, mark rules, node flags, attributes and roles, with `SchemaManifest` as its Effect Schema), and `renderJSON(node)` writes a document's JSON with each node's and mark's role views under `roles`, `Option` fields as their value or null. Add `Role.bulletList`, `Role.orderedList` (`start`) and `Role.listItem` to the core catalog; `SchemaList`'s nodes play them.

## 0.5.0

### Minor Changes

- [#178](https://github.com/thomasfosterau/effect-richtext/pull/178) [`b5decb3`](https://github.com/thomasfosterau/effect-richtext/commit/b5decb39ebd3c738a262de8386272cd030f5c8f0) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Autocomplete`: an `autocomplete` plugin that tracks a query typed after a trigger such as `@` or `[[` (`charTrigger`, or `trigger` with a pattern), decorates it, and hands the menu keys to the UI while it is open, with `getQuery`, `closeQuery` and `replaceQuery`.

- [#176](https://github.com/thomasfosterau/effect-richtext/pull/176) [`e6131c2`](https://github.com/thomasfosterau/effect-richtext/commit/e6131c20a6e4ec14deb5710b0b6abbfe6e68fc9b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Model.DocJSONSchema(schema)` derives a structural Effect `Schema` for a document schema's JSON: nodes and marks typed by name (`TypedDocJSON`, `TypedNodeJSON`), attributes checked and decoded by their Schemas, content checked against each content expression, and marks checked against the parent and the mark set. It is built lazily, cached per schema, and converts to a JSON Schema with `Schema.toJsonSchemaDocument`. `Model.NodeJSONSchemaOf(schema, name)` does the same for one node type.

- [#177](https://github.com/thomasfosterau/effect-richtext/pull/177) [`c64ed15`](https://github.com/thomasfosterau/effect-richtext/commit/c64ed155ec5a00474f02880de9b715b0894cd484) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Model.Migration` versions stored documents. `Migration.versioned({ version, steps, document })` pairs a document codec with the consumer's integer version and the steps from older versions: its `codec` decodes `{ version, doc }` stored at any version the steps reach and encodes at the current one, and `at(version)` gives the codec for one version. A step (`Migration.step`) is an Effect Schema transformation, or a list of node rewrites (`renameNode`, `renameMark`, `mapAttrs`, `mapMarks`), so extensions can export the rewrites for their own nodes. It is plain JSON and runs without a DOM.

- [#184](https://github.com/thomasfosterau/effect-richtext/pull/184) [`27e19a5`](https://github.com/thomasfosterau/effect-richtext/commit/27e19a5087d2a8a94de815bff91ad7e18ad6198b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/Extensions` adds `requireRoles(roles, extension)`, which declares the roles an extension needs. `createEditor` and `createEditorUnsafe` reject at compile time an extension whose schema plays none of the types for a required role, and fail with `SchemaDefinitionError("Missing role: …")` at runtime when the check was widened away.

- [#174](https://github.com/thomasfosterau/effect-richtext/pull/174) [`2df5a9c`](https://github.com/thomasfosterau/effect-richtext/commit/2df5a9c27ee03f03f1f3fc603fb75c62d074711e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/Html` serializes and parses HTML without a DOM. `Html.makeDocument()` returns a small built-in `Document` (an HTML parser, the standard's HTML serialization and CSS selector matching), and `toHTML`, `fromHTML` and `HtmlEnvironment.layerGlobal` fall back to it where there is no global `document`, so they run in Cloudflare Workers, Node and Deno without linkedom or happy-dom. `HtmlEnvironment.layerStandalone` provides one. `MissingDocumentError` is no longer raised and is deprecated.

- [#183](https://github.com/thomasfosterau/effect-richtext/pull/183) [`5a6ecfd`](https://github.com/thomasfosterau/effect-richtext/commit/5a6ecfd08c5673c8f32d617431bffdec3cd7e283) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The Markdown serializer can serialize node and mark types by the roles they play.
  
  - `MarkdownSerializerOptions.roles` takes entries built with `nodeRole` and `markRole`. A type with no entry of its own by name is serialized by the entry for the first role it plays.
  - `defaultMarkdownSerializer` falls back on `defaultRoleSerializers`, so a schema whose types play the core roles serializes whatever it names them. A node that plays `Role.link` (a note link, say) is written as `[title](href)`.
  - Nodes that play `Role.hardBreak` count as hard breaks, beside `hardBreakNodeName`.

- [#181](https://github.com/thomasfosterau/effect-richtext/pull/181) [`c08fe68`](https://github.com/thomasfosterau/effect-richtext/commit/c08fe68f055258a39a63e492324353bfb724826b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add roles and typed groups to `/Model`.
  
  - `Role`: a role is a named contract with a typed view, such as `Role.link` (`{ href, title }`). A node or mark spec plays roles through `roles: [Role.play(role, { get, set })]`, and a role can extend another (`Role.extend`). Generic code reads types through the roles they play (`Role.get`, `Role.plays`, `Role.typesOf`, `Role.find`) and creates them (`Role.primary`, `Role.build`). It never names a type. `SchemaBasic`'s nodes and marks play the core roles (`paragraph`, `heading`, `link`, `strong`, …).
  - `/Extensions`: `defineNodeRoles` and `defineMarkRoles` add roles to a type that another extension defines.
  - Typed groups: `NodeGroupNames` / `MarkGroupNames`, `schema.groups` / `schema.markGroups`, and `isInGroup` on nodes, node types and mark types. `isInGroup` now narrows to the group's types and rejects names that aren't groups of the schema.

- [#179](https://github.com/thomasfosterau/effect-richtext/pull/179) [`58f1af2`](https://github.com/thomasfosterau/effect-richtext/commit/58f1af21348b3d42cd9ec2313b7adb1fbbe64bb2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Svelte`, Svelte 5 bindings behind an optional `svelte` peer (5.29 or later): `Editor.make({ state, props?, context? })` mounts a view with its `attach` attachment and exposes `state` and `view` as reactive values, and `nodeView(Component, options?)` renders nodes with a Svelte component, placing editable content with the `content` attachment.

- [#182](https://github.com/thomasfosterau/effect-richtext/pull/182) [`364270b`](https://github.com/thomasfosterau/effect-richtext/commit/364270b8e62f76569a1dd1f29fbfbf98cd18c3be) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/Tables` finds table node types by role, so a schema can name its table nodes anything.
  
  - The core role catalog gains `Role.table`, `Role.tableRow`, `Role.tableCell` and `Role.tableHeader`.
  - A spec's `tableRole` (as prosemirror-tables specs give it) counts as playing the matching role.
  - `/Tables`' commands, plugins and `tableNodeTypes` read roles rather than `tableRole`, so node types that only declare `roles` work with them.

- [#180](https://github.com/thomasfosterau/effect-richtext/pull/180) [`cf2ee85`](https://github.com/thomasfosterau/effect-richtext/commit/cf2ee85d9e318c5dbc980fa8f55214c3c470d0a9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Add `/Tables`, a port of prosemirror-tables 1.8.5: `tableNodes` (the same `table`, `table_row`, `table_cell` and `table_header` JSON, with `colspan`, `rowspan` and `colwidth`), `TableMap`, `CellSelection`, the table commands (add, delete and move rows and columns, merge and split cells, toggle headers, `goToNextCell`, `deleteTable`), pasting cells, `fixTables`, `columnResizing`, `tableEditing` and `tablesCSS`, and `defineTable`, which adds all of it (with an `insertTable` command) to an `/Extensions` editor. Like `GapCursor`, it registers a selection class on import, so it is a subpath only and not re-exported from the root. Unlike prosemirror-tables, `addRowBefore` and `addRowAfter` fill the new row correctly next to a cell that spans rows and columns.

### Patch Changes

- [#172](https://github.com/thomasfosterau/effect-richtext/pull/172) [`69b3c52`](https://github.com/thomasfosterau/effect-richtext/commit/69b3c52657c49e75dbe08af61779f1e151e97ca8) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `compat/model`: `DOMSerializer.renderSpec` declares `dom: HTMLElement`, as prosemirror-model does, so code written against ProseMirror compiles against the facade.

## 0.4.0

### Minor Changes

- [#120](https://github.com/thomasfosterau/effect-richtext/pull/120) [`b3f2661`](https://github.com/thomasfosterau/effect-richtext/commit/b3f2661e21046b8cb8a710d36312dc29912abc5d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `MarkdownSerializer.serialize` now returns `Effect<string, MarkdownError>`, failing in the error channel when strict mode meets a node or mark type with no serializer, like `MarkdownParser.parse`. The throwing version is now `serializeUnsafe`:
  
  ```ts
  // before
  const text = defaultMarkdownSerializer.serialize(doc)
  // after
  const text = yield * defaultMarkdownSerializer.serialize(doc)
  // or, synchronously
  const text = defaultMarkdownSerializer.serializeUnsafe(doc)
  ```

- [#161](https://github.com/thomasfosterau/effect-richtext/pull/161) [`bd79820`](https://github.com/thomasfosterau/effect-richtext/commit/bd798204db46af10ac31b059e235c3ecb5af8844) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - **Breaking:** the core API has no `null`s left. A value that may be absent is an `Option`, and an argument or spec field that may be left out is optional (`x?: T`), never `T | null` or `T | undefined`. The compat facade keeps ProseMirror's `null`s and converts them at the boundary, so code written against `compat/*` is unaffected.
  
  - **Removed `…OrNull` twins.** `ContentMatch.matchTypeOrNull`, `matchFragmentOrNull`, `defaultTypeOrNull`, `fillBeforeOrNull` and `findWrappingOrNull`; `Node.nodeAtOrNull`; `ResolvedPos.nodeAfterOrNull`, `nodeBeforeOrNull`, `marksAcrossOrNull` and `blockRangeOrNull`; `NodeType.createAndFillOrNull` (now `createAndFillOption`); `DOMSerializer.serializeMarkOrNull`; `Mapping.getMirrorOrUndefined`; `Selection.findFromOrNull`; `TextSelection.$cursorOrNull`; `EditorState.storedMarksOrNull`; `GapCursor.findGapCursorFromOrNull`. Use the `Option` accessors. `DOMParser.matchTagOrNull` / `matchStyleOrNull` are now `matchTagIn` / `matchStyleIn`, returning an `Option`.
  - **Fields and results that are now `Option`s:** `StepResult.doc` / `failed`; `MapResult.recover`; `Slice.insertAt`; `ContentMatch.computeWrapping`; `NodeType.markSet`, `defaultAttrs`; `Extension.spec` / `priority`; `EditorView.dragging` (a `ViewDragging`), `domSelection()`, `runEffect()`, `someProp()`, `markCursor`, `cursorWrapper`, `trackWrites` and `lastSelectedViewDesc`; `Decoration.map`; the Markdown parser state's `addNode` / `closeNode` and the serializer state's `closed`.
  - **Hooks that now return an `Option`:** `appendTransaction`, `createSelectionBetween`, `clipboardTextParser`, `SplitNodeType` (`splitBlockAs`), `ParseOptions.ruleFromNode`, and the `getPos` passed to node views and widget decorations. The `decorations` prop returns a `DecorationSource` (`DecorationSet.empty` for none). Input rule handlers return a transaction or an `Option` of one.
  - **`null` arguments removed:** node and mark attributes (`create*`, `DocSchema.node`, `setNodeMarkup`, `setBlockType`, `wrapIn`, `wrapInList`, builders), `Fragment.from()`, `Mark.setFrom()`, `textBetween`, `ResolvedPos` depth arguments, `removeMark`, `Transaction.setStoredMarks()` (call it with no argument to clear), `EditorStateConfig.storedMarks`, `renderSpec`'s namespace, and `ViewPlace` (pass a no-op function for a detached view). `split` / `canSplit` take `typesAfter` as an array of `Option`s; `wrapRangeInList` takes an `Option` transaction.
  - **Other shapes:** a parse rule's `getAttrs` returns `Attrs | boolean` (`true` matches with the rule's own attributes); its `namespace` is an `Option` (absent: any namespace, `None`: no namespace). `DecorationAttrs` values are strings, `DOMSerializer` mark maps leave out the marks they don't render, and `Fragment.toJSON` / `Slice.toJSON` return an empty value rather than `null`.

- [#123](https://github.com/thomasfosterau/effect-richtext/pull/123) [`f963d1d`](https://github.com/thomasfosterau/effect-richtext/commit/f963d1d07b30b85cf852020ee48930e0d22af05a) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `/Reactive` adds `editorStateAtom(source)` and `selectAtom(source, f, eq?)`: read-only `effect/reactivity` atoms over a `StateRef` or `EditorObserver`, for UIs that render from atoms. Effect still marks the `Atom` API as unstable, so these may change with an Effect minor release.

- [#124](https://github.com/thomasfosterau/effect-richtext/pull/124) [`f777c95`](https://github.com/thomasfosterau/effect-richtext/commit/f777c95497850ba317642a520674c3e69b7884f2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `EditorStateConfig` takes a `clock` (default `Date.now`) that `state.tr` stamps `Transaction.time` from. States derived by `apply` and `reconfigure` keep it, and `reconfigure` and `fromJSON` accept one too. Pass a controllable clock to test time-dependent plugins such as the history's `newGroupDelay` grouping.

### Patch Changes

- [#143](https://github.com/thomasfosterau/effect-richtext/pull/143) [`9cf3f99`](https://github.com/thomasfosterau/effect-richtext/commit/9cf3f99761a87f63bc487660e77b6bd84800151e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Replace the core's `as any` casts with typed code. `ParseRule.skip` now also accepts a DOM node, which the view already passed to parse that node's content instead.

- [#131](https://github.com/thomasfosterau/effect-richtext/pull/131) [`c4483c7`](https://github.com/thomasfosterau/effect-richtext/commit/c4483c7e0a9262e82cdcf41c7e1cd3cb295527ca) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Empty node, mark and command maps in the extension and schema types are now written as an internal `NoKeys` alias instead of `{}`; the types are unchanged.

- [#141](https://github.com/thomasfosterau/effect-richtext/pull/141) [`bcf583f`](https://github.com/thomasfosterau/effect-richtext/commit/bcf583ffd235ae3850035f48f26a09d25278b94c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Brand every `Schema.TaggedError` class, so error classes with the same fields are no longer structurally interchangeable.

- [#138](https://github.com/thomasfosterau/effect-richtext/pull/138) [`d76b30c`](https://github.com/thomasfosterau/effect-richtext/commit/d76b30cfe6db331de835096b305891121021593d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `compat/*` fixes found by running TipTap and ProseKit on the facade: a `Selection` subclass can set `Sub.prototype.visible = false` (as prosemirror-gapcursor does, which failed on import), and commands read state-like objects through their public `doc`, `selection`, `storedMarks` and `tr` (as TipTap's chained commands pass them), instead of silently applying to the original state.

- [#156](https://github.com/thomasfosterau/effect-richtext/pull/156) [`eafcf81`](https://github.com/thomasfosterau/effect-richtext/commit/eafcf81ad971568c9de20862c7ba7346797aecf2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `compat/transform`'s `ReplaceStep` now has ProseMirror's static `MAP_BIAS`. Setting it to `-1` keeps an inserting step mapped over an insertion at the same position before that insertion; it reads and writes the core `ReplaceStep.MAP_BIAS`.

- [#126](https://github.com/thomasfosterau/effect-richtext/pull/126) [`d1c9db1`](https://github.com/thomasfosterau/effect-richtext/commit/d1c9db19d7a679df226784fffcb11f2fad01294d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Editor` commands no longer cast away the error channel of the dispatch they receive. A dispatch whose plugins fail now records the failure, skips the command's later dispatches, and fails the command when it finishes, as `StateRef.execute` already does. Before, the failure cut the command short partway through.

- [#152](https://github.com/thomasfosterau/effect-richtext/pull/152) [`6e8a98b`](https://github.com/thomasfosterau/effect-richtext/commit/6e8a98b275db78bff12adeb696f427d3f8e205aa) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Replace imperative loops with Effect `Array` and `Record` helpers across the package, keeping plain loops only on benchmarked hot paths. No API changes.

- [#125](https://github.com/thomasfosterau/effect-richtext/pull/125) [`d1bfb9d`](https://github.com/thomasfosterau/effect-richtext/commit/d1bfb9d81eceb02a8ba80ecb2c16485d479d35d9) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `MarkdownSerializerState.getEnclosingWhitespace` now returns the named `EnclosingWhitespace` type (exported from `/Markdown`), with the same shape as before.

- [#147](https://github.com/thomasfosterau/effect-richtext/pull/147) [`2d44a16`](https://github.com/thomasfosterau/effect-richtext/commit/2d44a16a7488c66c17f49527822f955faf4e99fa) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Code that used to fail with a `TypeError` on a missing value now checks for it. Commands return `false`, view and DOM helpers skip the step or fall back, and broken invariants throw the layer's own error (`TransformError`, `StepError`, `SelectionError`, `ViewError`, `MarkdownError`, `PositionError`) with a message. A parse rule whose `contentElement` selector matches nothing now parses the whole element.

- [#127](https://github.com/thomasfosterau/effect-richtext/pull/127) [`98f60e1`](https://github.com/thomasfosterau/effect-richtext/commit/98f60e1bf9580493bb0a65406dd63ad8d7c03402) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `DOMOutputSpec` now includes `string`, as ProseMirror's does. A string renders as a text node wherever a spec is rendered. Before, a string was accepted only at the top level of `renderSpec`, and the default `text` serializer cast its string to fit the type.

- [#130](https://github.com/thomasfosterau/effect-richtext/pull/130) [`a010663`](https://github.com/thomasfosterau/effect-richtext/commit/a01066315c1cfd4ffbc0f92514c219c9af6b1c3f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Internal: replace the remaining `typeof` checks with `Predicate` guards. No behaviour changes.

- [#142](https://github.com/thomasfosterau/effect-richtext/pull/142) [`0254344`](https://github.com/thomasfosterau/effect-richtext/commit/02543449d89923fe569af42d8f27ac3c51033ad6) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Rename shadowing locals and parameters, including `ContentExpr`'s type parameter (now `Names`) and the parameters of `TestBuilder.eq`. No behaviour changes.

- [#129](https://github.com/thomasfosterau/effect-richtext/pull/129) [`054116a`](https://github.com/thomasfosterau/effect-richtext/commit/054116a11106b445cd6e9ce1635934f885665efb) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `CommandSignature.signature` now returns `this["Return"]` instead of `unknown`, so the signature's return type is the one the signature declares.

- [#151](https://github.com/thomasfosterau/effect-richtext/pull/151) [`d2a3df7`](https://github.com/thomasfosterau/effect-richtext/commit/d2a3df7d65c986a68a2299e87a1712725d8f0482) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Internals of the commands, history, drop cursor, placeholder, input rules, state, Markdown and extensions modules use `Option` instead of `null` or `undefined`. The history state's `@internal` `prevRanges` is now an `Option`.

- [#122](https://github.com/thomasfosterau/effect-richtext/pull/122) [`378f859`](https://github.com/thomasfosterau/effect-richtext/commit/378f859bb8e206992aef7dc4f11fe72c9e1ce7ca) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `EditorState.fromJSON` now rejects an array with "Invalid input for EditorState.fromJSON", and `Selection.fromJSON` rejects a non-string `type` with "Invalid input for Selection.fromJSON", instead of failing later with a less specific error.

- [#149](https://github.com/thomasfosterau/effect-richtext/pull/149) [`8b40323`](https://github.com/thomasfosterau/effect-richtext/commit/8b4032308d86cf3abbe094f4942d2d32067a46f2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Type assertions are justified or removed throughout. `DOMParser` matches elements with the standard `Element.matches` only (no vendor-prefixed fallbacks), and the drop cursor no longer throws when the node beside it renders to a non-element.

- [#133](https://github.com/thomasfosterau/effect-richtext/pull/133) [`c50d829`](https://github.com/thomasfosterau/effect-richtext/commit/c50d8296c6f4f2796744041cd869cbcc286a2a01) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Mark.sameSet` (core and compat) and `DocSchema.make` / `makeUnsafe` now declare `this: void`. They can be passed around unbound, as `Model.make` already does.

- [#155](https://github.com/thomasfosterau/effect-richtext/pull/155) [`6812a51`](https://github.com/thomasfosterau/effect-richtext/commit/6812a5189c3519e9031e7099503b5ec31ce5d87a) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Replace unsafe type assertions with type guards where one can check the value: DOM nodes, shadow roots, mouse and drag events, Safari's composed selection ranges, and DOM output specs. Synthesised key events are now real `KeyboardEvent`s, and `coordsAtPos` fails with a `ViewError`, rather than a `TypeError`, if it meets a non-element where it expects one.

- [#128](https://github.com/thomasfosterau/effect-richtext/pull/128) [`4153f37`](https://github.com/thomasfosterau/effect-richtext/commit/4153f37bb64a617ae408fd9771a3578ee103c58d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `EditorStateConfig.clock` now defaults to Effect's default `Clock` rather than to `Date.now`; both read the same time. The view's input handling also reads timestamps from the state's clock, so a clock you pass in drives its timing checks (such as composition and key timing) as well as `Transaction.time`.

## 0.3.0

### Minor Changes

- [#103](https://github.com/thomasfosterau/effect-richtext/pull/103) [`58e8c66`](https://github.com/thomasfosterau/effect-richtext/commit/58e8c663074c13b42b3f9c0699e015e83c1faa79) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Adopt Effect's module layout. Each module now has a PascalCase subpath, and the package root re-exports each one as a namespace:
  
  ```ts
  import { EditorState } from "@thomasfosterau/effect-richtext/State"
  // or
  import { State } from "@thomasfosterau/effect-richtext"
  State.EditorState.create({ schema })
  ```
  
  | 0.2 subpath                                            | New subpath                                           |
  | ------------------------------------------------------ | ----------------------------------------------------- |
  | `/model`, `/transform`, `/state`, `/view`, `/view-css` | `/Model`, `/Transform`, `/State`, `/View`, `/ViewCss` |
  | `/keymap`, `/commands`, `/history`, `/inputrules`      | `/Keymap`, `/Commands`, `/History`, `/InputRules`     |
  | `/gapcursor`, `/dropcursor`, `/placeholder`            | `/GapCursor`, `/DropCursor`, `/Placeholder`           |
  | `/schema-basic`, `/schema-list`, `/test-builder`       | `/SchemaBasic`, `/SchemaList`, `/TestBuilder`         |
  | `/markdown`, `/html`, `/reactive`, `/extensions`       | `/Markdown`, `/Html`, `/Reactive`, `/Extensions`      |
  
  Migration: replace each lowercase subpath in your imports with its PascalCase name. The lowercase subpaths still resolve to the same files in this release, but are deprecated and will be removed in the next breaking release. `GapCursor` and `TestBuilder` register state when imported, so they are only on their own subpaths, not on the root. `compat/*` is unchanged.

### Patch Changes

- [#98](https://github.com/thomasfosterau/effect-richtext/pull/98) [`f080d3f`](https://github.com/thomasfosterau/effect-richtext/commit/f080d3fff280d0ef218fdd4d749eac48a735562b) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `html.serialize`, `html.parse`, `html.parseSlice`, `StateRef.make` and `EditorObserver.make` are now `Effect.fn` functions, so each run opens a tracing span named after the function and adds it to stack traces. Signatures are unchanged.

- [#98](https://github.com/thomasfosterau/effect-richtext/pull/98) [`2e7f120`](https://github.com/thomasfosterau/effect-richtext/commit/2e7f1204f2f9fdc3bca989d435c11411a49013cd) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `isModelError` is now `Schema.is` of the union of the model error classes, so it recognises instances of those classes only. Before, any object whose `_tag` named a model error passed.

- [#98](https://github.com/thomasfosterau/effect-richtext/pull/98) [`354a4c7`](https://github.com/thomasfosterau/effect-richtext/commit/354a4c7758b2bd3bc2469dd0e68c945fc7e4c815) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Export `NodeJSONSchema` from `/model`: the Effect `Schema` for a node's JSON shape, annotated with the `NodeJSON` identifier so `Schema.toJsonSchemaDocument` can derive a JSON Schema for stored documents.

- [#95](https://github.com/thomasfosterau/effect-richtext/pull/95) [`aeef354`](https://github.com/thomasfosterau/effect-richtext/commit/aeef354faad52b6ff0004011900ac53f2281f9d2) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `DocSchema.text` / `textUnsafe` now return a `TextNode` typed by the schema they are called on (`TextNode<this>`), so generic code holding a schema `Sc` gets a `Node<Sc>` without a cast. Concrete schemas see the same type as before.

- [#98](https://github.com/thomasfosterau/effect-richtext/pull/98) [`b61cef9`](https://github.com/thomasfosterau/effect-richtext/commit/b61cef979433c9f1c9671d313620a27da5216b0c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `EditorView.destroy` (and closing the scope of `EditorView.make`) now interrupts handler and dispatch effects that are still running in the background, instead of letting them run against the destroyed view. An effect interrupted this way is not reported to `onError`.

## 0.2.1

### Patch Changes

- [#86](https://github.com/thomasfosterau/effect-richtext/pull/86) [`bc5eefb`](https://github.com/thomasfosterau/effect-richtext/commit/bc5eefbed752fdbdc73b9af172ae0f37b059d2fb) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `EditorState.apply` / `applyTransaction` (and their `Unsafe` twins) now run each plugin hook once per transaction. When a hook returned an Effect, they used to start over on the effectful path and run the hooks before it a second time; they now continue from that hook, as `create` already did. `reconfigureUnsafe` likewise stays synchronous until a hook returns an Effect.

## 0.2.0

### Minor Changes

- [#63](https://github.com/thomasfosterau/effect-richtext/pull/63) [`ab4dca7`](https://github.com/thomasfosterau/effect-richtext/commit/ab4dca7968a878519fd291791724a3d42e70e092) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `editor.chain()…run` is now an `Effect`, not a function returning one: write `yield* editor.chain().toggleMark("em").run` (no call parentheses). An Effect is already lazy, so the wrapping function added nothing.

### Patch Changes

- [#56](https://github.com/thomasfosterau/effect-richtext/pull/56) [`78d7ec9`](https://github.com/thomasfosterau/effect-richtext/commit/78d7ec9139e95c3549e7ec20c3a7de2e287eca33) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Ship `CHANGELOG.md` in the npm tarball, so the release notes can be read from `node_modules`.

- [#64](https://github.com/thomasfosterau/effect-richtext/pull/64) [`c300a33`](https://github.com/thomasfosterau/effect-richtext/commit/c300a338efdef63981432ac4a993c97377438580) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Doc comments on the model, transform, state, commands, history, keymap, markdown, html, schema and test-builder entries now carry runnable `@example`s.

- [#63](https://github.com/thomasfosterau/effect-richtext/pull/63) [`8d887fe`](https://github.com/thomasfosterau/effect-richtext/commit/8d887fe92ac9cbbd8f59b516a76aaf48348b335f) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The view's `editable` prop is read as the boolean its type declares: any falsy result makes the view read-only, where before only `false` did. The compat facade keeps ProseMirror's rule (only `false` is "not editable"). Pasted-text transforms, command results and decoration attributes are likewise passed through without re-coercion.

- [#66](https://github.com/thomasfosterau/effect-richtext/pull/66) [`1aa281c`](https://github.com/thomasfosterau/effect-richtext/commit/1aa281c3b3f5c49ba6f56aba917cc55106246f90) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Heading `level`, ordered-list `order` and the Markdown schema's equivalents are now declared with `Schema.Int`, so decoding rejects non-integer and non-finite values (`NaN`, `Infinity`) that were previously accepted.

## 0.1.0

### Minor Changes

- [#27](https://github.com/thomasfosterau/effect-richtext/pull/27) [`d6dc32d`](https://github.com/thomasfosterau/effect-richtext/commit/d6dc32d3b696972b36a12a2387ef36b44d818055) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Initial release: an Effect 4 reimplementation of the core ProseMirror toolkit as one package with subpath entries: `@thomasfosterau/effect-richtext/model`, `/transform`, `/state`, `/view` (with `/view-css`), `/keymap`, `/commands`, `/history`, `/inputrules`, `/gapcursor`, `/dropcursor`, `/placeholder`, `/schema-basic`, `/schema-list`, `/test-builder`, `/markdown`, `/html`, `/reactive`, `/extensions`, and a ProseMirror-compatible facade under `/compat/*`. ProseMirror's own test suites are ported and pass against both the core and the facade.

- [#36](https://github.com/thomasfosterau/effect-richtext/pull/36) [`7e3d56c`](https://github.com/thomasfosterau/effect-richtext/commit/7e3d56c6a2418c1044c70cac47b72fde126bf8fe) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Mark constructors no longer accept `null` for "no attributes": omit the argument, or pass `undefined`. This covers `MarkType.create` / `createUnsafe`, `DocSchema.mark` / `markUnsafe`, and `toggleMark`'s `attrs` parameter, which now defaults to `undefined`. The compat facade keeps ProseMirror's `null` (`MarkType.create(null)`, `Schema.mark(name, null)`, `toggleMark(type, null)`) and maps it to `undefined`.

- [#35](https://github.com/thomasfosterau/effect-richtext/pull/35) [`f8d4ba9`](https://github.com/thomasfosterau/effect-richtext/commit/f8d4ba90a37d6c9df50a686a1b9ca232e82f603d) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Tighten the document schema's types. These are type-level changes that may reject code that compiled before; runtime behaviour is unchanged.
  
  - Node and mark constructors (`NodeType.create*`, `MarkType.create*`, `DocSchema.node` / `mark` and their `Unsafe` twins) require the attributes argument when the type has an attribute without a default, so `schema.nodes.image.createUnsafe()` no longer compiles when `src` is required. `NodesWithOptionalAttrs<Sc>` / `MarksWithOptionalAttrs<Sc>` name the types that may omit it.
  - `schema.nodes[name]` / `schema.marks[name]` for a name the schema does not declare is typed `| undefined`.
  - `DocSchema.make` / `makeUnsafe` check specs with literal names at compile time (`SchemaSpecCheck`). An unknown content, `marks` or `excludes` reference fails to compile. So does a missing top or `text` node, a name used by both a node and a mark, an attribute `default` that is not a value of its `schema`, or an unknown `validate` type name. Untyped (`NodeSpecs`) specs keep the runtime check only.
  - An attribute's type follows its `validate` type names (`"string|null"` is `string | null`). An attribute with no `schema`, `validate` string or non-null `default` is `unknown` instead of `any`.
  - `ContentMatch.compile` accepts node type tables with missing entries. The new `MarksInput<Sc>` type names the marks parameter of node constructors.

- [#4](https://github.com/thomasfosterau/effect-richtext/pull/4) [`fd867b4`](https://github.com/thomasfosterau/effect-richtext/commit/fd867b42c40ead920aaf5e9169ecd344ab0e69f5) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Ship the package from `dist/`: every subpath entry (`@thomasfosterau/effect-richtext/model`, `/state`, `/view`, …, `/compat/*`) now resolves to built ESM plus declarations, and the unused `.` entry (there was no `src/index.ts`) is gone. The public error classes (`PositionError`, `ReplaceError`, `StepError`, `StateError`, `ViewError`, `KeymapError`, `MarkdownError`, `MissingDocumentError`, …) are now `Schema.TaggedError` classes with the same tags and `message` field. `EditorView<S, never, never>` is assignable to `EditorView<S, any, any>` again under TypeScript 7.

- [#28](https://github.com/thomasfosterau/effect-richtext/pull/28) [`3815868`](https://github.com/thomasfosterau/effect-richtext/commit/38158680a56860214eb605b05200d1b3f6801107) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Catch up with the ProseMirror releases published since the port was taken: prosemirror-model 1.25.12, -transform 1.12.5, -view 1.42.9, -commands 1.7.2, -schema-list 1.6.0, -history 1.5.1 and -markdown 1.13.9.
  
  - **Security:** pasted HTML can no longer attach attributes that the schema's validators reject to the nodes of a `data-pm-slice` context (prosemirror-view 1.42.3).
  - **Attribute validation happens when nodes and marks are created.** `NodeType.create` / `MarkType.create` (and their `Unsafe` twins) now run each supplied attribute's `validate` and Effect `Schema`, failing with an `AttributeError`, instead of leaving that to `check()` or `fromJSON`. Defaults are not re-validated.
  - Step mapping no longer drops `AttrStep`, `AddNodeMarkStep` and `RemoveNodeMarkStep` when mapped over an insertion at their position (`MapResult` deletion flags are no longer set for pure insertions). Inverting mark steps restores excluded marks exactly, using an internal `"markSet"` step when several steps are needed. Replace fitting no longer drops open content or builds invalid slices, and a `ReplaceAroundStep` whose gap would invert is dropped when mapped.
  - The undo history no longer reverts the wrong change after a collaborative rebase that covers more steps than it holds.
  - `splitBlock` deletes a non-empty selection before deciding how to split. `splitListItem`, `splitListItemKeepMarks`, `liftListItem` and `sinkListItem` accept an array of item types (`ItemTypes`), and `wrapInList` no longer crashes when lists may start with lists.
  - The Markdown serializer no longer emits invalid strong/emphasis delimiters when a mark run is broken up by another mark, and keeps ordered lists that start at 0.
  - `Fragment.findDiffStart` / `findDiffEnd` never point inside a surrogate pair. `<body>` parses as a block element. A `DOMOutputSpec` must render an `Element`.
  - View: mark views may implement `update(mark)`; node decorations update in linear rather than quadratic time per parent; pasted style sheets are applied before parsing; `handleKeyDown` runs at most once per key press and never during composition; `dragCopies` returning `false` is respected; dragging after a triple click extends the selection by whole blocks; plus the cursor-motion, selection, composition and Android input fixes of prosemirror-view 1.41.8–1.42.9.
  - compat: `ReplaceError`'s `name` is `"Error"`, as in prosemirror-model.

### Patch Changes

- [#30](https://github.com/thomasfosterau/effect-richtext/pull/30) [`2cb1a37`](https://github.com/thomasfosterau/effect-richtext/commit/2cb1a37b7905aff38efac1982430b6a5a7e32177) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Speed up complex editing workloads in the core:
  
  - Classes compile their fields as constructor assignments (`useDefineForClassFields: false`), which makes building nodes, fragments, marks, resolved positions and steps cheaper.
  - `EditorState.createUnsafe` runs plugin `init` hooks synchronously unless one returns an Effect. Each hook still runs once.
  - Attributes whose Schema has no transformation skip the Schema codec in `toJSON`. In `fromJSON` they skip it once the value passes the Schema's guard.
  - A keydown that no keymap binds settles without forking a fiber.

- [#29](https://github.com/thomasfosterau/effect-richtext/pull/29) [`913f050`](https://github.com/thomasfosterau/effect-richtext/commit/913f050f4c75297b24ca2e418388b9326f1d78b7) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Node.fromJSON` / `DocSchema.nodeFromJSON` no longer re-check attributes their `Schema` has just decoded (roughly 10% faster on attribute-heavy documents). A `ReplaceError` for content that doesn't fit its node again names that content (`Invalid content for node paragraph: <…>`); the compat facade passes the same message through.

- [#45](https://github.com/thomasfosterau/effect-richtext/pull/45) [`4dab935`](https://github.com/thomasfosterau/effect-richtext/commit/4dab935aad16256f3c656a100d949b25343e3a6e) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - The `effect` peer range is now `^4.0.0` (was `^4.0.2`), per the peer-range policy: no dependency needs more, and the package's checks, unit and browser suites pass against effect 4.0.0. Only the range widens; no code changes.

- [#10](https://github.com/thomasfosterau/effect-richtext/pull/10) [`891f563`](https://github.com/thomasfosterau/effect-richtext/commit/891f56385efb4ae95300c3d5acae13fcd4fd95c1) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `DOMSerializer.renderSpecUnsafe`'s `blockArraysIn` parameter is now typed as the node or mark `Attrs` it is documented to take, instead of `object`.

- [#16](https://github.com/thomasfosterau/effect-richtext/pull/16) [`303f885`](https://github.com/thomasfosterau/effect-richtext/commit/303f88512307630be754db9cefec5f24f1a83a5c) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - JSON now goes through Effect Schema's JSON codec instead of `JSON.parse` / `JSON.stringify`. Behaviour is unchanged except at one edge: copying a slice whose wrapping nodes carry attributes with no JSON form (a `BigInt`, a cycle) now writes an empty `data-pm-slice` context instead of throwing, so the copy still succeeds without the wrapper context.

- [#27](https://github.com/thomasfosterau/effect-richtext/pull/27) [`b60dd1d`](https://github.com/thomasfosterau/effect-richtext/commit/b60dd1d2d7365aa71deb887970a5c581c5ea89fe) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - `Step.fromJSON` now rejects a non-string `stepType` as invalid input (`JSONError` "Invalid input for Step.fromJSON") instead of looking it up as a stringified key; a string `stepType` with no registered step still reports "No step type … defined". Error messages that list attribute types or marks now join them explicitly (the text is unchanged).

- [#20](https://github.com/thomasfosterau/effect-richtext/pull/20) [`894abdf`](https://github.com/thomasfosterau/effect-richtext/commit/894abdf7b2955e013bbfe4c6651ec6c02bc36f4a) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Recognise functions with `Predicate.isFunction` rather than `instanceof Function` (input-rule attributes, Markdown token `attrs`, plugin props), so a function from another realm (an iframe's) is treated as a function too.
