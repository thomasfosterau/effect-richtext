/**
 * The `Editor`: an editor state, an optional view, and typed commands
 * and builders, created from an extension.
 *
 * @since 0.1.0
 */
import type * as Cause from "effect/Cause"
import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as Option from "effect/Option"
import type * as Scope from "effect/Scope"
import { fromHTMLUnsafe } from "../Html.ts"
import { attempt } from "../internal/attempt.ts"
import {
  type AnySchema,
  type Attrs,
  type AttrsOptional,
  type ChildNames,
  DocSchema,
  Fragment,
  isModelError,
  Mark,
  type MarkAttrsInput,
  type MarkNames,
  type MarkSpecOf,
  type ModelError,
  Node,
  type NodeAttrsInput,
  type NodeJSON,
  type NodeNames,
  type NodeSpecOf,
  Role,
  SchemaDefinitionError,
  type TextNode
} from "../Model.ts"
import {
  type AnyPlugin,
  type Command,
  type Dispatch,
  EditorState,
  type EditorStateConfig,
  isStateFailure,
  type Selection,
  StateError,
  type StateFailure,
  type Transaction
} from "../State.ts"
import { runSyncUnsafe } from "../state/state.ts"
import { type DirectEditorProps, EditorView, type ViewPlace } from "../View.ts"
import {
  type CommandCreator,
  type CommandSignature,
  type CommandType,
  type Extension,
  type ExtensionTypes,
  flatten,
  type RequiredRoles,
  resolvePlugins
} from "./extension.ts"

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/**
 * The schema of an editor built from an extension with types `T`.
 *
 * @since 0.1.0
 * @category type-level
 */
export type SchemaOf<T extends ExtensionTypes> = DocSchema<T["nodes"], T["marks"]>

/**
 * The function type of a command, given its command type, the schema
 * and what calling it returns.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandFn<C extends CommandType, Sc, Ret> = C extends CommandSignature
  ? (C & { readonly Schema: Sc; readonly Return: Ret })["signature"]
  : C extends ReadonlyArray<any>
    ? (...args: C) => Ret
    : never

/**
 * `editor.commands`: runs a command against the editor's current state
 * (and view, when mounted), dispatching its transaction.
 *
 * @since 0.1.0
 * @category type-level
 */
export type EditorCommands<T extends ExtensionTypes> = {
  readonly [K in keyof T["commands"]]: CommandFn<T["commands"][K], SchemaOf<T>, Effect.Effect<boolean, T["E"], T["R"]>>
}

/**
 * `editor.can()`: checks whether a command applies, without dispatching.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CanCommands<T extends ExtensionTypes> = EditorCommands<T>

/**
 * `editor.chain()`: queues commands, which are all applied to a single
 * transaction by `run`.
 *
 * @since 0.1.0
 * @category type-level
 */
export type ChainedCommands<T extends ExtensionTypes> = {
  readonly [K in keyof T["commands"]]: CommandFn<T["commands"][K], SchemaOf<T>, ChainedCommands<T>>
} & ChainRun<T>

/**
 * @since 0.1.0
 * @category type-level
 */
export interface ChainRun<T extends ExtensionTypes> {
  /**
   * Runs the queued commands into one transaction and dispatches it.
   * Succeeds with `true` when every command applied. It is an Effect, not
   * a function: `yield* editor.chain().toggleMark("em").run`. Running it
   * again applies the queue again, to the state at that time.
   */
  readonly run: Effect.Effect<boolean, T["E"], T["R"]>
}

/**
 * A child accepted by a node builder: a node allowed by the node's
 * content expression, or a string (for text) when text is allowed.
 *
 * @since 0.1.0
 * @category type-level
 */
export type NodeChild<Sc, N extends string> =
  | Node<Sc & DocSchema<any, any>, ChildNames<Sc, N> & NodeNames<Sc>>
  | ("text" extends ChildNames<Sc, N> ? string : never)
  | ReadonlyArray<Node<Sc & DocSchema<any, any>, ChildNames<Sc, N> & NodeNames<Sc>>>

