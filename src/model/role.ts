/**
 * Roles: semantic contracts that node and mark types play, so plugins,
 * commands and serializers can work on any schema whose types play the
 * roles they need, rather than on fixed type names.
 *
 * A role has an id and a typed view (an Effect `Schema` of the fields
 * every implementation provides). A spec plays a role by listing a
 * binding in its `roles`, which projects its attributes onto the view
 * and, optionally, back.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import * as Option from "effect/Option"
 * import * as Schema from "effect/Schema"
 * import { Content, DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
 *
 * // A note link is an inline atom that is "really" a link.
 * const noteLink = Role.make("example/note-link", {
 *   kind: "inline",
 *   view: Schema.Struct({ noteId: Schema.String })
 * }).pipe(Role.extend(Role.link, (view) => ({ href: `/notes/${view.noteId}`, title: Option.none() })))
 *
 * const schema = DocSchema.makeUnsafe({
 *   nodes: {
 *     doc: { content: Content.oneOrMore("paragraph") },
 *     paragraph: { content: Content.zeroOrMore("inline") },
 *     text: { group: "inline" },
 *     note_link: {
 *       group: "inline",
 *       inline: true,
 *       atom: true,
 *       attrs: { noteId: Schema.String },
 *       roles: [Role.play(noteLink, { set: (view) => ({ noteId: view.noteId }), get: (attrs) => attrs })]
 *     }
 *   }
 * })
 *
 * const node = schema.nodeUnsafe("note_link", { noteId: "abc" })
 * assert.deepStrictEqual(
 *   Option.map(Role.get(node, Role.link), (link) => link.href),
 *   Option.some("/notes/abc")
 * )
 * ```
 *
 * @since 0.5.0
 */
import * as Array from "effect/Array"
import type * as Effect from "effect/Effect"
import { dual, identity } from "effect/Function"
import * as Match from "effect/Match"
import * as MutableHashMap from "effect/MutableHashMap"
import * as Option from "effect/Option"
import * as Order from "effect/Order"
import * as Record from "effect/Record"
import { type Pipeable, pipeArguments } from "effect/Pipeable"
import * as Predicate from "effect/Predicate"
import * as Schema from "effect/Schema"
import { attempt } from "../internal/attempt.ts"
import { AttributeError, SchemaDefinitionError } from "./errors.ts"
import type { Mark } from "./mark.ts"
import type { Node } from "./node.ts"
import type { AnySchema, Attrs, MarkNames, MarkSpecOf, MarkType, NodeNames, NodeSpecOf, NodeType } from "./schema.ts"

// -----------------------------------------------------------------------------
// Roles
// -----------------------------------------------------------------------------

/**
 * What can play a role: a mark type (`"mark"`), a mark or an inline
 * node type (`"inline"`), a block (`"block"`), a textblock
 * (`"textblock"`), any node type (`"node"`), or anything (`"any"`).
 *
 * @since 0.5.0
 * @category models
 */
export type Kind = "mark" | "inline" | "block" | "textblock" | "node" | "any"

const TypeId = "~@thomasfosterau/effect-richtext/Role"

/**
 * A role: `Id` names it, `View` is the shape every type playing it can
 * be read as, `K` says which types may play it, and `Ids` holds its own
 * id and those of the roles it extends (a type playing it plays those
 * too).
 *
 * @since 0.5.0
 * @category models
 */
export interface Role<
  out Id extends string = string,
  in out View = any,
  out K extends Kind = Kind,
  out Ids = Id
> extends Pipeable {
  readonly [TypeId]: typeof TypeId
  readonly id: Id
  readonly kind: K
  /** The view's Schema: the contract. Tests can check projections with it; hot paths never decode with it. */
  readonly view: Schema.Top
  /** This role's id and those of every role it extends. */
  readonly ids: ReadonlyArray<Ids>
  /** The roles this role extends, with the projection of its view onto each of theirs. */
  readonly parents: ReadonlyArray<Parent<View>>
}

/**
 * A role of any shape.
 *
 * @since 0.5.0
 * @category models
 */
export type Any = Role<string, any, Kind, string>

/**
 * A role that a role extends, and how to read a view of the extending
 * role as a view of it.
 *
 * @since 0.5.0
 * @category models
 */
export interface Parent<in View> {
  readonly role: Any
  readonly project: (view: View) => AnyView
}

