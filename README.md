# @thomasfosterau/effect-richtext

The [ProseMirror](https://prosemirror.net) toolkit reimplemented on [Effect](https://effect.website) 4: typed schemas and documents, transforms, editor state and view, commands, history, Markdown/HTML serializers, typed extensions, and a ProseMirror-compatible facade. ProseMirror's own test suites are ported and pass.

> [!CAUTION]
> Experimental and pre-1.0, largely written with Claude Code. The API may change between minor versions.

## Install

```sh
pnpm add @thomasfosterau/effect-richtext effect
```

`effect` (4.x) is a peer dependency. ESM only. As in Effect, each module has a PascalCase subpath (`@thomasfosterau/effect-richtext/Model`) and is re-exported as a namespace from the root (`import { Model } from "@thomasfosterau/effect-richtext"`), except `GapCursor`, `Tables` and `TestBuilder`, which register state on import, and `Svelte`, which needs the optional `svelte` peer. The lowercase subpaths of 0.2 (`/model`, `/schema-basic`, …) still resolve, but are deprecated and will be removed in the next breaking release.

## Usage

```ts
import { Effect } from "effect"
import { baseKeymap, toggleMark } from "@thomasfosterau/effect-richtext/Commands"
import { keymap } from "@thomasfosterau/effect-richtext/Keymap"
import { Content, DocSchema } from "@thomasfosterau/effect-richtext/Model"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"

const schema = DocSchema.makeUnsafe({
  nodes: {
    doc: { content: Content.oneOrMore("paragraph") },
    paragraph: { content: Content.zeroOrMore("text"), toDOM: () => ["p", 0] },
    text: {}
  },
  marks: { strong: { toDOM: () => ["strong", 0] } }
})

const mount = Effect.fn("mount")(function* (place: HTMLElement) {
  const state = yield* EditorState.create({
    schema,
    plugins: [keymap({ "Mod-b": toggleMark(schema.marks.strong) }), keymap(baseKeymap)]
  })
  yield* EditorView.make(place, { state }) // destroyed when the scope closes
})

Effect.runFork(Effect.scoped(Effect.andThen(mount(document.body), Effect.never)))
```

## Modules

| Subpath | Ported from / purpose |
| --- | --- |
| `/Model`, `/Transform`, `/State`, `/View`, `/ViewCss` | prosemirror-model, -transform, -state, -view (and its stylesheet) |
| `/Keymap`, `/Commands`, `/History`, `/InputRules` | the matching prosemirror-\* package |
| `/GapCursor`, `/DropCursor`, `/Placeholder` | cursors and placeholder decorations |
| `/Annotation` | W3C Web Annotation selectors: describe a range, anchor it again after edits, keep it mapped, draw highlights; needs the optional `@thomasfosterau/effect-ext` peer |
| `/BlockId` | stable block ids that survive edits, splits and merges, for links to a block |
| `/Changeset` | prosemirror-changeset: what a series of edits inserted and deleted, and who did it, for tracked changes and suggestions |
| `/CodeHighlight` | syntax highlighting for code blocks: a pluggable highlighter, small built-in grammars, editor decorations and highlighted HTML |
| `/Collab` | prosemirror-collab: collaborative editing through a central authority, with the authority as an Effect service and `connect` to keep an editor in sync with it |
| `/Embed` | transclusions (another document, or a block of one) and link cards, resolved by a host resolver, with placeholders, fallbacks and cycle refusal |
| `/Search` | prosemirror-search: a query, highlighted matches, and commands to find and replace them |
| `/TextProjection` | a document as plain text, with a map from text offsets to document positions and back, for search indexes, spell checkers and models |
| `/Autocomplete` | trigger-based autocomplete queries (`@`, `[[`) for a UI's suggestion menu |
| `/SchemaBasic`, `/SchemaList`, `/TestBuilder` | the matching prosemirror-\* package |
| `/Tables` | prosemirror-tables: table nodes, cell selections, commands, column resizing; `defineTable` for `/Extensions` |
| `/FlatList` | prosemirror-flat-list: one `list` node for bullet, ordered, task and toggle lists, with its commands, keymap, input rules, clipboard and Markdown; `defineFlatList` for `/Extensions` |
| `/Maths` | maths as a stored AST: TeX input, MathML output, inline and display nodes, Markdown `$…$`, an input rule and a node view |
| `/Markdown`, `/Html` | prosemirror-markdown, and GitHub Flavored Markdown (tables, task lists, strikethrough, autolinks, footnotes); HTML string helpers |
| `/Mdast`, `/Hast` | conversion to and from the syntax trees of remark and rehype (unified), for their plugins and the pipelines built on them; needs none of their packages |
| `/PortableText` | conversion to and from [Portable Text](https://www.portabletext.org), Sanity's JSON for rich text; needs none of its packages |
| `/Pandoc` | conversion to and from the document model of [effect-document](https://github.com/thomasfosterau/effect-document), which is Pandoc's: its readers and writers go on to Pandoc JSON, Word and other formats |
| `/HtmlParser` | an HTML parser that builds the tree a browser builds, to pass to `/Html` outside one, in place of its smaller built-in parser; needs the optional `@thomasfosterau/effect-xml` peer |
| `/EffectMarkdown` | conversion to and from the `Markdown.Document` of `effect/ui/html`, islands included, to render with Effect's views |
| `/UrlPolicy` | which URLs links and images may hold; applied to JSON, HTML, Markdown and pasted content |
| `/Native` | schema manifests and render JSON for native (Swift, Kotlin, C#) renderers and editors |
| `/Reactive` | `SubscriptionRef` / `Stream` bindings |
| `/Svelte` | Svelte 5 bindings: a reactive editor mounted by an attachment, and node views as components |
| `/Extensions` | typed extensions and chainable commands |
| `/compat/*` | a ProseMirror-compatible facade (lowercase, like ProseMirror's packages) |

## Yjs

[`@thomasfosterau/effect-richtext-yjs`](https://github.com/thomasfosterau/effect-richtext/tree/trunk/packages/yjs) is a separate package for collaborative editing over [Yjs](https://docs.yjs.dev), with any Yjs provider: syncing, remote cursors, undo of local changes only, and conversion to and from Yjs documents.

## Native packages

`trunk` holds only the TypeScript packages. Each native package is developed on its own branch:

- [`feature/swift`](https://github.com/thomasfosterau/effect-richtext/tree/feature/swift/native/swift) renders and edits documents with SwiftUI and TextKit 2, on iOS and macOS;
- [`feature/kotlin`](https://github.com/thomasfosterau/effect-richtext/tree/feature/kotlin/native/kotlin) renders them with Compose Multiplatform, on Android and desktop;
- [`feature/windows`](https://github.com/thomasfosterau/effect-richtext/tree/feature/windows/native/windows) renders them with WinUI 3, from C#.

They read a schema manifest and render JSON that this package's TypeScript exports, described in [native/README.md](https://github.com/thomasfosterau/effect-richtext/blob/trunk/native/README.md).

## Documentation

[Guides](https://github.com/thomasfosterau/effect-richtext/tree/trunk/docs) (extensions, compatibility, design); every export has a doc comment. Contributing: [docs/CONTRIBUTING.md](https://github.com/thomasfosterau/effect-richtext/blob/trunk/docs/CONTRIBUTING.md).

## License

MIT; portions derived from ProseMirror, © Marijn Haverbeke and others, and from prosemirror-flat-list, © ocavue. See [LICENSE.md](https://github.com/thomasfosterau/effect-richtext/blob/trunk/LICENSE.md).