/**
 * A node builder (`editor.nodes.<name>`). The attributes may be omitted
 * when they all have defaults.
 *
 * @since 0.1.0
 * @category type-level
 */
export type NodeBuilder<Sc extends DocSchema<any, any>, N extends NodeNames<Sc>> = [
  keyof NodeAttrsInput<Sc, N>
] extends [never]
  ? {
      (attrs: null, ...children: ReadonlyArray<NodeChild<Sc, N>>): Node<Sc, N>
      (...children: ReadonlyArray<NodeChild<Sc, N>>): Node<Sc, N>
    }
  : AttrsOptional<NodeSpecOf<Sc, N>> extends true
    ? {
        (attrs?: NodeAttrsInput<Sc, N>, ...children: ReadonlyArray<NodeChild<Sc, N>>): Node<Sc, N>
        (...children: ReadonlyArray<NodeChild<Sc, N>>): Node<Sc, N>
      }
    : (attrs: NodeAttrsInput<Sc, N>, ...children: ReadonlyArray<NodeChild<Sc, N>>) => Node<Sc, N>

/**
 * A mark builder (`editor.marks.<name>`).
 *
 * @since 0.1.0
 * @category type-level
 */
export type MarkBuilder<Sc extends DocSchema<any, any>, M extends MarkNames<Sc>> =
  AttrsOptional<MarkSpecOf<Sc, M>> extends true
    ? (attrs?: MarkAttrsInput<Sc, M>) => Mark<Sc, M>
    : (attrs: MarkAttrsInput<Sc, M>) => Mark<Sc, M>

/**
 * @since 0.1.0
 * @category type-level
 */
export type NodeBuilders<Sc extends DocSchema<any, any>> = { readonly [N in NodeNames<Sc>]: NodeBuilder<Sc, N> }

/**
 * @since 0.1.0
 * @category type-level
 */
export type MarkBuilders<Sc extends DocSchema<any, any>> = { readonly [M in MarkNames<Sc>]: MarkBuilder<Sc, M> }

/**
 * Content accepted by `createEditor` and `setContent`: a document node,
 * its JSON representation, or an HTML string (parsed with the schema's
 * parse rules; needs a DOM `document`).
 *
 * @since 0.1.0
 * @category models
 */
export type EditorContent<Sc extends DocSchema<any, any>> = Node<Sc> | NodeJSON | string

/**
 * Options for `createEditor`.
 *
 * @since 0.1.0
 * @category models
 */
export interface EditorOptions<Sc extends DocSchema<any, any>> {
  /** The initial document. Defaults to an empty document. */
  readonly doc?: EditorContent<Sc>
  /** The initial selection. Defaults to the start of the document. */
  readonly selection?: (doc: Node<Sc>) => Selection<Sc>
}

/**
 * The errors `createEditor` can fail with besides those of the
 * extension's plugins: invalid specs (`SchemaDefinitionError`), invalid
 * initial content (`ModelError`), or a state that can't be created.
 *
 * @since 0.1.0
 * @category models
 */
export type CreateEditorError = SchemaDefinitionError | ModelError | StateFailure

/**
 * Options for `Editor.mount`: the view's props, without `state`.
 *
 * @since 0.1.0
 * @category models
 */
export type MountProps<Sc extends DocSchema<any, any>, R, E> = Omit<DirectEditorProps<Sc, R, E>, "state">

// -----------------------------------------------------------------------------
// Chaining
// -----------------------------------------------------------------------------

/**
 * An editor state seen by chained commands. It shares one transaction
 * between all commands in a chain: its `doc`, `selection` and stored
 * marks are the transaction's current ones, and its `tr` is the shared
 * transaction itself. Plugin state is that of the state the chain
 * started from.
 *
 * @internal
 */