/**
 * A view of some role: the decoded type of a role's view Schema, a
 * struct.
 *
 * @since 0.5.0
 * @category models
 */
export type AnyView = Attrs

/**
 * The view type of a role.
 *
 * @since 0.5.0
 * @category type-level
 */
export type ViewOf<R> = R extends Role<any, infer V, any, any> ? V : never

/**
 * A role's own id and those of the roles it extends.
 *
 * @since 0.5.0
 * @category type-level
 */
export type IdsOf<R> = R extends Role<any, any, any, infer Ids> ? Ids : never

const RoleProto = {
  [TypeId]: TypeId,
  pipe() {
    return pipeArguments(this, arguments)
  }
}

const makeRole = <Id extends string, View, K extends Kind, Ids>(
  id: Id,
  kind: K,
  view: Schema.Top,
  parents: ReadonlyArray<Parent<View>>,
  ids: ReadonlyArray<Ids>
): Role<Id, View, K, Ids> => Object.assign(Object.create(RoleProto), { id, kind, view, parents, ids })

/**
 * Whether a value is a role.
 *
 * @since 0.5.0
 * @category guards
 */
export const isRole = (input: unknown): input is Any => Predicate.hasProperty(input, TypeId)

/**
 * Define a role. Namespace the ids of roles outside this package
 * (`"website/citation"`).
 *
 * @since 0.5.0
 * @category constructors
 */
export const make = <const Id extends string, V extends Schema.Top, const K extends Kind>(
  id: Id,
  options: { readonly kind: K; readonly view: V }
): Role<Id, V["Type"], K> => makeRole(id, options.kind, options.view, [], [id])

/**
 * Make a role extend another: every type that plays it also plays
 * `parent`, read through `project`.
 *
 * @since 0.5.0
 * @category combinators
 */
export const extend: {
  <P extends Any, View>(
    parent: P,
    project: (view: View) => ViewOf<P>
  ): <Id extends string, K extends Kind, Ids>(self: Role<Id, View, K, Ids>) => Role<Id, View, K, Ids | IdsOf<P>>
  <Id extends string, View, K extends Kind, Ids, P extends Any>(
    self: Role<Id, View, K, Ids>,
    parent: P,
    project: (view: View) => ViewOf<P>
  ): Role<Id, View, K, Ids | IdsOf<P>>
} = dual(
  3,
  <Id extends string, View, K extends Kind, Ids, P extends Any>(
    self: Role<Id, View, K, Ids>,
    parent: P,
    project: (view: View) => ViewOf<P>
  ): Role<Id, View, K, Ids | IdsOf<P>> =>
    makeRole(
      self.id,
      self.kind,
      self.view,
      [...self.parents, { role: parent, project }],
      // SAFETY: a role's `ids` are its `IdsOf`.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      Array.dedupe<ReadonlyArray<Ids | IdsOf<P>>>([...self.ids, ...(parent.ids as ReadonlyArray<IdsOf<P>>)])
    )
)

// -----------------------------------------------------------------------------
// Bindings
// -----------------------------------------------------------------------------

/**
 * How a node or mark type plays a role: `get` reads its attributes as
 * the role's view; `set`, when present, turns a view into attributes,
 * so generic code can create and edit the type through the role. A
 * `primary` binding is the one `primary` and `buildUnsafe` prefer.
 *
 * @since 0.5.0
 * @category models
 */
export interface Binding<R extends Any = Any, A = any> {
  readonly role: R
  readonly get: (attrs: A) => ViewOf<R>
  readonly set: Option.Option<(view: ViewOf<R>) => A>
  readonly primary: boolean
}

/**
 * Play a role, for a spec's `roles`. Without options, the attributes
 * are the view, both ways. Put `set` before `get` to have `get`'s
 * argument typed from `set`'s result.
 *
 * @since 0.5.0
 * @category constructors
 */
export function play<R extends Any>(role: R): Binding<R, ViewOf<R>>
/**
 * Play a role, for a spec's `roles`: `get` reads the attributes as the
 * view, `set` (optional) writes a view as attributes. Put `set` before
 * `get` to have `get`'s argument typed from `set`'s result.
 *
 * @since 0.5.0
 * @category constructors
 */
