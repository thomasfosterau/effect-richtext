/**
 * Extensions: composable, strongly typed bundles of schema specs,
 * plugins, keymaps and commands.
 *
 * @since 0.1.0
 */
import type { NoKeys } from "../internal/types.ts"
import type * as Types from "effect/Types"
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { type Bindings, type BindingsError, type BindingsRequirements, keymap } from "../Keymap.ts"
import type { AnySchema, MarkSpec, MarkSpecs, NodeSpec, NodeSpecs, Role } from "../Model.ts"
import type { AnyPlugin, Command, Plugin } from "../State.ts"

// -----------------------------------------------------------------------------
// Priority
// -----------------------------------------------------------------------------

/**
 * Extension priorities. Within a merged extension, facets with a higher
 * priority come first: their node and mark specs come earlier in the
 * schema (which matters for the default node of a group and for parse
 * rule precedence), their plugins and keymaps come earlier in the
 * plugin list (so their key bindings and props take precedence), and
 * their commands win over commands with the same name. Facets with the
 * same priority keep their declaration order.
 *
 * @since 0.1.0
 * @category models
 */
export const Priority = {
  lowest: 0,
  low: 1,
  default: 2,
  high: 3,
  highest: 4
} as const

/**
 * @since 0.1.0
 * @category models
 */
export type Priority = (typeof Priority)[keyof typeof Priority]

// -----------------------------------------------------------------------------
// Type-level description
// -----------------------------------------------------------------------------

/**
 * A command whose argument types depend on the final (merged) schema,
 * described as a type lambda: `this["Schema"]` is the editor's schema
 * and `this["Return"]` the type the call returns (an Effect for
 * `editor.commands`, the chain for `editor.chain()`).
 *
 * ```ts skip-type-checking
 * interface ToggleMark extends CommandSignature {
 *   readonly signature: <M extends MarkNames<this["Schema"]>>(mark: M) => this["Return"]
 * }
 * ```
 *
 * @since 0.1.0
 * @category type-level
 */
export interface CommandSignature {
  readonly Schema: unknown
  readonly Return: unknown
  readonly signature: (...args: any) => this["Return"]
}

/**
 * The type-level description of a command: its argument tuple, or a
 * `CommandSignature` for schema-dependent commands.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandType = ReadonlyArray<any> | CommandSignature

/**
 * @since 0.1.0
 * @category type-level
 */
export interface CommandTypes {
  readonly [name: string]: CommandType
}

/**
 * What an extension contributes at the type level: node specs, mark
 * specs, commands (name to argument types), and the errors (`E`) and
 * requirements (`R`) of its plugins and commands.
 *
 * @since 0.1.0
 * @category type-level
 */
export interface ExtensionTypes {
  readonly nodes: NodeSpecs
  readonly marks: MarkSpecs
  readonly commands: CommandTypes
  readonly E: unknown
  readonly R: unknown
  /** The ids of the roles the extension needs some type of the editor's schema to play (see `requireRoles`). */
  readonly requires?: string
}

/**
 * The ids of the roles an extension's types say it requires.
 *
 * @since 0.5.0
 * @category type-level
 */
export type RequiredRoles<T> = T extends { readonly requires: infer Ids extends string } ? Ids : never

/**
 * The types of an extension that contributes nothing.
 *
 * @since 0.1.0
 * @category type-level
 */
export interface EmptyTypes {
  readonly nodes: NoKeys
  readonly marks: NoKeys
  readonly commands: NoKeys
  readonly E: never
  readonly R: never
}

type Cast<A, B> = A extends B ? A : never

type UnionToIntersection<U> = (U extends any ? (u: U) => void : never) extends (i: infer I) => void ? I : never

/**
 * Merge a union of extension types: node, mark and command records are
 * intersected, `E` and `R` are unions.
 *
 * @since 0.1.0
 * @category type-level
 */
export type MergeTypes<T extends ExtensionTypes> = {
  readonly nodes: Cast<Types.Simplify<UnionToIntersection<T["nodes"]>>, NodeSpecs>
  readonly marks: Cast<Types.Simplify<UnionToIntersection<T["marks"]>>, MarkSpecs>
  readonly commands: Cast<Types.Simplify<UnionToIntersection<T["commands"]>>, CommandTypes>
  readonly E: T["E"]
  readonly R: T["R"]
  readonly requires: RequiredRoles<T>
}

