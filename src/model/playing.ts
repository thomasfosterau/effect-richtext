import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as Role from "./role.ts"
import type { AnySchema, Attrs, MarkType, NodeType } from "./schema.ts"

/**
 * A type that plays a role, with the attributes that stand for a view of it.
 *
 * @internal
 */
export interface Playing<T> {
  readonly type: T
  readonly attrs: Attrs
}

// The type a role builds, or else the first that plays it itself, which
// then keeps its default attributes.
const playing = <T extends NodeType<any, any> | MarkType<any, any>>(
  types: ReadonlyArray<T>,
  role: Role.Any,
  view: Role.AnyView
): Option.Option<Playing<T>> => {
  const candidates = Array.flatMap(types, (type) =>
    Option.match(Record.get(type.roles, role.id), {
      onNone: () => [],
      onSome: ({ direct, primary, set }) => (direct ? [{ type, primary, set }] : [])
    })
  )
  const found = Array.findFirst(candidates, ({ primary, set }) => primary && Option.isSome(set)).pipe(
    Option.orElse(() => Array.findFirst(candidates, ({ set }) => Option.isSome(set))),
    Option.orElse(() => Array.head(candidates))
  )
  return Option.map(found, ({ set, type }) => ({
    type,
    attrs: Option.match(set, { onNone: () => ({}), onSome: (write) => write(view) })
  }))
}

/**
 * The node type to make for a role.
 *
 * @internal
 */
export const nodePlaying = <R extends Role.Any>(schema: AnySchema, role: R, view: Role.ViewOf<R>) =>
  playing<NodeType<any, any>>(Role.typesOf(schema, role).nodes, role, view)

/**
 * The mark type to make for a role.
 *
 * @internal
 */
export const markPlaying = <R extends Role.Any>(schema: AnySchema, role: R, view: Role.ViewOf<R>) =>
  playing<MarkType<any, any>>(Role.typesOf(schema, role).marks, role, view)
