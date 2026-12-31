/**
 * Keymaps: plugins that bind key names to commands, ported from
 * `prosemirror-keymap`.
 *
 * Ported from prosemirror-keymap (MIT, Marijn Haverbeke and others).
 *
 * @since 0.1.0
 */
import * as Array from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Record from "effect/Record"
import * as Schema from "effect/Schema"
import { base, keyName } from "w3c-keyname"
import type { AnySchema } from "../Model.ts"
import { type Command, Plugin } from "../State.ts"
import type { EditorView } from "../view/view.ts"

const mac = !Predicate.isUndefined(globalThis.navigator) && /Mac|iP(hone|[oa]d)/.test(navigator.platform)
const windows = !Predicate.isUndefined(globalThis.navigator) && /Win/.test(navigator.platform)

/**
 * An invalid keymap: a key name with an unrecognized modifier, or two
 * bindings for the same key.
 *
 * @since 0.1.0
 * @category errors
 */
export class KeymapError extends Schema.TaggedError<KeymapError, { readonly brand: unique symbol }>()("KeymapError", {
  message: Schema.String
}) {}

/**
 * A set of key bindings, mapping key names to commands.
 *
 * @since 0.1.0
 * @category models
 */
export interface Bindings {
  readonly [key: string]: Command<any, any, any>
}

/**
 * The union of the error types of the commands in a set of bindings.
 *
 * @since 0.1.0
 * @category type-level
 */
export type BindingsError<B extends Bindings> = {
  [K in keyof B]: B[K] extends (...args: any) => Effect.Effect<any, infer E, any> ? E : never
}[keyof B]

/**
 * The union of the requirements of the commands in a set of bindings.
 *
 * @since 0.1.0
 * @category type-level
 */
export type BindingsRequirements<B extends Bindings> = {
  [K in keyof B]: B[K] extends (...args: any) => Effect.Effect<any, any, infer R> ? R : never
}[keyof B]

/**
 * The editor view a keydown handler receives. Its `dispatch` is passed
 * to bound commands, and the view itself as their third argument.
 *
 * @since 0.1.0
 * @category models
 */
export type KeymapView<Sc extends AnySchema = AnySchema> = EditorView<Sc, any, any>

/**
 * A keydown handler, as created by `keydownHandler`.
 *
 * @since 0.1.0
 * @category models
 */
export type KeydownHandler<E = never, R = never> = (
  view: KeymapView<any>,
  event: KeyboardEvent
) => Effect.Effect<boolean, E, R>

type Modifier = "Alt" | "Ctrl" | "Meta" | "Shift"

function modifierOf(mod: string): Modifier {
  if (/^(cmd|meta|m)$/i.test(mod)) return "Meta"
  if (/^a(lt)?$/i.test(mod)) return "Alt"
  if (/^(c|ctrl|control)$/i.test(mod)) return "Ctrl"
  if (/^s(hift)?$/i.test(mod)) return "Shift"
  if (/^mod$/i.test(mod)) return mac ? "Meta" : "Ctrl"
  throw new KeymapError({ message: "Unrecognized modifier name: " + mod })
}

// The order in which `normalizeKeyName` prefixes modifiers, innermost first.
const modifierOrder: ReadonlyArray<Modifier> = ["Alt", "Ctrl", "Meta", "Shift"]

/**
 * Normalize a key name (such as `"Mod-Shift-a"`) into the canonical
 * form used for lookups (`"Shift-Ctrl-a"` on non-Mac platforms).
 * Throws a `KeymapError` for unrecognized modifiers.
 *
 * @since 0.1.0
 * @category utils
 */
export function normalizeKeyName(name: string): string {
  const parts = name.split(/-(?!$)/)
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1).map(modifierOf)
  return modifierOrder.reduce(
    (result, mod) => (Array.contains(mods, mod) ? mod + "-" + result : result),
    key === "Space" ? " " : key
  )
}

/**
 * Normalize the key names of a set of bindings. Throws a `KeymapError`
 * for invalid or duplicate key names.
 *
 * @internal
 */
export function normalizeBindings<A>(map: { readonly [key: string]: A }): Record<string, A> {
  const copy: Record<string, A> = Object.create(null)
  Record.toEntries(map).forEach(([prop, binding]) => {
    const norm = normalizeKeyName(prop)
    if (Object.prototype.hasOwnProperty.call(copy, norm)) {
      throw new KeymapError({ message: "Multiple bindings for key " + norm + " in a single keymap" })
    }
    copy[norm] = binding
  })
  return copy
}

function modifiers(name: string, event: KeyboardEvent, shift = true): string {
  if (event.altKey) name = "Alt-" + name
  if (event.ctrlKey) name = "Ctrl-" + name
  if (event.metaKey) name = "Meta-" + name
  if (shift && event.shiftKey) name = "Shift-" + name
  return name
}

/**
 * Find the bindings matching a keydown event, in the order in which
 * they should be tried.
 *
 * @internal
 */
