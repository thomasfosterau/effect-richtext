/**
 * Translation of ProseMirror-style editor props (functions receiving
 * and returning facades) into core editor props (functions receiving
 * and returning core objects), and back.
 *
 * Arguments are converted with `wrap` and results with `unwrap`, which
 * covers every prop except the few that take callbacks or return
 * objects with methods (`handleTextInput`, `nodeViews`, `markViews`,
 * `handleDOMEvents`), which are handled explicitly. Translations are
 * cached per function/object, so that re-translating the same props
 * yields identical core props (the view compares e.g. node view
 * constructors by identity).
 *
 * @internal
 */
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import { DecorationSet } from "../../view/decoration.ts"
import { runSync, unwrap, unwrapArray, wrap, wrapArray } from "./core.ts"

/** A translation cache. @internal */
export type PropsCache = WeakMap<object, any>

const wrapArgs = (args: ArrayLike<unknown>): Array<unknown> => {
  return Array.from(args, (arg) => wrap(arg))
}

const unwrapResult = (result: unknown): unknown => (Array.isArray(result) ? unwrapArray(result) : unwrap(result))

const cached = <B>(cache: PropsCache | undefined, key: Parameters<PropsCache["get"]>[0], make: () => B): B => {
  if (!cache) return make()
  let found = cache.get(key)
  if (found === undefined) cache.set(key, (found = make()))
  return found
}

/** Wrap a ProseMirror-style function so that it can be called with core values. @internal */
export const toCoreFunction = (
  transform: (...args: Array<any>) => any,
  self: unknown
): ((...args: Array<any>) => any) =>
  function (this: unknown, ...args: Array<any>) {
    return unwrapResult(transform.apply(self, wrapArgs(args)))
  }

// The compat facade runs core hooks synchronously and without a context,
// so any Effect a core hook returns here is one that requires nothing.
const isRequirementFree = (input: unknown): input is Effect.Effect<unknown, unknown> => Effect.isEffect(input)

/** Wrap a core function so that it can be called with facades. @internal */
export const fromCoreFunction = (
  transform: (...args: Array<any>) => any,
  self: unknown
): ((...args: Array<any>) => any) =>
  function (this: unknown, ...args: Array<any>) {
    let result = transform.apply(
      self,
      args.map((arg) => (Array.isArray(arg) ? unwrapArray(arg) : unwrap(arg)))
    )
    if (isRequirementFree(result)) result = runSync(result)
    // Core props return `Option` where ProseMirror's return `null`.
    if (Option.isOption(result)) result = Option.getOrNull(result)
    return Array.isArray(result) ? wrapArray(result) : wrap(result)
  }

// Props whose core versions return an `Option` (ProseMirror's may return
// `null` or `undefined`).
const isOptionProp = (name: string): boolean => name === "createSelectionBetween" || name === "clipboardTextParser"

// Adapt a ProseMirror-style prop function to a core prop named `name`.
const propToCore = (
  name: string,
  transform: (...args: Array<any>) => any,
  self: unknown
): ((...args: Array<any>) => any) => {
  const core = toCoreFunction(transform, self)
  if (isOptionProp(name)) return (...args) => Option.fromNullishOr(core(...args))
  // The core `decorations` prop always returns a source.
  if (name === "decorations") return (...args) => core(...args) ?? DecorationSet.empty
  return core
}

// A node view's `getPos` returns `undefined` rather than `None` when the node is gone.
const getPosFromCore =
  (getPos: () => Option.Option<number>): (() => number | undefined) =>
  () =>
    Option.getOrUndefined(getPos())

/** Adapt a ProseMirror-style node or mark view object for the core view. @internal */
export const viewObjectToCore = (view: any): any =>
  view &&
  new Proxy(view, {
    get(target, prop) {
      const value = target[prop]
      if (prop === "update" && Predicate.isFunction(value)) {
        return (node: unknown, decorations: ReadonlyArray<unknown>, inner: unknown) =>
          target.update(wrap(node), wrapArray(decorations), wrap(inner))
      }
      return Predicate.isFunction(value) ? value.bind(target) : value
    }
  })

const translateViews = (views: Record<string, any>, cache: PropsCache | undefined, nodeViews: boolean): any => {
  const result: Record<string, any> = {}
  // ProseMirror's for-in copies inherited properties too, so this keeps it.
  // oxlint-disable-next-line effect/imperative-loops
  for (const name in views) {
    const ctor = views[name]
    result[name] =
      ctor &&
      cached(cache, ctor, () => (...args: Array<any>) => {
        const wrapped = wrapArgs(args)
        // A node view constructor's third argument is `getPos`.
        if (nodeViews) wrapped[2] = getPosFromCore(args[2])
        return viewObjectToCore(ctor(...wrapped))
      })
  }
  return result
}

/**
 * Translate a set of ProseMirror-style props into core props. Function
 * props are called with `self` as `this`. @internal
 */
export const propsToCore = (
  props: Record<string, any>,
  self: unknown,
  cache?: PropsCache,
  target: Record<string, any> = {}
): any => {
  // ProseMirror's for-in copies inherited properties too, so this keeps it.
  // oxlint-disable-next-line effect/imperative-loops
  for (const name in props) {
    const value = props[name]
    if (name === "handleDOMEvents" && value) {
      target[name] = cached(cache, value, () => propsToCore(value, self, cache))
    } else if ((name === "nodeViews" || name === "markViews") && value) {
      target[name] = cached(cache, value, () => translateViews(value, cache, name === "nodeViews"))
    } else if (name === "handleTextInput" && Predicate.isFunction(value)) {
      target[name] = cached(
        cache,
        value,
        () => (view: unknown, from: number, to: number, text: string, deflt: () => unknown) =>
          value.call(self, wrap(view), from, to, text, () => wrap(deflt()))
      )
    } else if (name === "editable" && Predicate.isFunction(value)) {
      // ProseMirror treats only `false` as "not editable", so a prop that
      // returns `undefined` leaves the view editable; the core's prop is a
      // strict boolean.
      target[name] = cached(cache, value, () => {
        const editable = toCoreFunction(value, self)
        return (...args: Parameters<typeof editable>) => editable(...args) !== false
      })
    } else if (name === "plugins" && Array.isArray(value)) {
      target[name] = unwrapArray(value)
    } else if (Predicate.isFunction(value)) {
      target[name] = cached(cache, value, () => propToCore(name, value, self))
    } else {
      target[name] = unwrap(value)
    }
  }
  return target
}

/** Translate core props into ProseMirror-style props. @internal */
export const propsFromCore = (props: Record<string, any>, self: unknown): any => {
  const target: Record<string, any> = {}
  Record.toEntries(props).forEach(([name, value]) => {
    if (name === "handleDOMEvents" && value) target[name] = propsFromCore(value, self)
    else if (name === "nodeViews" || name === "markViews") target[name] = value
    else if (name === "plugins" && Array.isArray(value)) target[name] = wrapArray(value)
    else if (Predicate.isFunction(value)) target[name] = fromCoreFunction(value, self)
    else target[name] = wrap(value)
  })
  return target
}