export function play<R extends Any, A = Attrs>(
  role: R,
  options: {
    readonly set?: (view: ViewOf<R>) => A
    readonly get: (attrs: A) => ViewOf<R>
    readonly primary?: boolean
  }
): Binding<R, A>
export function play(
  role: Any,
  options?: { readonly set?: (view: any) => Attrs; readonly get: (attrs: Attrs) => any; readonly primary?: boolean }
): Binding {
  if (!options) return { role, get: identity, set: Option.some(identity), primary: false }
  return { role, get: options.get, set: Option.fromUndefinedOr(options.set), primary: options.primary ?? false }
}

/**
 * A role as a type plays it, directly or through a role that extends
 * it.
 *
 * @since 0.5.0
 * @category models
 */
export interface Played {
  readonly role: Any
  /** Whether the spec names this role (rather than a role extending it). */
  readonly direct: boolean
  readonly primary: boolean
  readonly get: (attrs: Attrs) => AnyView
  readonly set: Option.Option<(view: AnyView) => Attrs>
}

/**
 * The roles a type plays, by role id.
 *
 * @since 0.5.0
 * @category models
 */
export type PlayedRoles = Readonly<Record<string, Played>>

const addParents = (
  played: Record<string, Played>,
  role: Any,
  get: (attrs: Attrs) => AnyView,
  primary: boolean
): void =>
  role.parents.forEach((parent) => {
    const project = (attrs: Attrs) => parent.project(get(attrs))
    if (!Record.has(played, parent.role.id)) {
      played[parent.role.id] = { role: parent.role, direct: false, primary, get: project, set: Option.none() }
    }
    addParents(played, parent.role, project, primary)
  })

/**
 * The roles a spec's bindings play, by id: those it names, then those
 * they extend.
 *
 * @internal
 */
export const resolve = (typeName: string, bindings: ReadonlyArray<Binding> = []): PlayedRoles => {
  const played: Record<string, Played> = Object.create(null)
  bindings.forEach((binding) => {
    if (Record.has(played, binding.role.id)) {
      throw new SchemaDefinitionError({ message: `${typeName} plays role ${binding.role.id} twice` })
    }
    played[binding.role.id] = { ...binding, direct: true }
  })
  bindings.forEach((binding) => addParents(played, binding.role, binding.get, binding.primary))
  return played
}

/**
 * What a type is, for checking the kinds of the roles it plays.
 *
 * @internal
 */
export interface Placement {
  readonly isMark: boolean
  readonly isInline: boolean
  readonly isTextblock: boolean
}

const fits = (kind: Kind, placement: Placement): boolean =>
  Match.value(kind).pipe(
    Match.when("mark", () => placement.isMark),
    Match.when("inline", () => placement.isMark || placement.isInline),
    Match.when("block", () => !placement.isMark && !placement.isInline),
    Match.when("textblock", () => placement.isTextblock),
    Match.when("node", () => !placement.isMark),
    Match.when("any", () => true),
    Match.exhaustive
  )

/**
 * Check that a type may play each of its roles.
 *
 * @internal
 */
export const checkKinds = (played: PlayedRoles, placement: Placement, typeName: string): void =>
  Record.values(played).forEach(({ role }) => {
    if (!fits(role.kind, placement)) {
      throw new SchemaDefinitionError({
        message: `${typeName} can't play role ${role.id}, which needs a ${role.kind === "any" ? "type" : role.kind}`
      })
    }
  })

// -----------------------------------------------------------------------------
// Type-level
// -----------------------------------------------------------------------------

/**
 * The type-level record of roles a spec plays through `/Extensions`'
 * `defineNodeRoles` / `defineMarkRoles`, whose specs are intersected
 * with the spec they add to: a record of role ids, which intersect into
 * the union of their keys, where `roles` arrays would not.
 *
 * @since 0.5.0
 * @category type-level
 */
export type AddedRoles<Ids extends string> = { readonly "~roles": { readonly [Id in Ids]: true } }

/**
 * The ids of the roles a list of bindings plays.
 *
 * @since 0.5.0
 * @category type-level
 */
export type BindingIds<B> = B extends ReadonlyArray<infer X> ? (X extends Binding<infer R> ? IdsOf<R> : never) : never

type SpecRoleIds<Spec> =
  | (Spec extends { readonly roles: infer B } ? BindingIds<B> : never)
  | (Spec extends AddedRoles<infer Ids> ? Ids : never)
  | (Spec extends { readonly tableRole: infer T extends keyof TableRoleIds } ? TableRoleIds[T] : never)