class ChainableState<Sc extends DocSchema<any, any>> extends EditorState<Sc, any, any> {
  constructor(
    base: EditorState<Sc, any, any>,
    readonly chainTr: Transaction<Sc>
  ) {
    super(base.config, base.slots)
  }
  override get doc(): Node<Sc> {
    return this.chainTr.doc
  }
  override get selection(): Selection<Sc> {
    return this.chainTr.selection
  }
  override get storedMarks(): Option.Option<ReadonlyArray<Mark<Sc>>> {
    return this.chainTr.storedMarks
  }
  override get tr(): Transaction<Sc> {
    return this.chainTr
  }
}

// Fold a transaction dispatched by a chained command that is not the
// shared one (a command that didn't create its transaction from
// `state.tr`) into the shared transaction.
const foldInto = (target: Transaction<any>, tr: Transaction<any>): void => {
  if (tr === target) return
  if (!tr.before.eq(target.doc)) {
    throw new StateError({ message: "A chained command dispatched a transaction that doesn't match the chain" })
  }
  tr.steps.forEach((step) => target.stepUnsafe(step))
  if (tr.selectionSet) {
    target.setSelectionUnsafe(tr.selection.map(target.doc, target.mapping.slice(target.steps.length)))
  }
  if (tr.storedMarksSet) target.setStoredMarks(Option.getOrUndefined(tr.storedMarks))
  if (tr.scrolledIntoView) target.scrollIntoView()
  // SAFETY: `meta` is the transaction's private record of metadata.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const meta = (tr as any).meta as Record<string, unknown>
  Rec.toEntries(meta).forEach(([key, value]) => target.setMeta(key, value))
}

const isPlainObject = (u: unknown): u is Attrs => {
  if (!Predicate.isObject(u)) return false
  // Only literals: a node, mark or other class instance is not attributes.
  const proto = Object.getPrototypeOf(u)
  return proto === Object.prototype || proto === null
}

const dieOnStateFailure = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, Exclude<E, StateFailure>, R> =>
  // SAFETY: dying on every `StateFailure` removes them from the error channel.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Effect.catchIf(effect, isStateFailure as any, (e) => Effect.die(e)) as any

// -----------------------------------------------------------------------------
// Editor
// -----------------------------------------------------------------------------

/**
 * @since 0.1.0
 * @category symbols
 */
export const EditorTypeId: unique symbol = Symbol.for("effect-richtext/extensions/Editor")

/**
 * @since 0.1.0
 * @category symbols
 */
export type EditorTypeId = typeof EditorTypeId

/**
 * An editor created from an extension by `createEditor`. It owns the
 * current `EditorState`, and, while mounted, an `EditorView` (which then
 * holds the current state).
 *
 * @since 0.1.0
 * @category models
 */
export class Editor<T extends ExtensionTypes> {
  declare readonly [EditorTypeId]: { readonly _T: (_: never) => T }

  private _state: EditorState<SchemaOf<T>, T["R"], T["E"]>
  private _view: Option.Option<EditorView<SchemaOf<T>, T["R"], T["E"]>> = Option.none()
  private readonly creators: Record<string, CommandCreator>

  /** Typed node builders: `editor.nodes.heading({ level: 2 }, "Title")`. Throw on invalid content. */
  readonly nodes: NodeBuilders<SchemaOf<T>>
  /** Typed mark builders: `editor.marks.link({ href })`. Throw on invalid attributes. */
  readonly marks: MarkBuilders<SchemaOf<T>>
  /** The editor's commands. */
  readonly commands: EditorCommands<T>

  /** @internal */
  constructor(
    /** The editor's schema, built from the extension's node and mark specs. */
    readonly schema: SchemaOf<T>,
    state: EditorState<SchemaOf<T>, T["R"], T["E"]>,
    creators: Record<string, CommandCreator>
  ) {
    this._state = state
    this.creators = creators
    const nodes = Rec.map(schema.nodes, (_type, name) => this.nodeBuilder(name))
    // SAFETY: a builder for each of the schema's node types.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    this.nodes = nodes as any
    const marks = Rec.map(
      schema.marks,
      // SAFETY: `name` is one of the schema's mark types; `markUnsafe` checks the attributes.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      (_type, name) => (attrs?: Attrs) => schema.markUnsafe(name as any, attrs as any)
    )
    // SAFETY: a constructor for each of the schema's mark types.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    this.marks = marks as any
    const commands = Rec.map(
      creators,
      (creator) =>
        (...args: Array<unknown>) =>
          Effect.suspend(() => this.runCommand(creator(...args), true))
    )
    // SAFETY: a runner for each of the extension's command creators.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    this.commands = commands as any
  }

