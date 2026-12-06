import * as Context from "effect/Context"
import * as Option from "effect/Option"
import type { Attachment } from "svelte/attachments"
import { createSubscriber } from "svelte/reactivity"
import type { AnySchema } from "../Model.ts"
import { type EditorState, Plugin } from "../State.ts"
import { type DirectEditorProps, EditorView } from "../View.ts"

/**
 * The view props of an `Editor`, other than its state.
 *
 * @since 0.5.0
 * @category models
 */
export type EditorProps<Sc extends AnySchema, R, E> = Partial<Omit<DirectEditorProps<Sc, R, E>, "state">>

/**
 * Options for `Editor.make`. When the state's plugins or the props
 * require services, `context` provides them.
 *
 * @since 0.5.0
 * @category models
 */
export type EditorOptions<Sc extends AnySchema, R, E> = {
  readonly state: EditorState<Sc, R, E>
  readonly props?: EditorProps<Sc, R, E>
} & ([R] extends [never] ? { readonly context?: Context.Context<never> } : { readonly context: Context.Context<R> })

const noop = () => {}

/**
 * An editor for Svelte 5: holds a state, mounts a view with its
 * `attach` attachment (`<div {@attach editor.attach}></div>`), and
 * exposes `state` and `view` as reactive values, so `$derived` and
 * `$effect` re-run on each transaction.
 *
 * Without a mounted view, `state` is the initial (or last) state, so
 * it renders on the server too.
 *
 * @since 0.5.0
 * @category models
 */
export class Editor<Sc extends AnySchema = AnySchema, R = never, E = never> {
  #state: EditorState<Sc, R, E>
  #view: Option.Option<EditorView<Sc, R, E>> = Option.none()
  #props: EditorProps<Sc, R, E>
  readonly #context: Context.Context<R>
  #notify: () => void = noop
  readonly #subscribe: () => void

  private constructor(state: EditorState<Sc, R, E>, props: EditorProps<Sc, R, E>, context: Context.Context<R>) {
    this.#state = state
    this.#props = props
    this.#context = context
    this.#subscribe = createSubscriber((update) => {
      this.#notify = update
      return () => {
        this.#notify = noop
      }
    })
  }

  /**
   * Make an editor. It mounts nothing until `attach` runs.
   *
   * @since 0.5.0
   */
  static make<Sc extends AnySchema, R = never, E = never>(options: EditorOptions<Sc, R, E>): Editor<Sc, R, E> {
    // SAFETY: `EditorOptions` requires a context whenever `R` is not `never`.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const context = (options.context ?? Context.empty()) as Context.Context<R>
    return new Editor(options.state, options.props ?? {}, context)
  }

  /** The current state (reactive). */
  get state(): EditorState<Sc, R, E> {
    this.#subscribe()
    return this.#state
  }

  /** The mounted view, if any (reactive). */
  get view(): Option.Option<EditorView<Sc, R, E>> {
    this.#subscribe()
    return this.#view
  }

  /**
   * Mount a view into an element, destroyed when the element is
   * removed: `<div {@attach editor.attach}></div>`.
   */
  readonly attach: Attachment<HTMLElement> = (element) => {
    const tracker = new Plugin<undefined, Sc, E, R>({
      // Plugin views are made again (rather than updated) for a state with other plugins.
      view: (view) => {
        this.#changed(view.state)
        return { update: (updated) => this.#changed(updated.state) }
      }
    })
    const view = EditorView.makeUnsafe<Sc, R, E>(
      element,
      { ...this.#props, state: this.#state, plugins: [...(this.#props.plugins ?? []), tracker] },
      this.#context
    )
    this.#view = Option.some(view)
    this.#notify()
    return () => {
      this.#state = view.state
      this.#view = Option.none()
      view.destroy()
      this.#notify()
    }
  }

  /** Replace the state, in the mounted view if there is one. */
  setState(state: EditorState<Sc, R, E>): void {
    if (Option.isSome(this.#view)) this.#view.value.updateState(state)
    else this.#changed(state)
  }

  /** Change the view props, in the mounted view if there is one. */
  setProps(props: EditorProps<Sc, R, E>): void {
    this.#props = { ...this.#props, ...props }
    if (Option.isSome(this.#view)) this.#view.value.setProps(props)
  }

  #changed(state: EditorState<Sc, R, E>): void {
    this.#state = state
    this.#notify()
  }
}
