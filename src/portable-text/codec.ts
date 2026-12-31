import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { type AnySchema, Fragment, type Node } from "../Model.ts"
import { treeCodec } from "../model/tree_codec.ts"
import { readBlocks } from "./decode.ts"
import { writeBlocks } from "./encode.ts"
import { formatFor } from "./format.ts"
import type { PortableTextBlock } from "./nodes.ts"
import type { PortableTextOptions } from "./options.ts"

const Blocks = Schema.declare((input: unknown): input is ReadonlyArray<PortableTextBlock> => Array.isArray(input), {
  expected: "an array of Portable Text blocks"
})

/**
 * An Effect `Schema` that decodes Portable Text into a document, and
 * encodes a document as Portable Text. Both fail with an issue at the path
 * of what has no equivalent.
 *
 * Without options, what the schema has a role for is converted as
 * `@portabletext/markdown` names it:
 *
 * - styles `normal`, `h1` to `h6` and `blockquote`;
 * - lists `bullet`, `number`, and `task`, with a `checked` field;
 * - decorators `strong`, `em`, `code` and `strike-through`;
 * - the annotation `link`, with an `href` and `title`;
 * - objects `code` (`language`, `code`), `image` (`src`, `alt`, `title`)
 *   and `horizontal-rule`.
 *
 * Portable Text is flat, so some structure isn't kept: quotes in a row, and
 * lists of one kind in a row, become one; list levels that are skipped are
 * closed up; an ordered list starts from 1; a list item can hold only one
 * block of text and then lists; and a quote only plain text and lists. Nor
 * are attributes that no option names, fields of blocks other than those
 * above, or marks on inline objects. An inline object that is alone in a
 * paragraph is written as a block.
 *
 * A block's `_key` is its id, for the node types that have an id
 * attribute. The other keys depend only on what is encoded.
 *
 * @since 0.12.0
 * @category schemas
 */
export const codec = <Sc extends AnySchema>(
  schema: Sc,
  options: PortableTextOptions<Sc> = {}
): Schema.Codec<Node<Sc>, ReadonlyArray<PortableTextBlock>> => {
  const format = formatFor(schema, options)
  return treeCodec(
    schema,
    Blocks,
    options,
    (blocks, walk) => {
      const content = readBlocks(blocks, format, walk)
      const doc: Node<any> = Option.getOrElse(
        schema.topNodeType.createAndFillOption(undefined, Fragment.fromArray(content)),
        () => walk.fail(`Content doesn't fit in a ${schema.topNodeType.name} node`)
      )
      return doc
    },
    (doc, walk) => writeBlocks(doc, format, walk)
  )
}