  /** The current editor state (the view's state while mounted). */
  get state(): EditorState<SchemaOf<T>, T["R"], T["E"]> {
    return Option.isSome(this._view) ? this._view.value.state : this._state
  }

  /** The view, while the editor is mounted. */
  get view(): Option.Option<EditorView<SchemaOf<T>, T["R"], T["E"]>> {
    return this._view
  }

  /** Whether the editor is currently mounted. */
  get mounted(): boolean {
    return Option.isSome(this._view)
  }

  /**
   * Mount the editor: create an `EditorView` (with `EditorView.make`)
   * for the current state in `place`. The view is destroyed, and the
   * editor unmounted, when the scope closes (or on `unmount`). Mounting
   * an already mounted editor first unmounts it.
   */
  mount(
    place: ViewPlace,
    props?: MountProps<SchemaOf<T>, T["R"], T["E"]>
  ): Effect.Effect<void, never, Scope.Scope | T["R"]> {
    return Effect.gen({ self: this }, function* () {
      yield* this.unmount
      const view = yield* EditorView.make<SchemaOf<T>, T["R"], T["E"]>(place, { ...props, state: this.state })
      this._view = Option.some(view)
      yield* Effect.addFinalizer(() => Effect.sync(() => this.detach(view)))
    })
  }

  /** Destroy the view, if mounted. The editor keeps the view's last state. */
  get unmount(): Effect.Effect<void> {
    return Effect.sync(() => {
      Option.map(this._view, (view) => {
        this.detach(view)
        view.destroy()
      })
    })
  }

  private detach(view: EditorView<SchemaOf<T>, T["R"], T["E"]>): void {
    if (Option.getOrUndefined(this._view) !== view) return
    this._state = view.state
    this._view = Option.none()
  }