// The role ids a prosemirror-tables `tableRole` stands for.
interface TableRoleIds {
  readonly table: "table"
  readonly row: "table_row"
  readonly cell: "table_cell"
  readonly header_cell: "table_header"
}

/**
 * The names of the node types in schema `Sc` that play role `R`.
 *
 * @since 0.5.0
 * @category type-level
 */
export type NodesPlaying<Sc, R extends Any> =
  string extends NodeNames<Sc>
    ? string
    : { [K in NodeNames<Sc>]: [R["id"] & SpecRoleIds<NodeSpecOf<Sc, K>>] extends [never] ? never : K }[NodeNames<Sc>]

/**
 * The names of the mark types in schema `Sc` that play role `R`.
 *
 * @since 0.5.0
 * @category type-level
 */
export type MarksPlaying<Sc, R extends Any> =
  string extends MarkNames<Sc>
    ? string
    : { [K in MarkNames<Sc>]: [R["id"] & SpecRoleIds<MarkSpecOf<Sc, K>>] extends [never] ? never : K }[MarkNames<Sc>]

/**
 * The ids of every role some type of schema `Sc` plays.
 *
 * @since 0.5.0
 * @category type-level
 */
export type RolesOf<Sc> =
  | { [K in NodeNames<Sc>]: SpecRoleIds<NodeSpecOf<Sc, K>> }[NodeNames<Sc>]
  | { [K in MarkNames<Sc>]: SpecRoleIds<MarkSpecOf<Sc, K>> }[MarkNames<Sc>]

// -----------------------------------------------------------------------------
// Queries
// -----------------------------------------------------------------------------

type Carrier = Node<any, any> | Mark<any, any>

/**
 * Read a node or mark as a role's view, if its type plays the role.
 *
 * @since 0.5.0
 * @category getters
 */
export const get: {
  <R extends Any>(role: R): (carrier: Carrier) => Option.Option<ViewOf<R>>
  <R extends Any>(carrier: Carrier, role: R): Option.Option<ViewOf<R>>
} = dual(2, <R extends Any>(carrier: Carrier, role: R): Option.Option<ViewOf<R>> => {
  // SAFETY: a binding for `role` reads its view (checked by `play`'s signature).
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Option.map(Record.get(carrier.type.roles, role.id), (played) => played.get(carrier.attrs) as ViewOf<R>)
})

/**
 * Whether a node plays a role, narrowing it to the types that do.
 *
 * @since 0.5.0
 * @category guards
 */
export function plays<Sc extends AnySchema, N extends NodeNames<Sc>, R extends Any>(
  node: Node<Sc, N>,
  role: R
): node is Node<Sc, Extract<N, NodesPlaying<Sc, R>>>
/**
 * Whether a mark plays a role, narrowing it to the types that do.
 *
 * @since 0.5.0
 * @category guards
 */
export function plays<Sc extends AnySchema, M extends MarkNames<Sc>, R extends Any>(
  mark: Mark<Sc, M>,
  role: R
): mark is Mark<Sc, Extract<M, MarksPlaying<Sc, R>>>
export function plays(carrier: Carrier, role: Any): boolean {
  return Record.has(carrier.type.roles, role.id)
}

/**
 * The node and mark types of a schema that play a role, in schema
 * order.
 *
 * @since 0.5.0
 * @category models
 */
export interface Types<Sc extends AnySchema, R extends Any> {
  readonly nodes: ReadonlyArray<NodeType<Sc, NodesPlaying<Sc, R>>>
  readonly marks: ReadonlyArray<MarkType<Sc, MarksPlaying<Sc, R>>>
}

const cacheFor = (schema: AnySchema): MutableHashMap.MutableHashMap<string, Types<any, any>> => {
  const cached = schema.cached.roles
  if (MutableHashMap.isMutableHashMap(cached)) {
    // SAFETY: only this function writes `roles` in a schema's cache.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return cached as MutableHashMap.MutableHashMap<string, Types<any, any>>
  }
  const map = MutableHashMap.empty<string, Types<any, any>>()
  schema.cached.roles = map
  return map
}

/**
 * The node and mark types of a schema that play a role, in schema
 * order. Cached per schema.
 *
 * @since 0.5.0
 * @category getters
 */