/**
 * The types of an extension.
 *
 * @since 0.1.0
 * @category type-level
 */
export type TypesOf<X> = X extends Extension<infer T> ? T : never

/**
 * The node specs contributed by an extension.
 *
 * @since 0.1.0
 * @category type-level
 */
export type ExtensionNodes<X> = TypesOf<X>["nodes"]

/**
 * The mark specs contributed by an extension.
 *
 * @since 0.1.0
 * @category type-level
 */
export type ExtensionMarks<X> = TypesOf<X>["marks"]

/**
 * The commands contributed by an extension.
 *
 * @since 0.1.0
 * @category type-level
 */
export type ExtensionCommands<X> = TypesOf<X>["commands"]

// -----------------------------------------------------------------------------
// Runtime representation
// -----------------------------------------------------------------------------

/**
 * Creates a command from its arguments.
 *
 * @since 0.1.0
 * @category models
 */
export type CommandCreator = (...args: any) => Command<any, any, any>

/**
 * @since 0.1.0
 * @category models
 */
export interface CommandCreators {
  readonly [name: string]: CommandCreator
}

/**
 * A plugin, a list of plugins, or a function creating them from the
 * editor's schema.
 *
 * @since 0.1.0
 * @category models
 */
export type PluginInput =
  | AnyPlugin
  | ReadonlyArray<AnyPlugin>
  | ((schema: AnySchema) => AnyPlugin | ReadonlyArray<AnyPlugin>)

/**
 * The contents of a single extension, as given to `defineExtension`.
 *
 * @since 0.1.0
 * @category models
 */
export interface ExtensionSpec {
  readonly nodes?: NodeSpecs
  readonly marks?: MarkSpecs
  /** Roles some type of the editor's schema must play. */
  readonly requires?: ReadonlyArray<Role.Any>
  readonly plugins?: ReadonlyArray<PluginInput>
  readonly keymap?: Bindings
  readonly commands?: CommandCreators
}

/**
 * @since 0.1.0
 * @category symbols
 */
export const ExtensionTypeId: unique symbol = Symbol.for("effect-richtext/extensions/Extension")

/**
 * @since 0.1.0
 * @category symbols
 */
export type ExtensionTypeId = typeof ExtensionTypeId

/**
 * An extension: a tree of facets (node and mark specs, plugins,
 * keymaps and commands), each with an optional priority. `T` records,
 * at the type level, what the extension contributes. Extensions are
 * immutable values; combine them with `union` and turn them into an
 * editor with `createEditor`.
 *
 * @since 0.1.0
 * @category models
 */
export class Extension<out T extends ExtensionTypes = EmptyTypes> {
  declare readonly [ExtensionTypeId]: { readonly _T: (_: never) => T }

  /** @internal */
  constructor(
    /** @internal */
    readonly spec: Option.Option<ExtensionSpec>,
    /** @internal */
    readonly children: ReadonlyArray<AnyExtension>,
    /** @internal */
    readonly priority: Option.Option<Priority>
  ) {}
}

/**
 * Any extension.
 *
 * @since 0.1.0
 * @category models
 */
export type AnyExtension = Extension<any>

/**
 * Whether a value is an `Extension`.
 *
 * @since 0.1.0
 * @category guards
 */
export const isExtension = (input: unknown): input is AnyExtension => input instanceof Extension

// -----------------------------------------------------------------------------
// Type extraction helpers
// -----------------------------------------------------------------------------

type PluginInputE<P> = P extends (...args: any) => infer X
  ? PluginInputE<X>
  : P extends ReadonlyArray<infer X>
    ? PluginInputE<X>
    : P extends Plugin<any, any, infer E, any>
      ? E
      : never

type PluginInputR<P> = P extends (...args: any) => infer X
  ? PluginInputR<X>
  : P extends ReadonlyArray<infer X>
    ? PluginInputR<X>
    : P extends Plugin<any, any, any, infer R>
      ? R
      : never

type CreatorE<C> = C extends (...args: any) => (...args: any) => Effect.Effect<any, infer E, any> ? E : never
type CreatorR<C> = C extends (...args: any) => (...args: any) => Effect.Effect<any, any, infer R> ? R : never

