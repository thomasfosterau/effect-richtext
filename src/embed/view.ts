import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import type * as Fiber from "effect/Fiber"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import type { Node } from "../Model.ts"
import { Plugin } from "../State.ts"
import type { EditorView, NodeView } from "../View.ts"
import {
  embedKey,
  EmbedResolver,
  type EmbedSource,
  resolveEmbed,
  type ResolveOptions,
  type Resolution
} from "./model.ts"
import { renderEmbed, type RenderEmbedOptions } from "./render.ts"

/**
 * Options for `EmbedView` and `embedViewPlugin`.
 *
 * @since 0.9.0
 * @category models
 */
export interface EmbedViewOptions extends ResolveOptions, RenderEmbedOptions<any> {
  /** The host's resolver. */
  readonly resolver: EmbedSource
  /** The text shown while an embed resolves. Defaults to `"Loading…"`. */
  readonly loadingLabel?: string
}

/**
 * A node view for transclusions and link cards: a placeholder while
 * the resolver works, then what it resolved to, or the fallback link
 * when it failed. Changing the node's reference resolves it again;
 * destroying the view interrupts a resolution still running.
 *
 * @since 0.9.0
 * @category views
 */
export class EmbedView implements NodeView {
  readonly dom: HTMLElement
  private fiber = Option.none<Fiber.Fiber<Resolution>>()

  constructor(
    private node: Node<any, any>,
    view: EditorView<any, any, any>,
    private readonly options: EmbedViewOptions
  ) {
    this.dom = view.dom.ownerDocument.createElement("div")
    this.dom.className = "embed-node"
    this.dom.contentEditable = "false"
    this.resolve()
  }

  private show(resolution: Resolution): void {
    this.dom.replaceChildren(renderEmbed(this.dom.ownerDocument, this.node, Option.some(resolution), this.options))
    this.dom.removeAttribute("aria-busy")
  }

  private resolve(): void {
    this.interrupt()
    const fiber = Effect.runFork(
      Effect.provideService(resolveEmbed(this.node, this.options), EmbedResolver, this.options.resolver)
    )
    const done = fiber.pollUnsafe()
    if (done !== undefined && Exit.isSuccess(done)) {
      this.show(done.value)
      return
    }
    const placeholder = this.dom.ownerDocument.createElement("div")
    placeholder.className = "embed-placeholder"
    placeholder.textContent = this.options.loadingLabel ?? "Loading…"
    this.dom.replaceChildren(placeholder)
    this.dom.setAttribute("aria-busy", "true")
    this.fiber = Option.some(fiber)
    fiber.addObserver((exit) => {
      if (Exit.isSuccess(exit) && Option.contains(this.fiber, fiber)) {
        this.fiber = Option.none()
        this.show(exit.value)
      }
    })
  }

  private interrupt(): void {
    Option.map(this.fiber, (running) => running.interruptUnsafe())
    this.fiber = Option.none()
  }

  update(node: Node<any, any>): boolean {
    if (node.type !== this.node.type) return false
    const changed = Option.getOrNull(embedKey(node)) !== Option.getOrNull(embedKey(this.node))
    this.node = node
    if (changed) this.resolve()
    return true
  }

  selectNode(): void {
    this.dom.classList.add("ProseMirror-selectednode")
  }

  deselectNode(): void {
    this.dom.classList.remove("ProseMirror-selectednode")
  }

  stopEvent(): boolean {
    return false
  }

  ignoreMutation(): boolean {
    return true
  }

  destroy(): void {
    this.interrupt()
  }
}

/**
 * A plugin that gives the `transclusion` and `link_card` nodes (or the
 * nodes `names` lists) an `EmbedView`.
 *
 * @since 0.9.0
 * @category views
 */
export const embedViewPlugin = (
  options: EmbedViewOptions,
  names: ReadonlyArray<string> = ["transclusion", "link_card"]
): Plugin =>
  new Plugin({
    props: {
      nodeViews: Record.fromEntries(
        names.map((name) => [
          name,
          (node: Node<any, any>, view: EditorView<any, any, any>) => new EmbedView(node, view, options)
        ])
      )
    }
  })