export const typesOf = <Sc extends AnySchema, R extends Any>(schema: Sc, role: R): Types<Sc, R> => {
  const cache = cacheFor(schema)
  const cached = MutableHashMap.get(cache, role.id)
  if (Option.isSome(cached)) return cached.value
  const types: Types<Sc, R> = {
    // SAFETY: a schema's `nodes` and `marks` hold its node and mark types.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    nodes: Record.values(schema.nodes as Record<string, NodeType<Sc, any>>).filter((type) =>
      Record.has(type.roles, role.id)
    ),
    // SAFETY: as above.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    marks: Record.values(schema.marks as Record<string, MarkType<Sc, any>>).filter((type) =>
      Record.has(type.roles, role.id)
    )
  }
  MutableHashMap.set(cache, role.id, types)
  return types
}

/**
 * The type generic code creates for a role: the first type, in schema
 * order, that names the role in its spec and can be built from a view
 * (has `set`), preferring a `primary` binding. Mark types come first
 * for roles a mark can play.
 *
 * @since 0.5.0
 * @category getters
 */
export const primary = <Sc extends AnySchema, R extends Any>(
  schema: Sc,
  role: R
): Option.Option<NodeType<Sc, NodesPlaying<Sc, R>> | MarkType<Sc, MarksPlaying<Sc, R>>> => {
  const { marks, nodes } = typesOf(schema, role)
  const all: ReadonlyArray<NodeType<Sc, NodesPlaying<Sc, R>> | MarkType<Sc, MarksPlaying<Sc, R>>> =
    role.kind === "mark" || role.kind === "inline" || role.kind === "any" ? [...marks, ...nodes] : [...nodes, ...marks]
  const buildable = all.filter((type) => {
    return Option.exists(Record.get(type.roles, role.id), (played) => played.direct && Option.isSome(played.set))
  })
  return Option.orElse(
    Array.findFirst(buildable, (type) => Option.exists(Record.get(type.roles, role.id), (played) => played.primary)),
    () => Array.head(buildable)
  )
}

const isMarkType = (type: NodeType<any, any> | MarkType<any, any>): type is MarkType<any, any> =>
  type.schema.marks[type.name] === type

/**
 * Build a node or mark from a role's view with the role's `primary`
 * type; `None` when no type of the schema can be built from the role.
 * Throws an `AttributeError` when the attributes the binding produces
 * are invalid.
 *
 * @since 0.5.0
 * @category constructors
 */
export const buildUnsafe = <Sc extends AnySchema, R extends Any>(
  schema: Sc,
  role: R,
  view: ViewOf<R>
): Option.Option<Node<Sc, NodesPlaying<Sc, R>> | Mark<Sc, MarksPlaying<Sc, R>>> =>
  Option.flatMap(primary(schema, role), (type) =>
    Option.map(
      Option.flatMap(Record.get(type.roles, role.id), (played) => played.set),
      (set) => {
        const attrs = set(view)
        // SAFETY: the type plays `role`, so what it builds is in `NodesPlaying` / `MarksPlaying`.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        return (isMarkType(type) ? type.createUnsafe(attrs) : (type as NodeType<any, any>).createUnsafe(attrs)) as
          | Node<Sc, NodesPlaying<Sc, R>>
          | Mark<Sc, MarksPlaying<Sc, R>>
      }
    )
  )

/**
 * Like `buildUnsafe`, failing with an `AttributeError` instead of
 * throwing it.
 *
 * @since 0.5.0
 * @category constructors
 */
export const build = <Sc extends AnySchema, R extends Any>(
  schema: Sc,
  role: R,
  view: ViewOf<R>
): Effect.Effect<Option.Option<Node<Sc, NodesPlaying<Sc, R>> | Mark<Sc, MarksPlaying<Sc, R>>>, AttributeError> =>
  attempt(
    () => buildUnsafe(schema, role, view),
    (input): input is AttributeError => input instanceof AttributeError
  )

/**
 * A range of a document that plays a role: an inline or block node, or
 * a run of adjacent text carrying the same mark.
 *
 * @since 0.5.0
 * @category models
 */
export interface Found<Sc extends AnySchema, R extends Any> {
  readonly from: number
  readonly to: number
  readonly view: ViewOf<R>
  readonly carrier: Node<Sc, NodesPlaying<Sc, R>> | Mark<Sc, MarksPlaying<Sc, R>>
}

type Open<View> = { from: number; to: number; view: View; carrier: Carrier }

// A mark's range that the next text node may extend.
type MarkRun<View> = { readonly mark: Mark<any, any>; readonly range: Open<View> }