/**
 * The command types of a set of command creators: their argument
 * tuples.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandArgsOf<C extends CommandCreators> = { readonly [K in keyof C]: Parameters<C[K]> }

/**
 * The errors of a set of command creators' commands.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandsError<C extends CommandCreators> = { [K in keyof C]: CreatorE<C[K]> }[keyof C]

/**
 * The requirements of a set of command creators' commands.
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandsRequirements<C extends CommandCreators> = { [K in keyof C]: CreatorR<C[K]> }[keyof C]

/**
 * The extension types described by an `ExtensionSpec`.
 *
 * @since 0.1.0
 * @category type-level
 */
export interface SpecTypes<
  N extends NodeSpecs,
  M extends MarkSpecs,
  P extends ReadonlyArray<PluginInput>,
  B extends Bindings,
  C extends CommandCreators
> {
  readonly nodes: N
  readonly marks: M
  readonly commands: CommandArgsOf<C>
  readonly E: PluginInputE<P[number]> | BindingsError<B> | CommandsError<C>
  readonly R: PluginInputR<P[number]> | BindingsRequirements<B> | CommandsRequirements<C>
}

// -----------------------------------------------------------------------------
// Constructors
// -----------------------------------------------------------------------------

/**
 * Define an extension from node and mark specs, plugins, a keymap and
 * commands. Every field is optional; the types of all of them are
 * recorded in the extension's type.
 *
 * ```ts skip-type-checking
 * const bold = defineExtension({
 *   marks: { strong: { parseDOM: [{ tag: "strong" }], toDOM: () => ["strong", 0] } },
 *   commands: { toggleBold: () => (state, dispatch) => toggleMark(state.schema.marks.strong!)(state, dispatch) },
 *   keymap: { "Mod-b": (state, dispatch) => toggleMark(state.schema.marks.strong!)(state, dispatch) }
 * })
 * ```
 *
 * Throws a `KeymapError` when a key name in `keymap` is invalid.
 *
 * @since 0.1.0
 * @category constructors
 */
export const defineExtension = <
  const N extends NodeSpecs = NoKeys,
  const M extends MarkSpecs = NoKeys,
  const P extends ReadonlyArray<PluginInput> = readonly [],
  const B extends Bindings = NoKeys,
  const C extends CommandCreators = NoKeys
>(spec: {
  readonly nodes?: N
  readonly marks?: M
  readonly plugins?: P
  readonly keymap?: B
  readonly commands?: C
}): Extension<SpecTypes<N, M, P, B, C>> => {
  const plugins: Array<PluginInput> = spec.plugins ? [...spec.plugins] : []
  // Keymaps become ordinary plugins (built now, so that invalid key
  // names are reported where they are defined).
  if (spec.keymap) plugins.push(keymap(spec.keymap))
  return new Extension(
    Option.some({
      ...(spec.nodes && { nodes: spec.nodes }),
      ...(spec.marks && { marks: spec.marks }),
      plugins,
      ...(spec.commands && { commands: spec.commands })
    }),
    [],
    Option.none()
  )
}

/**
 * Merge extensions. The result contributes everything its parts
 * contribute: node, mark and command types are intersected, `E` and `R`
 * are unions. At runtime facets are ordered by priority, then by
 * declaration order (depth first); including the same extension value
 * more than once only uses its first occurrence.
 *
 * @since 0.1.0
 * @category combinators
 */
export const union = <const Exts extends ReadonlyArray<AnyExtension>>(
  ...extensions: Exts
): Extension<MergeTypes<TypesOf<Exts[number]>>> => new Extension(Option.none(), extensions, Option.none())

/**
 * Give an extension (and every part of it that doesn't set its own
 * priority) a priority.
 *
 * @since 0.1.0
 * @category combinators
 */
export const withPriority = <T extends ExtensionTypes>(extension: Extension<T>, priority: Priority): Extension<T> =>
  new Extension(Option.none(), [extension], Option.some(priority))

/**
 * Define an extension adding a single node spec.
 *
 * @since 0.1.0
 * @category constructors
 */
export const defineNodeSpec = <const Name extends string, const Spec extends NodeSpec>(
  name: Name,
  spec: Spec
): Extension<SpecTypes<{ readonly [K in Name]: Spec }, NoKeys, readonly [], NoKeys, NoKeys>> =>
  new Extension(Option.some({ nodes: { [name]: spec } }), [], Option.none())

/**
 * Define an extension adding a single mark spec.
 *
 * @since 0.1.0
 * @category constructors
 */
