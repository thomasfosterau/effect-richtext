import type { AnySchema, Attrs, DocFromJSONOptions, MarkNames, Node, NodeNames } from "../Model.ts"
import type { PortableTextBlock, PortableTextObject } from "./nodes.ts"

/**
 * A node type, and the attributes that tell its nodes from the type's others.
 *
 * @since 0.12.0
 * @category models
 */
export interface NodeTarget<Sc extends AnySchema = AnySchema> {
  readonly node: NodeNames<Sc>
  readonly attrs?: Attrs
}

/**
 * The node types of a kind of list and of its items.
 *
 * @since 0.12.0
 * @category models
 */
export interface ListTarget<Sc extends AnySchema = AnySchema> {
  readonly list: NodeTarget<Sc>
  readonly item: NodeTarget<Sc>
}

/**
 * How an object's fields, other than `_type` and `_key`, become the
 * attributes of a node or mark. Without these, attributes keep their names
 * and values, and those that are `null` are left out of the object. `fail`
 * fails the decode, at the object's path.
 *
 * @since 0.12.0
 * @category models
 */
export interface FieldsCodec {
  readonly toAttrs?: (fields: Readonly<Record<string, unknown>>, fail: (message: string) => never) => Attrs
  readonly fromAttrs?: (attrs: Attrs) => Readonly<Record<string, unknown>>
}

/**
 * The mark type that stands for an annotation.
 *
 * @since 0.12.0
 * @category models
 */
export interface AnnotationCodec<Sc extends AnySchema = AnySchema> extends FieldsCodec {
  readonly mark: MarkNames<Sc>
}

/**
 * What an `ObjectCodec`'s `decode` works with.
 *
 * @since 0.12.0
 * @category models
 */
export interface DecodeObjectState<Sc extends AnySchema = AnySchema> {
  readonly schema: Sc
  /** Make the codec's node, with the object's key as its id. Fails when the content doesn't fit. */
  readonly node: (attrs?: Attrs, content?: ReadonlyArray<Node<any, any>>) => Node<any, any>
  /** Read the Portable Text that a field of the object holds. */
  readonly blocks: (field: string) => ReadonlyArray<Node<any, any>>
  /** Fail the decode, at the object's path. */
  readonly fail: (message: string) => never
}

/**
 * What an `ObjectCodec`'s `encode` works with.
 *
 * @since 0.12.0
 * @category models
 */
export interface EncodeObjectState {
  /** Write a node's children as Portable Text. */
  readonly blocks: (node: Node<any, any>) => ReadonlyArray<PortableTextBlock>
  /** Fail the encode, at the node's path. */
  readonly fail: (message: string) => never
}

/**
 * The node type that stands for a custom block or inline object: a leaf
 * whose attributes are the object's fields, or, with `decode` and `encode`,
 * any node.
 *
 * @since 0.12.0
 * @category models
 */
export type ObjectCodec<Sc extends AnySchema = AnySchema> =
  | (FieldsCodec & { readonly node: NodeNames<Sc>; readonly decode?: never; readonly encode?: never })
  | {
      readonly node: NodeNames<Sc>
      readonly decode: (object: PortableTextObject, state: DecodeObjectState<Sc>) => Node<any, any>
      /** The object's fields, other than `_type` and `_key`. */
      readonly encode: (node: Node<any, any>, state: EncodeObjectState) => Readonly<Record<string, unknown>>
    }

/**
 * Options for `codec`. Entries add to the defaults it describes, or replace those of the same name.
 *
 * @since 0.12.0
 * @category models
 */
export interface PortableTextOptions<Sc extends AnySchema = AnySchema> extends DocFromJSONOptions {
  /** By style. A node that isn't a textblock, such as a quote, goes around the blocks in a row that have the style. */
  readonly styles?: { readonly [style: string]: NodeTarget<Sc> }
  /** By `listItem`. */
  readonly lists?: { readonly [listItem: string]: ListTarget<Sc> }
  /** The mark type of each decorator. */
  readonly decorators?: { readonly [decorator: string]: MarkNames<Sc> }
  /** By the `_type` of the entry in `markDefs`. */
  readonly annotations?: { readonly [type: string]: AnnotationCodec<Sc> }
  /** By `_type`, for objects among the blocks and within them. */
  readonly customBlocks?: { readonly [type: string]: ObjectCodec<Sc> }
  /** Node types that keep, whole and in an attribute named `value`, the objects that have no codec, which otherwise fail. */
  readonly fallback?: { readonly block?: NodeNames<Sc>; readonly inline?: NodeNames<Sc> }
  /** The attribute that holds a block's `_key`, for the node types that have it. Defaults to `id`, as in `/BlockId`. */
  readonly idAttribute?: string
}