const byFrom: Order.Order<Open<unknown>> = Order.mapInput(Order.Number, (open: Open<unknown>) => open.from)

/**
 * Every range of a document (inside its top node) that plays a role, in
 * document order. Adjacent text nodes carrying equal marks make one
 * range.
 *
 * @since 0.5.0
 * @category getters
 */
export const find = <Sc extends AnySchema, R extends Any>(doc: Node<Sc, any>, role: R): ReadonlyArray<Found<Sc, R>> => {
  type View = ViewOf<R>
  // SAFETY: a binding for `role` reads its view (checked by `play`'s signature).
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const read = (played: Played, attrs: Attrs) => played.get(attrs) as View
  const found: Array<Open<View>> = []
  let runs: ReadonlyArray<MarkRun<View>> = []
  doc.descendants((node, pos) => {
    const end = pos + node.nodeSize
    Option.map(Record.get(node.type.roles, role.id), (played) =>
      found.push({ from: pos, to: end, view: read(played, node.attrs), carrier: node })
    )
    runs = Array.getSomes(
      Array.map(node.marks, (mark) =>
        Option.map(Record.get(mark.type.roles, role.id), (played): MarkRun<View> => {
          const run = runs.find((candidate) => candidate.range.to === pos && candidate.mark.eq(mark))
          if (run) {
            run.range.to = end
            return run
          }
          const range = { from: pos, to: end, view: read(played, mark.attrs), carrier: mark }
          found.push(range)
          return { mark, range }
        })
      )
    )
  })
  // SAFETY: every entry was read through a binding for `role`.
  return Array.sort(found, byFrom) as ReadonlyArray<Found<Sc, R>>
}

// -----------------------------------------------------------------------------
// The core catalog
// -----------------------------------------------------------------------------

/**
 * A paragraph: the default textblock.
 *
 * @since 0.5.0
 * @category catalog
 */
export const paragraph = make("paragraph", { kind: "textblock", view: Schema.Struct({}) })

/**
 * A heading, with its level (1 to 6).
 *
 * @since 0.5.0
 * @category catalog
 */
export const heading = make("heading", { kind: "textblock", view: Schema.Struct({ level: Schema.Int }) })

/**
 * A block quotation.
 *
 * @since 0.5.0
 * @category catalog
 */
export const blockquote = make("blockquote", { kind: "block", view: Schema.Struct({}) })

/**
 * A block of code, with its language when known.
 *
 * @since 0.5.0
 * @category catalog
 */
export const codeBlock = make("code_block", {
  kind: "textblock",
  view: Schema.Struct({ language: Schema.Option(Schema.String) })
})

/**
 * A thematic break.
 *
 * @since 0.5.0
 * @category catalog
 */
export const horizontalRule = make("horizontal_rule", { kind: "block", view: Schema.Struct({}) })

/**
 * An image.
 *
 * @since 0.5.0
 * @category catalog
 */
export const image = make("image", {
  kind: "node",
  view: Schema.Struct({ src: Schema.String, alt: Schema.Option(Schema.String), title: Schema.Option(Schema.String) })
})

/**
 * A hard line break inside a textblock.
 *
 * @since 0.5.0
 * @category catalog
 */
export const hardBreak = make("hard_break", { kind: "inline", view: Schema.Struct({}) })

/**
 * A link: a mark over text, or an inline node (an atom such as a note
 * link or a mention) that points somewhere.
 *
 * @since 0.5.0
 * @category catalog
 */
export const link = make("link", {
  kind: "inline",
  view: Schema.Struct({ href: Schema.String, title: Schema.Option(Schema.String) })
})

/**
 * A reference to an entity, such as a person or a page: its kind, its
 * id and the label to show.
 *
 * @since 0.5.0
 * @category catalog
 */
export const mention = make("mention", {
  kind: "inline",
  view: Schema.Struct({ kind: Schema.String, id: Schema.String, label: Schema.String })
})

/**
 * Strong importance (bold).
 *
 * @since 0.5.0
 * @category catalog
 */
export const strong = make("strong", { kind: "mark", view: Schema.Struct({}) })

/**
 * Emphasis (italic).
 *
 * @since 0.5.0
 * @category catalog
 */
export const emphasis = make("emphasis", { kind: "mark", view: Schema.Struct({}) })

/**
 * Inline code.
 *
 * @since 0.5.0
 * @category catalog
 */
