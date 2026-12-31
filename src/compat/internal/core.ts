/**
 * Shared machinery of the ProseMirror compatibility layer: the link
 * between facade objects and the core objects they wrap, and the
 * conversion of core errors into ProseMirror's exceptions.
 *
 * Every facade stores its core object under the `CORE` symbol. Core
 * objects are wrapped on demand by `wrap`, which looks up a factory
 * registered for the core object's class (walking the prototype chain)
 * and caches the facade in a `WeakMap`, so that the same core object
 * always yields the same facade.
 *
 * @internal
 */
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"

/** @internal */
export const CORE: unique symbol = Symbol.for("effect-richtext/compat/core")

const facades = new WeakMap<object, object>()
const factories = new WeakMap<object, (core: any) => object>()

/** Associate a facade with its core object. @internal */
export const link = <F extends object>(facade: F, core: object): F => {
  Reflect.set(facade, CORE, core)
  facades.set(core, facade)
  return facade
}

/** Create a facade for `core` without running the facade's constructor. @internal */
// SAFETY: an object whose prototype is `proto` has its methods; `link` sets its core.
export const adopt = <F extends object>(proto: F, core: object): F => link(Object.create(proto) as F, core)

/**
 * Register the facade factory for instances of a core class (and its
 * subclasses, unless they have their own factory). @internal
 */
export const registerWrapper = (
  coreClass: abstract new (...args: any) => any,
  transform: (core: any) => object
): void => {
  factories.set(coreClass.prototype, transform)
}

/** The facade for a core value (or the value itself if it has none). @internal */
export const wrap = (item: any): any => {
  if (!Predicate.isObjectOrArray(item)) return item
  const known = facades.get(item)
  if (known) return known
  if (CORE in item) return item
  // Every facade access comes through here, so the prototype walk stays a plain loop.
  // oxlint-disable-next-line effect/imperative-loops
  for (let proto = Object.getPrototypeOf(item); proto; proto = Object.getPrototypeOf(proto)) {
    const transform = factories.get(proto)
    if (transform) {
      const facade = transform(item)
      if (!facades.has(item)) link(facade, item)
      return facade
    }
  }
  return item
}

/** The core object behind a facade (or the value itself). @internal */
export const unwrap = (item: any): any => (Predicate.isObjectOrArray(item) && CORE in item ? item[CORE] : item)

/**
 * Core objects created for user subclasses of facade classes are
 * instances of core subclasses whose methods call the facade's
 * overrides. They store the prototype holding the core's own
 * implementations under `BASE`. @internal
 */
export const BASE: unique symbol = Symbol.for("effect-richtext/compat/base")

/** Call a core method, bypassing the overrides that delegate to a facade. @internal */
export const callBase = (core: any, method: string, args: ArrayLike<unknown> = []): any => {
  const proto = core[BASE]
  return (proto ? proto[method] : core[method]).apply(core, args)
}

/** Read a core getter, bypassing the overrides that delegate to a facade. @internal */
export const getBase = (core: any, prop: string): any => {
  const read = (proto: any): any => {
    if (!proto) return core[prop]
    const desc = Object.getOwnPropertyDescriptor(proto, prop)
    if (!desc) return read(Object.getPrototypeOf(proto))
    return desc.get ? desc.get.call(core) : desc.value
  }
  return read(core[BASE])
}

/** Whether a value is a facade. @internal */
export const isFacade = (item: unknown): boolean => Predicate.isObjectOrArray(item) && CORE in item

const arrayFacades = new WeakMap<ReadonlyArray<any>, ReadonlyArray<any>>()
const arrayCores = new WeakMap<ReadonlyArray<any>, ReadonlyArray<any>>()

/**
 * Wrap an array of core objects, caching the result so that the same
 * core array yields the same facade array. @internal
 */
export const wrapArray = (arr: ReadonlyArray<any>): ReadonlyArray<any> => {
  let found = arrayFacades.get(arr)
  if (!found) {
    found = Array.isReadonlyArrayEmpty(arr) ? emptyFacadeArray : arr.map(wrap)
    if (found !== emptyFacadeArray) arrayCores.set(found, arr)
    arrayFacades.set(arr, found)
  }
  return found
}

const emptyFacadeArray: ReadonlyArray<any> = []

/** Set the core array that the shared empty facade array unwraps to. @internal */
export const setEmptyCoreArray = (core: ReadonlyArray<any>): void => {
  arrayCores.set(emptyFacadeArray, core)
}

/** Unwrap an array of facades (reusing the original core array when possible). @internal */
export const unwrapArray = (arr: ReadonlyArray<any>): ReadonlyArray<any> => {
  const found = arrayCores.get(arr)
  if (found) return found
  return arr.some(isFacade) ? arr.map(unwrap) : arr
}

// -----------------------------------------------------------------------------
// Errors
// -----------------------------------------------------------------------------

/**
 * Error type raised by `Node.replace` when given an invalid replacement.
 *
 * @since 0.1.0
 * @category errors
 */
// Like prosemirror-model's `class ReplaceError extends Error {}`, `name`
// stays "Error"; tell it apart with `instanceof`.
export class ReplaceError extends Error {}

/**
 * An error thrown when a transform step fails or a structural
 * transform is invalid.
 *
 * @since 0.1.0
 * @category errors
 */
export class TransformError extends Error {
  override get name(): string {
    return "TransformError"
  }
}

// The exception ProseMirror throws for each core error tag.
const proseMirrorError = (tag: string, message: string): Option.Option<Error> =>
  Match.value(tag).pipe(
    Match.when("ReplaceError", () => new ReplaceError(message)),
    Match.whenOr("TransformError", "StepError", () => new TransformError(message)),
    Match.when("SchemaDefinitionError", () =>
      message.indexOf("(in content expression") > -1 ? new SyntaxError(message) : new RangeError(message)
    ),
    Match.whenOr(
      "PositionError",
      "ContentError",
      "AttributeError",
      "JSONError",
      "DOMSpecError",
      "SelectionError",
      "StateError",
      "KeymapError",
      "ViewError",
      () => new RangeError(message)
    ),
    Match.option
  )

/** Convert a core (tagged) error into the exception ProseMirror would throw. @internal */
export const convertError = (entry: unknown): unknown => {
  if (!Predicate.isObjectOrArray(entry) || !("_tag" in entry) || !Predicate.isString(entry._tag)) return entry
  const message = "message" in entry && Predicate.isString(entry.message) ? entry.message : entry._tag
  return Option.getOrElse(proseMirrorError(entry._tag, message), () => entry)
}

/** Run `transform`, converting core errors into ProseMirror's exceptions. @internal */
export const guard = <A>(transform: () => A): A => {
  try {
    return transform()
  } catch (error) {
    throw convertError(error)
  }
}

/** Run an effect synchronously, throwing (converted) failures and defects. @internal */
export const runSync = <A, E>(effect: Effect.Effect<A, E>): A => {
  const exit = Effect.runSyncExit(effect)
  if (Exit.isSuccess(exit)) return exit.value
  throw convertError(Cause.squash(exit.cause))
}
