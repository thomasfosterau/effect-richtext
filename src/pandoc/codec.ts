import { Document } from "@thomasfosterau/effect-document/schema"
import * as Schema from "effect/Schema"
import type { AnySchema, DocFromJSONOptions, Node } from "../Model.ts"
import { treeCodec } from "../model/tree_codec.ts"
import { fromPandoc, type FromPandocHandlers } from "./from_pandoc.ts"
import { toPandoc, type ToPandocHandlers } from "./to_pandoc.ts"

/**
 * Options for `codec`: handlers that add to or replace the default ones,
 * and the URL policy of decoded links and images (see
 * `DocFromJSONOptions`).
 *
 * @since 0.13.0
 * @category models
 */
export interface PandocOptions<Sc extends AnySchema = AnySchema> extends DocFromJSONOptions {
  readonly fromPandoc?: FromPandocHandlers<Sc>
  readonly toPandoc?: ToPandocHandlers<Sc>
}

/**
 * An Effect `Schema` that decodes an effect-document `Document`, whose
 * nodes are those of Pandoc, into a document, and encodes a document as one.
 *
 * Nodes are read into the first type of the schema that plays the
 * matching role, and written by the roles their types play: `Role.heading`
 * is a `Header`, `Role.link` a `Link`, `Role.table` a `Table`. A `Note` is
 * a footnote reference and its definition, an item that starts with a
 * checkbox a task, and `Math` the nodes of `/Maths`. Handlers cover other
 * types.
 *
 * Decoding fails, with the path of the node, on a node that has no handler
 * (`Underline`, `Superscript`, `Subscript`, `SmallCaps`, `DefinitionList`
 * and raw content have none by default) or that the schema has no type for.
 * What a schema has no place for is read as plainer content: a `Span`,
 * `Div` or `Cite` as what is in it, a caption as a paragraph, and quotation
 * marks as text. Metadata, embedded resources, and attributes other than an
 * id are left out.
 *
 * Encoding fails on types without a handler, and on footnotes that refer to
 * others. It leaves out the widths of columns, ids on anything but headings,
 * code blocks and tables, and footnotes that nothing refers to. Header cells
 * below a table's head have the class `header`, and what follows a code
 * block's language is its `meta` attribute.
 *
 * @since 0.13.0
 * @category schemas
 */
export const codec = <Sc extends AnySchema>(
  schema: Sc,
  options: PandocOptions<Sc> = {}
): Schema.Codec<Node<Sc>, Document> =>
  treeCodec(
    schema,
    Schema.toType(Document),
    options,
    (document, walk) => fromPandoc(schema, document, options.fromPandoc ?? {}, walk),
    (doc, walk) => toPandoc(doc, options.toPandoc ?? {}, walk)
  )