export const defineMarkSpec = <const Name extends string, const Spec extends MarkSpec>(
  name: Name,
  spec: Spec
): Extension<SpecTypes<NoKeys, { readonly [K in Name]: Spec }, readonly [], NoKeys, NoKeys>> =>
  new Extension(Option.some({ marks: { [name]: spec } }), [], Option.none())

/**
 * Define an extension that makes a node type, defined by another
 * extension, play more roles: the bindings are added to its spec's
 * `roles`. Use it to give a role to a node you don't own.
 *
 * @since 0.5.0
 * @category constructors
 */
export const defineNodeRoles = <const Name extends string, const B extends ReadonlyArray<Role.Binding>>(
  name: Name,
  ...roles: B
): Extension<
  SpecTypes<{ readonly [K in Name]: Role.AddedRoles<Role.BindingIds<B>> }, NoKeys, readonly [], NoKeys, NoKeys>
> => new Extension(Option.some({ nodes: { [name]: { roles } } }), [], Option.none())

/**
 * Define an extension that makes a mark type, defined by another
 * extension, play more roles (see `defineNodeRoles`).
 *
 * @since 0.5.0
 * @category constructors
 */
export const defineMarkRoles = <const Name extends string, const B extends ReadonlyArray<Role.Binding>>(
  name: Name,
  ...roles: B
): Extension<
  SpecTypes<NoKeys, { readonly [K in Name]: Role.AddedRoles<Role.BindingIds<B>> }, readonly [], NoKeys, NoKeys>
> => new Extension(Option.some({ marks: { [name]: { roles } } }), [], Option.none())

/**
 * Make an extension require roles: an editor whose schema has no type
 * playing one of them doesn't compile, and `createEditor` fails with a
 * `SchemaDefinitionError` naming it. Use it for plugins and commands
 * that work on any schema through roles.
 *
 * @since 0.5.0
 * @category combinators
 */
export const requireRoles = <T extends ExtensionTypes, const Rs extends ReadonlyArray<Role.Any>>(
  roles: Rs,
  extension: Extension<T>
): Extension<T & { readonly requires: RequiredRoles<T> | Rs[number]["id"] }> =>
  new Extension(Option.some({ requires: roles }), [extension], Option.none())

/**
 * Define an extension adding plugins: a plugin, an array of plugins, or
 * a function creating them from the editor's schema.
 *
 * @since 0.1.0
 * @category constructors
 */
export const definePlugin = <const P extends PluginInput>(
  plugin: P
): Extension<SpecTypes<NoKeys, NoKeys, readonly [P], NoKeys, NoKeys>> =>
  new Extension(Option.some({ plugins: [plugin] }), [], Option.none())

/**
 * Define an extension adding a keymap (see `keymap`). Throws a
 * `KeymapError` when a key name is invalid or bound twice.
 *
 * @since 0.1.0
 * @category constructors
 */
export const defineKeymap = <const B extends Bindings>(
  bindings: B
): Extension<SpecTypes<NoKeys, NoKeys, readonly [], B, NoKeys>> => defineExtension({ keymap: bindings })

/**
 * Define an extension adding commands. Each command is given as a
 * function from the command's arguments to a `Command`; the argument
 * types become part of the editor's `commands`, `can()` and `chain()`
 * APIs.
 *
 * ```ts skip-type-checking
 * const ext = defineCommands({
 *   insertHello: (times: number) => (state, dispatch) => ...
 * })
 * ```
 *
 * For commands whose argument types depend on the final schema, declare
 * a `CommandSignature` and cast the extension (see `CommandsExtension`).
 *
 * @since 0.1.0
 * @category constructors
 */
export const defineCommands = <const C extends CommandCreators>(
  commands: C
): Extension<SpecTypes<NoKeys, NoKeys, readonly [], NoKeys, C>> =>
  new Extension(Option.some({ commands }), [], Option.none())

/**
 * The type of an extension that only contributes commands, described
 * by command types (argument tuples or `CommandSignature`s).
 *
 * @since 0.1.0
 * @category type-level
 */
export type CommandsExtension<C extends CommandTypes, E = never, R = never> = Extension<{
  readonly nodes: NoKeys
  readonly marks: NoKeys
  readonly commands: C
  readonly E: E
  readonly R: R
}>

// -----------------------------------------------------------------------------
// Flattening
// -----------------------------------------------------------------------------