  /**
   * Dispatch a transaction: through the view when mounted (honouring its
   * `dispatchTransaction` prop), otherwise by applying it to the
   * editor's state. Fails with the plugins' errors.
   */
  dispatch(tr: Transaction<SchemaOf<T>>): Effect.Effect<void, T["E"], T["R"]> {
    // SAFETY: the state's plugins are the extension's, with its errors and requirements.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return Effect.suspend(() => {
      if (Option.isSome(this._view)) return dieOnStateFailure(this._view.value.tryDispatch(tr))
      return dieOnStateFailure(
        Effect.map(this._state.apply(tr), (state) => {
          this._state = state
        })
      )
    }) as any
  }

  // Run a command against the current state. The dispatch function
  // applies transactions immediately, with the context of the calling
  // fiber. A failed dispatch skips the command's later dispatches, and
  // its failure becomes the command's.
  private runCommand(command: Command<any, any, any>, dispatching: boolean): Effect.Effect<boolean, any, any> {
    if (!dispatching) return command(this.state, undefined, Option.getOrUndefined(this._view))
    return Effect.flatMap(Effect.context<T["R"]>(), (context) => {
      let failure = Option.none<Cause.Cause<T["E"]>>()
      const dispatch: Dispatch<any> = (tr) =>
        Option.isSome(failure)
          ? Effect.void
          : Effect.catchCause(Effect.provideContext(this.dispatch(tr), context), (cause) =>
              Effect.sync(() => void (failure = Option.some(cause)))
            )
      return Effect.tap(command(this.state, dispatch, Option.getOrUndefined(this._view)), () =>
        Option.match(failure, { onNone: () => Effect.void, onSome: Effect.failCause })
      )
    })
  }

  /** Check whether commands apply to the current state, without dispatching. */
  can(): CanCommands<T> {
    const result = Rec.map(
      this.creators,
      (creator) =>
        (...args: Array<unknown>) =>
          Effect.suspend(() => this.runCommand(creator(...args), false))
    )
    // SAFETY: a checker for each of the extension's command creators.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return result as any
  }

  /**
   * Queue commands to apply them in a single transaction. Each command
   * sees the document, selection and stored marks produced by the
   * previous ones (through a state whose `tr` is the shared
   * transaction). `run` runs every queued command, then dispatches
   * the transaction (when any command changed it), and succeeds with
   * `true` when all commands applied.
   */
  chain(): ChainedCommands<T> {
    const queue: Array<Command<any, any, any>> = []
    const chain: Record<string, unknown> = Rec.map(
      Rec.remove(this.creators, "run"),
      (creator) =>
        (...args: Array<unknown>) => {
          queue.push(creator(...args))
          return chain
        }
    )
    chain.run = Effect.gen({ self: this }, function* () {
      const state = this.state
      const tr = state.tr
      const chained = new ChainableState(state, tr)
      const dispatch: Dispatch<any> = (t) => Effect.sync(() => foldInto(tr, t))
      // Every command runs, in order, even after one fails to apply.
      const results = yield* Effect.forEach(
        queue,
        (command) => command(chained, dispatch, Option.getOrUndefined(this._view)),
        {
          concurrency: 1
        }
      )
      if (tr.docChanged || tr.selectionSet || tr.storedMarksSet || tr.scrolledIntoView || !tr.isGeneric) {
        yield* this.dispatch(tr)
      }
      return results.every(Boolean)
    })
    // SAFETY: the chain queues each of the extension's commands.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return chain as any
  }

  /**
   * Replace the document's content (through a transaction, so plugins
   * like the history see it). Accepts a node, its JSON, or HTML.
   */
  setContent(content: EditorContent<SchemaOf<T>>): Effect.Effect<void, ModelError | T["E"], T["R"]> {
    return Effect.flatMap(
      attempt(() => parseContent(this.schema, content), isModelError),
      (doc) =>
        Effect.suspend(() => {
          const tr = this.state.tr
          tr.replaceWithUnsafe(0, tr.doc.content.size, doc.content)
          return this.dispatch(tr)
        })
    )
  }

  /** The current document as JSON. */
  getDocJSON(): NodeJSON {
    return this.state.doc.toJSON()
  }

  /** Create a text node with the given marks. Throws for empty strings. */
  text(text: string, ...marks: ReadonlyArray<Mark<SchemaOf<T>>>): TextNode<SchemaOf<T>> {
    return this.schema.textUnsafe(text, marks.length ? Mark.setFrom(marks) : undefined)
  }

  private nodeBuilder(name: string) {
    const type = this.schema.nodes[name]
    return (...args: Array<unknown>) => {
      const first = args[0]
      // Attributes come first, if given; `null` stands for none.
      const attrs = isPlainObject(first) ? Option.some(first) : Option.none()
      if (Option.isSome(attrs) || (args.length && first === null)) args.shift()
      const children: Array<Node<any, any>> = []
      const add = (child: unknown) => {
        if (Predicate.isString(child)) {
          if (child) children.push(this.schema.textUnsafe(child))
        } else if (Array.isArray(child)) child.forEach(add)
        else if (child instanceof Fragment) child.forEach((n) => children.push(n))
        else if (child instanceof Node) children.push(child)
        else throw new TypeError("Invalid child passed to a node builder: " + String(child))
      }
      args.forEach(add)
      // SAFETY: `createCheckedUnsafe` checks the attributes and content at runtime.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      return type.createCheckedUnsafe(Option.getOrUndefined(attrs) as any, children as any)
    }
  }
}