export function matchBindings<A>(map: Record<string, A>, event: KeyboardEvent): Array<A> {
  const name = keyName(event)
  const candidates: Array<A> = []
  const direct = map[modifiers(name, event)]
  if (direct) candidates.push(direct)
  // A character key
  if (name.length === 1 && name !== " ") {
    if (event.shiftKey) {
      // In case the name was already modified by shift, try looking
      // it up without its shift modifier
      const noShift = map[modifiers(name, event, false)]
      if (noShift) candidates.push(noShift)
    }
    const baseName = base[event.keyCode]
    if (
      (event.altKey || event.metaKey || event.ctrlKey) &&
      // Ctrl-Alt may be used for AltGr on Windows
      !(windows && event.ctrlKey && event.altKey) &&
      baseName &&
      baseName !== name
    ) {
      // Try falling back to the keyCode when there's a modifier
      // active, and our table produces a different name from the
      // the keyCode.
      const fromCode = map[modifiers(baseName, event)]
      if (fromCode) candidates.push(fromCode)
    }
  }
  return candidates
}

const succeedFalse: Effect.Effect<boolean> = Effect.succeed(false)
const succeedTrue: Effect.Effect<boolean> = Effect.succeed(true)

/**
 * Create a keymap plugin for the given set of bindings.
 *
 * Bindings should map key names to commands, which will be called with
 * `(state, dispatch, view)` arguments, and should succeed with `true`
 * when they've handled the key. Note that the view argument isn't part
 * of the command protocol, but can be used as an escape hatch if a
 * binding needs to directly interact with the UI.
 *
 * Key names may be strings like `"Shift-Ctrl-Enter"`—a key identifier
 * prefixed with zero or more modifiers. Key identifiers are based on
 * the strings that can appear in `KeyEvent.key`. Use lowercase letters
 * to refer to letter keys (or uppercase letters if you want shift to be
 * held). You may use `"Space"` as an alias for the `" "` name.
 *
 * Modifiers can be given in any order. `Shift-` (or `s-`), `Alt-` (or
 * `a-`), `Ctrl-` (or `c-` or `Control-`) and `Cmd-` (or `m-` or
 * `Meta-`) are recognized. For characters that are created by holding
 * shift, the `Shift-` prefix is implied, and should not be added
 * explicitly.
 *
 * You can use `Mod-` as a shorthand for `Cmd-` on Mac and `Ctrl-` on
 * other platforms.
 *
 * You can add multiple keymap plugins to an editor. The order in which
 * they appear determines their precedence (the ones early in the array
 * get to dispatch first).
 *
 * The plugin's error and requirement types are the unions of those of
 * the bound commands. Throws a `KeymapError` when a key name is invalid
 * or bound twice.
 *
 * @example
 * ```ts
 * import * as assert from "node:assert"
 * import { toggleMark } from "@thomasfosterau/effect-richtext/Commands"
 * import { keymap } from "@thomasfosterau/effect-richtext/Keymap"
 * import { EditorState } from "@thomasfosterau/effect-richtext/State"
 * import { doc, p, schema } from "@thomasfosterau/effect-richtext/TestBuilder"
 *
 * // Bind keys to commands and add the plugin to a state; the view calls it on keydown.
 * const plugin = keymap({ "Mod-b": toggleMark(schema.marks.strong) })
 * const state = EditorState.createUnsafe({ schema, doc: doc(p("Hello")), plugins: [plugin] })
 * assert.strictEqual(state.plugins.length, 1)
 * ```
 *
 * @since 0.1.0
 * @category constructors
 */
export const keymap = <const B extends Bindings>(
  bindings: B
): Plugin<undefined, AnySchema, BindingsError<B>, BindingsRequirements<B>> =>
  new Plugin<undefined, AnySchema, BindingsError<B>, BindingsRequirements<B>>({
    props: { handleKeyDown: keydownHandler(bindings) }
  })

/**
 * Given a set of bindings (using the same format as `keymap`), return a
 * keydown handler that handles them. The handler succeeds with `true`
 * when one of the matching commands handled the key.
 *
 * Throws a `KeymapError` when a key name is invalid or bound twice.
 *
 * @since 0.1.0
 * @category constructors
 */
export const keydownHandler = <const B extends Bindings>(
  bindings: B
): KeydownHandler<BindingsError<B>, BindingsRequirements<B>> => {
  const map = normalizeBindings<Command<any, BindingsError<B>, BindingsRequirements<B>>>(bindings)
  // Matching is pure, so it happens when the handler is called: an
  // unbound key (most keystrokes) yields the completed `succeedFalse`
  // and the view needs no fiber to run it.
  return (view, event) => {
    const candidates = matchBindings(map, event)
    if (Array.isArrayEmpty(candidates)) return succeedFalse
    const loop = (index: number): Effect.Effect<boolean, BindingsError<B>, BindingsRequirements<B>> =>
      index === candidates.length
        ? succeedFalse
        : Effect.flatMap(
            Effect.suspend(() => candidates[index](view.state, view.dispatch, view)),
            (handled) => (handled ? succeedTrue : loop(index + 1))
          )
    return loop(0)
  }
}
