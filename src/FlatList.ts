/**
 * Flat lists, ported from `prosemirror-flat-list`: a single `list` node
 * (with `kind` bullet, ordered, task or toggle, and `order`, `checked`
 * and `collapsed` attributes) whose nesting is the nesting of the nodes
 * themselves. It reads and writes the same JSON as prosemirror-flat-list,
 * and comes with its commands, keymap, input rules, plugins, Markdown
 * rules and `defineFlatList` for `/Extensions`.
 *
 * @since 0.7.0
 */

/** @since 0.7.0 */
export * from "./flat-list/collapsed.ts"
/** @since 0.7.0 */
export * from "./flat-list/dedent.ts"
/** @since 0.7.0 */
export * from "./flat-list/extension.ts"
/** @since 0.7.0 */
export * from "./flat-list/indent.ts"
/** @since 0.7.0 */
export * from "./flat-list/inputrules.ts"
/** @since 0.7.0 */
export * from "./flat-list/join.ts"
/** @since 0.7.0 */
export * from "./flat-list/keymap.ts"
/** @since 0.7.0 */
export * from "./flat-list/markdown.ts"
/** @since 0.7.0 */
export * from "./flat-list/migrate.ts"
/** @since 0.7.0 */
export * from "./flat-list/move.ts"
/** @since 0.7.0 */
export * from "./flat-list/plugins.ts"
/** @since 0.7.0 */
export * from "./flat-list/schema.ts"
export {
  /** @since 0.7.0 */
  getSafeSelection,
  /** @since 0.7.0 */
  setSafeSelection
} from "./flat-list/selection.ts"
/** @since 0.7.0 */
export * from "./flat-list/split.ts"
export {
  /** @since 0.7.0 */
  findCheckboxInListItem,
  /** @since 0.7.0 */
  findListsRange,
  /** @since 0.7.0 */
  getListType,
  /** @since 0.7.0 */
  isCollapsedListNode,
  /** @since 0.7.0 */
  isListNode,
  /** @since 0.7.0 */
  isListsRange,
  /** @since 0.7.0 */
  isListType,
  /** @since 0.7.0 */
  rangeToString,
  /** @since 0.7.0 */
  unwrapListSlice
} from "./flat-list/utils.ts"
/** @since 0.7.0 */
export * from "./flat-list/wrap.ts"

/**
 * The flat list stylesheet (from `prosemirror-flat-list`'s `style.css`):
 * bullets, ordered counters (from `data-list-order`), task checkboxes
 * and toggle triangles, and hiding a collapsed toggle list's content. Add
 * it to the page (for example with `injectCSS` from `/ViewCss`) or
 * provide your own.
 *
 * @since 0.7.0
 * @category styles
 */
export const flatListCSS: string = `.prosemirror-flat-list {
  padding: 0;
  margin-top: 0;
  margin-bottom: 0;
  margin-left: 32px;
  position: relative;
  display: list-item;
  list-style: none;
}
.prosemirror-flat-list.ProseMirror-selectednode {
  outline: none;
}
.prosemirror-flat-list.ProseMirror-selectednode:after {
  content: "";
  position: absolute;
  left: -32px;
  right: -2px;
  top: -2px;
  bottom: -2px;
  border: 2px solid #8cf;
  pointer-events: none;
}
.prosemirror-flat-list[data-list-kind="bullet"] {
  list-style: disc;
}
/* Keep the counters of nested lists from changing the parent's. */
.prosemirror-flat-list[data-list-kind="ordered"] > * {
  contain: style;
}
.prosemirror-flat-list[data-list-kind="ordered"]::before {
  position: absolute;
  right: 100%;
  font-variant-numeric: tabular-nums;
  content: counter(prosemirror-flat-list-counter, decimal) ". ";
}
.prosemirror-flat-list[data-list-kind="ordered"] {
  counter-increment: prosemirror-flat-list-counter;
}
/* The first list node of a run resets the counter, to its order if it has one. */
.prosemirror-flat-list[data-list-kind="ordered"]:first-child,
:not(.prosemirror-flat-list[data-list-kind="ordered"]) + .prosemirror-flat-list[data-list-kind="ordered"] {
  counter-reset: prosemirror-flat-list-counter;
}
@supports (counter-set: prosemirror-flat-list-counter 1) {
  .prosemirror-flat-list[data-list-kind="ordered"]:first-child[data-list-order],
  :not(.prosemirror-flat-list[data-list-kind="ordered"]) + .prosemirror-flat-list[data-list-kind="ordered"][data-list-order] {
    counter-set: prosemirror-flat-list-counter var(--prosemirror-flat-list-order);
  }
}
/* Safari before 17.2 has no counter-set. */
@supports not (counter-set: prosemirror-flat-list-counter 1) {
  .prosemirror-flat-list[data-list-kind="ordered"]:first-child[data-list-order],
  :not(.prosemirror-flat-list[data-list-kind="ordered"]) + .prosemirror-flat-list[data-list-kind="ordered"][data-list-order] {
    counter-increment: prosemirror-flat-list-counter var(--prosemirror-flat-list-order);
  }
}
.prosemirror-flat-list[data-list-kind="task"] > .list-marker,
.prosemirror-flat-list[data-list-kind="toggle"] > .list-marker {
  position: absolute;
  right: 100%;
  text-align: center;
  width: 1.5em;
  width: 1lh;
}
.prosemirror-flat-list[data-list-kind="task"] > .list-marker,
.prosemirror-flat-list[data-list-kind="task"] > .list-marker * {
  cursor: pointer;
}
.prosemirror-flat-list[data-list-kind="toggle"] > .list-marker::before {
  content: "\\23F7";
}
.prosemirror-flat-list[data-list-kind="toggle"][data-list-collapsable][data-list-collapsed] > .list-marker::before {
  content: "\\23F5";
}
.prosemirror-flat-list[data-list-kind="toggle"][data-list-collapsable] > .list-marker {
  cursor: pointer;
}
.prosemirror-flat-list[data-list-kind="toggle"]:not([data-list-collapsable]) > .list-marker {
  opacity: 40%;
  pointer-events: none;
}
/* A collapsed toggle list hides its children after the first. */
.prosemirror-flat-list[data-list-kind="toggle"][data-list-collapsable][data-list-collapsed] > .list-content > *:nth-child(n + 2) {
  display: none;
}
`
