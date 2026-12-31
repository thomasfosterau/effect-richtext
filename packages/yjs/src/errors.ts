import * as Schema from "effect/Schema"

/**
 * Shared content that doesn't fit the document schema, or plugins that
 * can't work together: `undo` or `cursors` without `sync`, or a fragment
 * that isn't part of a `Y.Doc`.
 *
 * @since 0.1.0
 * @category errors
 */
export class YjsError extends Schema.TaggedError<YjsError, { readonly brand: unique symbol }>()("YjsError", {
  message: Schema.String
}) {}