/**
 * The facets of an extension, flattened and sorted by priority.
 *
 * @internal
 */
export interface Flattened {
  readonly requires: ReadonlyArray<Role.Any>
  readonly nodes: Record<string, NodeSpec>
  readonly marks: Record<string, MarkSpec>
  readonly plugins: ReadonlyArray<PluginInput>
  readonly commands: Record<string, CommandCreator>
}

const mergeSpec = <S extends NodeSpec | MarkSpec>(prev: Option.Option<S>, over: S): S => {
  if (Option.isNone(prev)) return over
  const base = prev.value
  const attrs = base.attrs || over.attrs ? { ...base.attrs, ...over.attrs } : undefined
  // Roles add up; where both play a role, the higher priority's binding wins.
  const roles =
    base.roles && over.roles
      ? [
          ...over.roles,
          ...base.roles.filter((binding) => !over.roles?.some((role) => role.role.id === binding.role.id))
        ]
      : undefined
  const merged = { ...base, ...over, ...(roles && { roles }) }
  return attrs ? { ...merged, attrs } : merged
}

type Specs<A> = Readonly<Record<string, A>>

// Every name the records declare, in first-seen order.
const namesOf = <A>(records: ReadonlyArray<Specs<A>>): Array<string> =>
  Array.dedupe(Array.flatMap(records, Record.keys))

// Each name's spec, merged from the last record to the first so the
// first (highest-priority) record wins.
const mergeSpecs = <S extends NodeSpec | MarkSpec>(records: ReadonlyArray<Specs<S>>): Record<string, S> => {
  const lowestFirst = Array.reverse(records)
  return Record.getSomes(
    Record.fromEntries(
      Array.map(namesOf(records), (name) => [
        name,
        Array.reduce(lowestFirst, Option.none<S>(), (prev, record) =>
          Option.match(Record.get(record, name), {
            onNone: () => prev,
            onSome: (over) => Option.some(mergeSpec(prev, over))
          })
        )
      ])
    )
  )
}

// Each name's value from the first record that has it.
const firstOf = <A>(records: ReadonlyArray<Specs<A>>): Record<string, A> =>
  Record.getSomes(
    Record.fromEntries(
      Array.map(namesOf(records), (name) => [name, Array.findFirst(records, (record) => Record.get(record, name))])
    )
  )

interface Facet {
  readonly spec: ExtensionSpec
  readonly priority: number
}

// Highest priority first.
const byPriorityDesc: Order.Order<Facet> = (left, right) => Order.Number(right.priority, left.priority)

/**
 * Flatten an extension tree. Facets are sorted by priority (highest
 * first), keeping declaration order for equal priorities. Node and mark
 * specs with the same name are shallow-merged (attributes merged), with
 * the higher-priority spec winning, at the position of the first
 * occurrence; for commands with the same name the higher-priority one
 * wins.
 *
 * @internal
 */
export const flatten = (extension: AnyExtension): Flattened => {
  const collected: Array<Facet> = []
  const seen = new WeakSet<AnyExtension>()
  const visit = (ext: AnyExtension, inherited: number) => {
    if (seen.has(ext)) return
    seen.add(ext)
    const priority = Option.getOrElse(ext.priority, () => inherited)
    if (Option.isSome(ext.spec)) collected.push({ spec: ext.spec.value, priority })
    ext.children.forEach((child) => visit(child, priority))
  }
  visit(extension, Priority.default)
  // `Arr.sort` is stable, so equal priorities keep declaration order.
  const facets = Array.sort(collected, byPriorityDesc)

  return {
    requires: Array.flatMap(facets, ({ spec }) => spec.requires ?? []),
    nodes: mergeSpecs(Array.map(facets, ({ spec }) => spec.nodes ?? {})),
    marks: mergeSpecs(Array.map(facets, ({ spec }) => spec.marks ?? {})),
    plugins: Array.flatMap(facets, ({ spec }) => spec.plugins ?? []),
    commands: firstOf(Array.map(facets, ({ spec }) => spec.commands ?? {}))
  }
}

/**
 * Resolve plugin inputs against a schema.
 *
 * @internal
 */
export const resolvePlugins = (inputs: ReadonlyArray<PluginInput>, schema: AnySchema): Array<AnyPlugin> =>
  Array.flatMap(inputs, (input) => Array.ensure(Predicate.isFunction(input) ? input(schema) : input))