const parseContent = <Sc extends DocSchema<any, any>>(schema: Sc, content: EditorContent<Sc>): Node<Sc> => {
  if (content instanceof Node) {
    // Nodes from another schema (say, another editor's) are converted
    // through their JSON representation.
    // SAFETY: a node decoded by `schema` belongs to it.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return content.type.schema === schema ? content : (schema.nodeFromJSONUnsafe(content.toJSON()) as Node<Sc>)
  }
  if (Predicate.isString(content)) return fromHTMLUnsafe(schema, content)
  // SAFETY: a node decoded by `schema` belongs to it.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return schema.nodeFromJSONUnsafe(content) as Node<Sc>
}

// -----------------------------------------------------------------------------
// Constructors
// -----------------------------------------------------------------------------

/**
 * The roles an extension requires that no type of its schema plays.
 *
 * @since 0.5.0
 * @category type-level
 */
export type MissingRoles<T extends ExtensionTypes> = Exclude<RequiredRoles<T>, Role.RolesOf<SchemaOf<T>>>

/**
 * What `createEditor` checks statically: a property named for each
 * required role no type plays, so the compiler reports "Property
 * 'Missing role: link' is missing".
 *
 * @since 0.5.0
 * @category type-level
 */
export type RoleCheck<T extends ExtensionTypes> = [RequiredRoles<T>] extends [never]
  ? unknown
  : [MissingRoles<T>] extends [never]
    ? unknown
    : { readonly [Id in MissingRoles<T> as `Missing role: ${Id}`]: true }

const checkRoles = (schema: AnySchema, roles: ReadonlyArray<Role.Any>): Effect.Effect<void, SchemaDefinitionError> =>
  Option.match(
    Arr.findFirst(roles, (role) => {
      const types = Role.typesOf(schema, role)
      return Arr.isReadonlyArrayEmpty(types.nodes) && Arr.isReadonlyArrayEmpty(types.marks)
    }),
    {
      onNone: () => Effect.void,
      onSome: (role) => Effect.fail(new SchemaDefinitionError({ message: `Missing role: ${role.id}` }))
    }
  )

/**
 * Create an editor from an extension: builds the schema from the merged
 * node and mark specs (ordered by priority, then declaration), resolves
 * the plugins (keymaps included, same order) and creates the initial
 * state. The editor isn't mounted; see `Editor.mount`.
 *
 * @since 0.1.0
 * @category constructors
 */
export const createEditor = <T extends ExtensionTypes>(
  extension: Extension<T> & NoInfer<RoleCheck<T>>,
  options: EditorOptions<SchemaOf<T>> = {}
): Effect.Effect<Editor<T>, CreateEditorError | T["E"], T["R"]> =>
  // SAFETY: the plugins are the extension's, with its errors and requirements.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  Effect.gen(function* () {
    const flat = flatten(extension)
    // SAFETY: built from the extension's node and mark specs.
    const schema = yield* DocSchema.make({ nodes: flat.nodes, marks: flat.marks }) as Effect.Effect<
      SchemaOf<T>,
      SchemaDefinitionError
    >
    yield* checkRoles(schema, flat.requires)
    const plugins: ReadonlyArray<AnyPlugin> = resolvePlugins(flat.plugins, schema)
    const content = options.doc
    const doc = content === undefined ? undefined : yield* attempt(() => parseContent(schema, content), isModelError)
    const config: EditorStateConfig<SchemaOf<T>> = {
      schema,
      plugins,
      ...(doc && { doc, ...(options.selection && { selection: options.selection(doc) }) })
    }
    const state = yield* EditorState.create(config)
    // SAFETY: created with the extension's plugins.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return new Editor<T>(schema, state as any, flat.commands)
  }) as any

/**
 * Like `createEditor`, but runs synchronously and throws failures. Only
 * available for extensions that require no services.
 *
 * @since 0.1.0
 * @category constructors
 */
export const createEditorUnsafe = <T extends ExtensionTypes & { readonly R: never }>(
  extension: Extension<T> & NoInfer<RoleCheck<T>>,
  options: EditorOptions<SchemaOf<T>> = {}
): Editor<T> =>
  // SAFETY: `T["R"]` is `never`.
  runSyncUnsafe(createEditor(extension, options) as Effect.Effect<Editor<T>, unknown>)
