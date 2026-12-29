# @thomasfosterau/effect-richtext design

`@thomasfosterau/effect-richtext` reimplements the core of the ProseMirror ecosystem (`prosemirror-model`, `-transform`, `-state`, `-view`, `-keymap`, `-commands`) on top of [Effect](https://effect.website) 4. The parts of the toolkit are subpath modules of a single package; only what needs a dependency the core must not have is a package of its own, under `packages/`.

This document records the design decisions and the conventions every module follows.

## Decisions

| Topic | Decision |
| --- | --- |
| Effect version | Effect **4.x** (`effect@^4.0.0`). |
| Effect depth | **Effect everywhere**: every fallible public operation returns an `Effect` with tagged errors. |
| Absent values | Accessors that may not produce a value return **`Option<A>`** (`node.firstChild`, `$pos.nodeAfter`, `match.matchType(t)`, …). |
| Document typing | Schemas are fully typed. Node/mark names are literal unions, attributes are described with Effect `Schema`s, and **content expressions are typed combinators** (`Content.seq`, `Content.oneOrMore`, …) so the allowed children of every node type are known statically. |
| Plugin requirements | Plugins and commands carry their Effect requirements (`R`) in their types; editor state/view accumulate them. |
| Packaging | **One core package**, everything (core, extras, ProseMirror compatibility layer) exposed as PascalCase subpath modules and as namespaces of the root entry. Integrations with another library, such as Yjs, are separate packages under `packages/` that peer on the core. |
| Tooling | Vite+ on pnpm: Oxfmt + Oxlint with the Effect preset, native `tsc` 7 patched by `@effect/tsgo`, Vitest + `@effect/vitest` (happy-dom; Chromium for view tests), `vp pack`, docgen, fallow, Changesets. See [CONTRIBUTING.md](CONTRIBUTING.md). |
| Extras (after core) | Extensions + chainable commands; editing essentials (history, input rules, basic/list schemas, gap/drop cursor, placeholder); reactive bindings (SubscriptionRef/Stream); HTML + Markdown serializers. |

## Module layout

```
src/
  index.ts          @thomasfosterau/effect-richtext: every module below as a namespace
  Model.ts          barrel for @thomasfosterau/effect-richtext/Model
  model/*.ts        implementation
  Transform.ts      @thomasfosterau/effect-richtext/Transform
  State.ts          @thomasfosterau/effect-richtext/State
  View.ts           @thomasfosterau/effect-richtext/View
  Keymap.ts         @thomasfosterau/effect-richtext/Keymap
  Commands.ts       @thomasfosterau/effect-richtext/Commands
  SchemaBasic.ts    @thomasfosterau/effect-richtext/SchemaBasic
  SchemaList.ts     @thomasfosterau/effect-richtext/SchemaList
  FlatList.ts       @thomasfosterau/effect-richtext/FlatList  (prosemirror-flat-list: the `list` node, commands, plugins, defineFlatList)
  TestBuilder.ts    @thomasfosterau/effect-richtext/TestBuilder
  History.ts        @thomasfosterau/effect-richtext/History   (undo/redo, uses rope-sequence)
  Collab.ts         @thomasfosterau/effect-richtext/Collab    (prosemirror-collab, the CollabAuthority service, connect)
  Changeset.ts      @thomasfosterau/effect-richtext/Changeset (prosemirror-changeset: insertions and deletions with metadata)
  Search.ts         @thomasfosterau/effect-richtext/Search    (prosemirror-search: query, match highlights, find/replace commands)
  TextProjection.ts @thomasfosterau/effect-richtext/TextProjection  (plain text of a document, mapped to its positions)
  Html.ts           @thomasfosterau/effect-richtext/Html      (HTML string helpers, HtmlEnvironment)
  HtmlParser.ts     @thomasfosterau/effect-richtext/HtmlParser  (opt-in HTML parser on effect-xml, for Html's htmlParser option)
  Markdown.ts       @thomasfosterau/effect-richtext/Markdown  (parser, on effect-document's syntax tree, + serializer)
  Mdast.ts          @thomasfosterau/effect-richtext/Mdast     (codec for mdast trees, by role, with handlers)
  Hast.ts           @thomasfosterau/effect-richtext/Hast      (hast trees, through toDOM and parse rules)
  PortableText.ts   @thomasfosterau/effect-richtext/PortableText    (codec for Portable Text, by role and by name)
  Pandoc.ts         @thomasfosterau/effect-richtext/Pandoc    (codec for effect-document's Document, by role, with handlers)
  EffectMarkdown.ts @thomasfosterau/effect-richtext/EffectMarkdown  (codec for Effect's Markdown.Document, through mdast)
  Reactive.ts       @thomasfosterau/effect-richtext/Reactive  (SubscriptionRef/Stream bindings)
  InputRules.ts     @thomasfosterau/effect-richtext/InputRules  (input rules; handlers may return Option/Effect)
  GapCursor.ts      @thomasfosterau/effect-richtext/GapCursor   (GapCursor selection + plugin, gapCursorCSS)
  DropCursor.ts     @thomasfosterau/effect-richtext/DropCursor  (drop cursor plugin)
  Placeholder.ts    @thomasfosterau/effect-richtext/Placeholder (placeholder decorations, placeholderCSS)
  ViewCss.ts        @thomasfosterau/effect-richtext/ViewCss    (prosemirror-view's stylesheet as viewCSS, injectCSS helpers)
  Extensions.ts     @thomasfosterau/effect-richtext/Extensions (typed extensions, Editor, chainable commands)
  compat/*.ts       @thomasfosterau/effect-richtext/compat/*  (ProseMirror-compatible facades)
  internal/*.ts     not exported
```

Each public module `src/<Name>.ts` (PascalCase, as in Effect) re-exports its implementation from `src/<name>/*.ts`. Modules import each other through relative paths (`../Model.ts`). `index.ts` re-exports each module as a namespace, except `GapCursor`, `Tables` and `TestBuilder`, which register state on import.

## Conventions

### Fallible operations: `x` and `xUnsafe`

Every fallible public operation comes in two flavours:

- `x(...)`: returns `Effect.Effect<A, E>` where `E` is a union of tagged errors.
- `xUnsafe(...)`: synchronous; throws the same tagged error value.

`Unsafe` variants exist because editors run model code on every keystroke and the ported algorithms are deeply synchronous. Library internals call the `Unsafe` variants and only the public surface is wrapped, using `attempt` from `src/internal/attempt.ts`, which turns expected tagged errors into failures and anything else into defects.

Errors are `Schema.TaggedError` classes with a `message` field, one family per layer (`model/errors.ts`, `transform/errors.ts`, …). Each layer exports a union type and an `is…Error` guard.

### Mutable builders

`Transform` and `Transaction` stay mutable, chainable builders (for performance). Each fallible builder method comes as `tr.x(...)`, a lazy `Effect<this, E>` that applies the change when run, and `tr.xUnsafe(...)`, which applies it immediately and returns `this`. Methods that can't fail for valid input (`addMark`, `removeMark`, `setMeta`, `replaceSelection`, …) are plain chainable methods. `Step.apply` returns a `StepResult` (with `Option` fields), like ProseMirror; `Transform.step` fails with a `StepError`.

### Options

A value that may be absent is an `Option`: accessors and results (`node.firstChild`, `$pos.nodeAfter`, `view.domSelection()`), fields (`viewDesc.parent`, `view.dragging`) and hook results (`createSelectionBetween`, `appendTransaction`, a node view's `getPos()`). The core has no `null`s and no `T | undefined` types; `effect/prefer-option-over-null` is at `error` everywhere but the compat facade and its tests.

- **Arguments and spec fields** that may be left out are optional (`x?: T`), never `T | undefined` or `null`: the attributes of node and mark constructors, `toggleMark`, `NodeSpec` / `PluginSpec` fields. With `exactOptionalPropertyTypes`, build such objects with conditional spreads (`...(attrs && { attrs })`).
- **Hot paths** avoid allocating an `Option` per step: they test a flag, keep a sentinel (`DecorationSet.empty`, an empty array) or a lazily allocated array, and compact arrays in place rather than leaving holes.
- **`someProp`** returns the first truthy result, and an `Option` is always truthy, so a prop that returns an `Option` is unwrapped inside the callback (`(f) => Option.getOrUndefined(f(view))`) and the result flattened again.
- `view.input.lastKeyCode` stays a number (`-1` when none), because ProseMirror's suites and editors built on it assign it directly.

The compat facade keeps ProseMirror's `null`s and converts them at the boundary.

### Typing

- Every model class is generic over the schema: `Node<Sc, N>`, `Fragment<Sc, N>`, `Mark<Sc, M>`, `NodeType<Sc, N>`, `MarkType<Sc, M>`, `Slice<Sc>`, `ResolvedPos<Sc>`. The defaults (`AnySchema`, all names) make untyped usage work everywhere.
- Name parameters are covariant (`out N`) so `Node<Sc, "image">` is a `Node<Sc>`, and `node.is("image")` narrows.
- `ChildNames<Sc, N>` gives the node names allowed as children of `N`; `NodeAttrs<Sc, N>` / `NodeAttrsInput<Sc, N>` give attributes (input makes defaulted attributes optional).
- Constructors (`NodeType.create*`, `MarkType.create*`, `DocSchema.node` / `mark`) take the attributes object as an optional argument only for types whose attributes all have defaults (`NodesWithOptionalAttrs<Sc>`); otherwise it is required, so `image.createUnsafe()` does not compile when `src` has no default. These are `this`-typed overloads rather than a conditional parameter list, so code generic over the schema, where the condition cannot be resolved, still calls them with explicit attributes.
- `schema.nodes[name]` / `schema.marks[name]` for a name the schema does not declare is `| undefined`, as it is at run time.
- `DocSchema.make` / `makeUnsafe` check the spec statically (`SchemaSpecCheck`), reporting each runtime `SchemaDefinitionError` they can see where the spec is written, as a missing property named by the problem ("Unknown node type or group in content: paragrph"). They check:
  - content, `marks` and `excludes` references;
  - that the top node and a `text` node exist;
  - that no name is both a node and a mark;
  - that each attribute `default` is a value of its `schema`;
  - that `validate` uses only known type names.

  Specs whose names are not literal (a `NodeSpecs`-typed object, as the compat facade builds) and ProseMirror content strings with operators are left to the runtime check.

### Content expressions

```ts
Content.seq("heading", Content.zeroOrMore("block")) // ContentExpr<"heading" | "block">
Content.parse("heading block*") // ContentExpr<string> (untyped, PM syntax)
```

### Attributes

```ts
attrs: {
  src: Schema.String,                                     // required, typed
  alt: { schema: Schema.NullOr(Schema.String), default: null },
  legacy: { default: null, validate: "string|null" },      // PM-style: string | null
  untyped: { default: null }                                // unknown
}
```

An attribute's type comes from its `schema`; else from its `validate` type names; else from its widened `default`. Failing all three, as with a bare `{ default: null }`, it is `unknown` rather than `any`: nothing says what it holds, so reading it requires a check.

Supplied attribute values are validated against their schema (and any `validate`) whenever a node or mark is created, as prosemirror-model does since 1.25.12, and again by `Node.check`; defaults are trusted. Schemas also decode/encode JSON (`DocSchema.nodeFromJSON`, `Node.toJSON`, `NodeFromJSON(schema)` codec).

### Commands and plugins (state/view layers)

```ts
type Dispatch<Sc> = (tr: Transaction<Sc>) => Effect.Effect<void>
type Command<Sc, E = never, R = never> = (
  state: EditorState<Sc, any, any>,
  dispatch?: Dispatch<Sc>,
  view?: EditorViewLike // EditorView<any, any, any> | undefined
) => Effect.Effect<boolean, E, R>
```

Plugins are `Plugin<PluginState, Sc, E, R>`. The hooks that run while creating or updating a state (`state.init`, `state.apply`, `state.fromJSON`, `filterTransaction`, `appendTransaction`) may return either a plain value or an `Effect`; `E` and `R` are inferred from them. `EditorState<Sc, R, E>` carries the union of its plugins' `R`/`E` (inferred from the `plugins` tuple by `EditorState.create`), and `state.apply(tr)` returns `Effect<EditorState<Sc, R, E>, E | StateError, R>`. `applyUnsafe`/`createUnsafe` are only callable when `R` is `never`. `EditorState` and `EditorView` carry the union of their plugins' requirements; the view is created inside an Effect that provides them, and runs DOM event handlers with the captured context. Handlers that complete synchronously behave exactly like ProseMirror's; asynchronous ones are forked and treated as handled.

### The view

```ts
const view = yield * EditorView.make(place, { state, handleKeyDown, onError }) // needs Scope | R
view.dispatch(tr) // Effect<void>: runs with the captured context, failures go to onError
view.tryDispatch(tr) // Effect<void, E | StateFailure>
view.dispatchUnsafe(tr) // synchronous, throws failures
```

- `EditorView.make` captures `Effect.context<R>()` and registers `destroy` as a scope finalizer; `EditorView.makeUnsafe(place, props, context?)` is for non-Effect callers (the caller destroys the view).
- Event-handler props (`handleKeyDown`, `handleTextInput`, `handleClick*`, `handlePaste`, `handleDrop`, `handleScrollToSelection`, `handleDOMEvents.*`) return `boolean | void | Effect<boolean, E, R>`. Effects are forked with the captured context and polled: a synchronous result is used as-is, a pending fiber counts as handled, a failure is reported to `onError` (default: `Effect.logError`) and counts as not handled. Fibers still running belong to the view: `destroy()` (or closing the scope of `EditorView.make`) interrupts them, without reporting the interruption. Plugins that need deferred work (a timer, say) run it with `view.runEffect`, so it ends with the view, rather than guarding a bare `setTimeout` with `isDestroyed`.
- Props receive the view as `EditorView<Sc, any, any>`; plugin props are the view's `EditorProps` (bound to the plugin), and `spec.view` gets the view.
- `nodeViews`/`markViews` are keyed by node/mark name and typed per name.
- Nullable accessors return `Option` (`posAtCoords`, `nodeDOM`); `posAtDOM` fails with a `ViewError` (`posAtDOMUnsafe` throws it).
- Internals (view descs, DOM observer, input handling) are synchronous ports of `prosemirror-view`; DOM-triggered transactions are dispatched through the synchronous path with the captured context.

### Reactive bindings

`@thomasfosterau/effect-richtext/Reactive` exposes editor states as `SubscriptionRef`s and `Stream`s, without depending on a UI framework:

```ts
// Headless: a state in a SubscriptionRef, updated by dispatching to it.
const ref = yield * StateRef.make(state) // needs Scope | R (captured for plugin hooks)
yield * ref.dispatch(tr) // Effect<void, E | StateFailure>; also dispatchUnsafe, set, execute(command)

// Following a view (no props or plugins are changed).
const observer = yield * observe(view) // EditorObserver.make(view), needs Scope
observer.isMarkActive("strong") // Stream<boolean>
```

Both share `EditorStreams`: `state` (a read-only ref: `get`, `getUnsafe`, `changes`), `transactions` (hot, `{ tr, transactions, state, prevState }`), `docChanges`, `selection` (deduplicated with `Selection.eq`), `select(f, eq = Equal.equals)`, `isMarkActive`, `isNodeActive` and `canExecute(command)`; the observer adds `focus`. State-like streams start with the current value (SubscriptionRef replay) and only emit changes; `transactions` only carries transactions applied after subscribing. All pubsubs are shut down, and listeners removed, when the creating scope closes, which ends every stream.

The observer uses `view.subscribe(listener)`, a minimal listener hook on `EditorView`: listeners are called after every state update (after the DOM and plugin views) with a `ViewUpdate` (`state`, `prevState`, and the `transactions` of the dispatch that caused it: the dispatched transaction plus appended ones, only the dispatched one with a custom `dispatchTransaction`, none for direct `updateState`/`setProps` calls).

### Collaboration (`@thomasfosterau/effect-richtext/Collab`)

`collab`, `sendableSteps` and `receiveTransaction` are prosemirror-collab's. Around them:

- `Authority` is the contract between clients and the server that orders their steps: `submit(version, steps, clientID)` and `changesSince(version)`. It exchanges step JSON, so a server implements it over its storage and a client over its connection; `CollabMessage` is a schema for the messages between them. `CollabAuthority` is the service, and `layerMemory` keeps the log in memory.
- The memory authority applies and checks steps before accepting them, all or none, so a faulty client can't corrupt the document for the others (`InvalidSteps`).
- `connect(view, { authority })` holds no queue of its own. A state change prompts a look at `sendableSteps`; a `VersionConflict` is ignored, because the changes that caused it arrive and prompt another try. Submitted steps count as confirmed only when they come back in `changesSince`.
- An error that retrying can't fix ends the sync and goes to `onError`. An authority over a network retries lost connections itself.

### Yjs (`@thomasfosterau/effect-richtext-yjs`, in `packages/yjs`)

The shared format and the diff that writes a changed document are y-prosemirror's, so both packages can share a document. Where they differ:

- A `Binding` belongs to the `sync` plugin and is the origin of the Yjs transactions it makes; `undo` tracks that origin.
- A remote change becomes the smallest step that makes the documents equal, so decorations, bookmarks and node views elsewhere are untouched.
- Two clients typing in one empty paragraph make two adjacent `Y.XmlText`s. They are read and written as one run and never joined: clients joining them at once would repeat their text.
- What other plugins append to a remote change is not written until the next local change, or every client would write it.
- Marks work on every node, not only text: an element holds them as `_mark_<name>` attributes.
- y-prosemirror's snapshots and version rendering (`ychange`) are left out.

### Extensions (`@thomasfosterau/effect-richtext/Extensions`)

A ProseKit-style composition layer on top of the core. It is purely additive (no core module imports it) and unopinionated: no UI, no styling, no required node set.

```ts
const extension = union(defineBasicExtension(), defineCommands({ shout: (s: string) => command }))
const editor = yield * createEditor(extension, { doc: "<p>Hi</p>" })
yield * editor.commands.toggleMark("strong") // "strong" must be a mark of the merged schema
yield * editor.chain().setBlockType("heading", { level: 2 }).insertText("!").run // one transaction
yield * editor.mount(place) // EditorView.make: needs Scope | R
```

- `Extension<T>` is an immutable tree of facets (`nodes`, `marks`, `plugins`, `keymap`, `commands`). `T` records node specs, mark specs, commands (name → argument tuple, or a `CommandSignature` type lambda for schema-dependent signatures such as `toggleMark<M extends MarkNames<Sc>>`) and the `E`/`R` of plugins, keymaps and commands. `union` intersects spec/command records and unions `E`/`R` (same-name specs intersect at the type level, so they should not have conflicting literal properties).
- Priorities (`Priority.lowest`…`highest`, `withPriority`; inner priorities win) order facets, highest first, then by declaration (depth first): schema node/mark order, plugin and keymap order, and which command wins a name clash. Same-name specs are shallow-merged (attrs merged, higher priority wins). Each keymap facet is its own keymap plugin; `defineBaseKeymap` is `low`, `defineParagraph` is `highest` (default block).
- `createEditor(ext, { doc?, selection? })` returns `Effect<Editor<T>, SchemaDefinitionError | ModelError | StateFailure | E, R>` (`createEditorUnsafe` when `R` is `never`). `doc` may be a node, JSON or HTML.
- `Editor` holds the state (the view's state while mounted). `mount` uses `EditorView.make` and registers a finalizer that unmounts; `unmount` destroys the view early and keeps its last state.
- `editor.commands.x(...)` and `editor.chain()…run()` return `Effect<boolean, E, R>`: dispatched transactions are applied immediately (through `view.tryDispatch` when mounted), plugin failures propagate as `E`, a `StateError` (mismatched transaction) is a defect. `editor.can().x(...)` runs the command without `dispatch`.
- Chains use one shared transaction (TipTap's `ChainableState`): commands receive a state whose `doc`/`selection`/stored marks are the transaction's, and whose `tr` is the shared transaction; a transaction a command builds itself is folded into it. Plugin state is the chain's start state. All commands run; the transaction is dispatched when anything changed, and `run` succeeds with `true` when every command applied. A command named `run` is not chainable.
- Node/mark builders (`editor.nodes.heading({ level: 2 }, "Hi")`, `editor.marks.link({ href })`, `editor.text(s, ...marks)`) are synchronous conveniences that throw like the `Unsafe` variants.

### ProseMirror compatibility layer (`@thomasfosterau/effect-richtext/compat/*`)

`compat/model`, `compat/transform`, `compat/state`, `compat/view`, `compat/keymap` and `compat/commands` expose the API of the corresponding `prosemirror-*` packages, so that code written against ProseMirror can switch its imports (e.g. with a bundler alias) and run unmodified. `compat/orderedmap`, `compat/schema-basic`, `compat/schema-list` and `compat/test-builder` cover the packages those depend on.

- **Facade objects.** Every ProseMirror class is a thin facade over a core object, stored under a private symbol, and every method delegates to the core (using the `Unsafe` variants). Facades return `null` instead of `Option` and throw ProseMirror's exceptions (`RangeError`, `ReplaceError`, `TransformError`, `SyntaxError` for content expressions) instead of failing with tagged errors.
- **Identity.** Core objects are wrapped on demand (`compat/internal/core.ts`): a factory is registered per core class and the facade is cached in a `WeakMap`, so the same core object always yields the same facade (`doc.child(0) === doc.child(0)`). Arrays (mark sets, child arrays) are cached too, and unwrap back to the original core array. Each compat module exports `toCore` / `fromCore` to move between the two APIs.
- **Specs.** `new Schema(spec)` keeps ProseMirror's `OrderedMap` specs in `schema.spec`, and builds the core schema from translated specs whose callbacks (`toDOM`, `leafText`, `toDebugString`, parse rules' `getContent`/`clearMark`) receive facades. `NodeType.spec` returns the original spec. Content expressions are plain strings (the core reads them as ProseMirror syntax).
- **Subclassing.** A subclass of the facade `Step` or `Selection` gets a core object that calls back into it, so custom steps and selections work in core transforms, the history and the view. Subclasses of built-in steps and selections (`class MyStep extends ReplaceStep`) get an instance of a generated subclass of the core class that calls the facade's overrides; facade methods call the core class's own implementation (`callBase`), so overrides can call `super`. `Step.jsonID` / `Selection.jsonID` register deserializers with the core.
- **Commands and plugins.** ProseMirror commands are plain `(state, dispatch?, view?) => boolean` functions; `fromCoreCommand` / `toCoreCommand` convert to and from core commands, running them synchronously. `new Plugin(spec)` keeps the ProseMirror spec and props (bound to the facade plugin) and creates a core plugin whose state hooks, filters, plugin views and props convert their arguments to facades and their results back (`compat/internal/props.ts`); translations are cached so re-translated props keep their identity.
- **View.** `new EditorView(place, props)` creates the core view with `EditorView.makeUnsafe` and translated props; `someProp`, `props` and `dispatch` follow ProseMirror. Node and mark views returned by ProseMirror-style constructors are adapted with a proxy.
- **Tests.** ProseMirror's own test suites run against the facades with import-only changes: `tests/compat/<package>/*.test.ts` (node project) and `tests/compat/model/dom.browser.test.ts` plus `tests/view/compat-*.test.ts` (browser project). Each file lists any other change in its header comment.

### Tests

- Tests live in `tests/<module>/*.test.ts` and use `@effect/vitest` (`it.effect` for Effect tests, `assert` rather than `expect`). They import the package by name (`@thomasfosterau/effect-richtext/Model`), which `vite.config.ts` and `tsconfig.test.json` resolve to `src/`.
- ProseMirror's test suites are ported as faithfully as possible; `tests/utils/ist.ts` reproduces the `ist` helper so ported tests stay close to the originals.
- View tests run in Chromium via Vitest browser mode (`tests/view/**`, the `browser` project).
- Type-level tests live in `tests/**/*.types.ts`: never executed, type-checked by `vp run check`. An `Expect<Equals<A, B>>` alias asserts a type, and each `@ts-expect-error` directive asserts that the statement below it must not compile. A failing call's Effect is discarded with `void` so the Effect language service's floating-Effect diagnostic stays quiet.

ProseMirror is MIT licensed, copyright Marijn Haverbeke and others; ported code and tests retain that notice (see [LICENSE.md](../LICENSE.md)).
