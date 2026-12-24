/**
 * Every module as a namespace. `GapCursor` and `TestBuilder` register
 * state when imported, so they are only on their own subpaths.
 *
 * @since 0.3.0
 */

/**
 * Trigger-based autocomplete: track a query typed after a trigger such as `@` or `[[`, and replace it.
 *
 * @since 0.5.0
 */
export * as Autocomplete from "./Autocomplete.ts"

/**
 * Editing commands and base keymaps, ported from `prosemirror-commands`.
 *
 * @since 0.3.0
 */
export * as Commands from "./Commands.ts"

/**
 * Collaborative editing through a central authority, ported from `prosemirror-collab`.
 *
 * @since 0.11.0
 */
export * as Collab from "./Collab.ts"

/**
 * A plugin that shows a drop cursor when something is dragged over the editor.
 *
 * @since 0.3.0
 */
export * as DropCursor from "./DropCursor.ts"

/**
 * Typed extensions: compose schema specs, plugins, keymaps and commands into an editor.
 *
 * @since 0.3.0
 */
export * as Extensions from "./Extensions.ts"

/**
 * Flat lists (a port of prosemirror-flat-list): the `list` node, its commands, keymap, input rules and plugins.
 *
 * @since 0.7.0
 */
export * as FlatList from "./FlatList.ts"

/**
 * An undo/redo history for the editor, ported from `prosemirror-history`.
 *
 * @since 0.3.0
 */
export * as History from "./History.ts"

/**
 * Conversion between documents and hast, the HTML syntax tree of rehype and unified.
 *
 * @since 0.12.0
 */
export * as Hast from "./Hast.ts"

/**
 * Helpers converting between documents and HTML strings.
 *
 * @since 0.3.0
 */
export * as Html from "./Html.ts"

/**
 * Input rules: typed text patterns that trigger an edit, ported from `prosemirror-inputrules`.
 *
 * @since 0.3.0
 */
export * as InputRules from "./InputRules.ts"

/**
 * Keymap plugins, ported from `prosemirror-keymap`.
 *
 * @since 0.3.0
 */
export * as Keymap from "./Keymap.ts"

/**
 * A Markdown parser and serializer, ported from `prosemirror-markdown`.
 *
 * @since 0.3.0
 */
export * as Markdown from "./Markdown.ts"

/**
 * Conversion between documents and mdast, the Markdown syntax tree of remark and unified.
 *
 * @since 0.12.0
 */
export * as Mdast from "./Mdast.ts"

/**
 * Conversion between documents and the Markdown documents of `effect/ui/html`.
 *
 * @since 0.12.0
 */
export * as EffectMarkdown from "./EffectMarkdown.ts"

/**
 * Conversion between documents and Portable Text, the JSON that Sanity stores rich text as.
 *
 * @since 0.12.0
 */
export * as PortableText from "./PortableText.ts"

/**
 * The document model: schemas, nodes, marks, fragments, slices and resolved positions.
 *
 * @since 0.3.0
 */
export * as Model from "./Model.ts"

/**
 * Schemas and documents as plain JSON for native renderers and editors.
 *
 * @since 0.6.0
 */
export * as Native from "./Native.ts"

/**
 * Stable block ids that survive edits, splits and merges, for links to a block inside a document.
 *
 * @since 0.9.0
 */
export * as BlockId from "./BlockId.ts"

/**
 * Tracked changes, ported from `prosemirror-changeset`.
 *
 * @since 0.12.0
 */
export * as Changeset from "./Changeset.ts"

/**
 * Syntax highlighting for code blocks, in the editor and in HTML output.
 *
 * @since 0.9.0
 */
export * as CodeHighlight from "./CodeHighlight.ts"

/**
 * Embedded content: transclusions of other documents and link cards, resolved by the host.
 *
 * @since 0.9.0
 */
export * as Embed from "./Embed.ts"

/**
 * Maths: a presentation AST, TeX input, MathML output, and maths nodes for documents and editors.
 *
 * @since 0.9.0
 */
export * as Maths from "./Maths.ts"

/**
 * Placeholder text for empty documents or empty textblocks.
 *
 * @since 0.3.0
 */
export * as Placeholder from "./Placeholder.ts"

/**
 * Framework-neutral reactive bindings: editor states and views as `SubscriptionRef`s and `Stream`s.
 *
 * @since 0.3.0
 */
export * as Reactive from "./Reactive.ts"

/**
 * A basic document schema, ported from `prosemirror-schema-basic`.
 *
 * @since 0.3.0
 */
export * as SchemaBasic from "./SchemaBasic.ts"

/**
 * List node specs and list commands, ported from `prosemirror-schema-list`.
 *
 * @since 0.3.0
 */
export * as SchemaList from "./SchemaList.ts"

/**
 * Find and replace, ported from `prosemirror-search`.
 *
 * @since 0.12.0
 */
export * as Search from "./Search.ts"

/**
 * Editor state: selections, transactions, plugins and `EditorState`.
 *
 * @since 0.3.0
 */
export * as State from "./State.ts"

/**
 * A document as plain text, with a map between text offsets and document positions.
 *
 * @since 0.12.0
 */
export * as TextProjection from "./TextProjection.ts"

/**
 * Document transformations: steps, position mapping and the `Transform` builder.
 *
 * @since 0.3.0
 */
export * as Transform from "./Transform.ts"

/**
 * URL policies for the links and images in documents from JSON, HTML,
 * Markdown and the clipboard.
 *
 * @since 0.9.0
 */
export * as UrlPolicy from "./UrlPolicy.ts"

/**
 * The editor view, decorations, node views and mark views.
 *
 * @since 0.3.0
 */
export * as View from "./View.ts"

/**
 * The editor view's stylesheet and helpers to add stylesheets to a document.
 *
 * @since 0.3.0
 */
export * as ViewCss from "./ViewCss.ts"