export const code = make("code", { kind: "mark", view: Schema.Struct({}) })

/**
 * A list whose items are marked with bullets.
 *
 * @since 0.6.0
 * @category catalog
 */
export const bulletList = make("bullet_list", { kind: "block", view: Schema.Struct({}) })

/**
 * A numbered list, with the number its first item has.
 *
 * @since 0.6.0
 * @category catalog
 */
export const orderedList = make("ordered_list", { kind: "block", view: Schema.Struct({ start: Schema.Int }) })

/**
 * An item of a `bulletList` or an `orderedList`.
 *
 * @since 0.6.0
 * @category catalog
 */
export const listItem = make("list_item", { kind: "block", view: Schema.Struct({}) })

/**
 * A list item with a checkbox (a GFM task list item), and whether it is
 * checked. A task item is a `listItem` too.
 *
 * @since 0.11.0
 * @category catalog
 */
export const taskItem = extend(
  make("task_item", { kind: "block", view: Schema.Struct({ isChecked: Schema.Boolean }) }),
  listItem,
  () => ({})
)

/**
 * Struck-through text (GFM `~~text~~`).
 *
 * @since 0.11.0
 * @category catalog
 */
export const strikethrough = make("strikethrough", { kind: "mark", view: Schema.Struct({}) })

/**
 * A reference to a footnote, by its label (GFM `[^label]`).
 *
 * @since 0.11.0
 * @category catalog
 */
export const footnoteReference = make("footnote_reference", {
  kind: "inline",
  view: Schema.Struct({ label: Schema.String })
})

/**
 * A footnote's content, with the label its references use (GFM
 * `[^label]: …`).
 *
 * @since 0.11.0
 * @category catalog
 */
export const footnoteDefinition = make("footnote_definition", {
  kind: "block",
  view: Schema.Struct({ label: Schema.String })
})

const cellView = Schema.Struct({
  colspan: Schema.Int,
  rowspan: Schema.Int,
  colwidth: Schema.Option(Schema.Array(Schema.Int))
})

/**
 * A table: a block holding `tableRow`s.
 *
 * @since 0.5.0
 * @category catalog
 */
export const table = make("table", { kind: "block", view: Schema.Struct({}) })

/**
 * A row of a table, holding `tableCell`s and `tableHeader`s.
 *
 * @since 0.5.0
 * @category catalog
 */
export const tableRow = make("table_row", { kind: "block", view: Schema.Struct({}) })

/**
 * A table cell, with the columns and rows it spans and its column
 * widths, if set.
 *
 * @since 0.5.0
 * @category catalog
 */
export const tableCell = make("table_cell", { kind: "block", view: cellView })

/**
 * A table header cell (see `tableCell`).
 *
 * @since 0.5.0
 * @category catalog
 */
export const tableHeader = make("table_header", { kind: "block", view: cellView })

const readCell = (attrs: Attrs) => ({
  colspan: attrs.colspan,
  rowspan: attrs.rowspan,
  colwidth: Option.fromNullOr(attrs.colwidth)
})

const writeCell = (view: (typeof cellView)["Type"]): Attrs => ({
  colspan: view.colspan,
  rowspan: view.rowspan,
  colwidth: Option.getOrNull(view.colwidth)
})

const tableRoleBindings = {
  table: play(table),
  row: play(tableRow),
  cell: play(tableCell, { set: writeCell, get: readCell }),
  header_cell: play(tableHeader, { set: writeCell, get: readCell })
} satisfies Readonly<Record<string, Binding>>

const isTableRoleName = (input: unknown): input is keyof typeof tableRoleBindings =>
  input === "table" || input === "row" || input === "cell" || input === "header_cell"

/**
 * A spec's bindings, with the table role its `tableRole` names (as
 * prosemirror-tables specs do), unless it plays that role already.
 *
 * @internal
 */
export const specBindings = (spec: {
  readonly roles?: ReadonlyArray<Binding>
  readonly tableRole?: unknown
}): ReadonlyArray<Binding> => {
  const roles = spec.roles ?? []
  const fromTableRole = isTableRoleName(spec.tableRole) ? Option.some(tableRoleBindings[spec.tableRole]) : Option.none()
  return Option.match(fromTableRole, {
    onNone: () => roles,
    onSome: (binding) => (roles.some((role) => role.role.id === binding.role.id) ? roles : [...roles, binding])
  })
}
