import * as Arr from "effect/Array"
import * as Rec from "effect/Record"
import * as S from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import { convert, Walk } from "../internal/tree.ts"
import { isModelError } from "./errors.ts"
import { applyUrlPolicy, type DocFromJSONOptions } from "./json.ts"
import { Node } from "./node.ts"
import type { AnySchema, Attrs, MarkType, NodeType } from "./schema.ts"

/**
 * A codec between documents and trees of another format, from functions
 * that walk each, which throw `TreeError`s.
 *
 * @internal
 */
export const treeCodec = <Sc extends AnySchema, T>(
  schema: Sc,
  tree: S.Codec<T>,
  options: DocFromJSONOptions,
  read: (tree: T, walk: Walk) => Node<Sc>,
  write: (doc: Node<Sc>, walk: Walk) => T
): S.Codec<Node<Sc>, T> => {
  const target = S.declare((u: unknown): u is Node<Sc> => u instanceof Node && u.type === schema.topNodeType, {
    title: "Document"
  })
  return tree.pipe(
    S.decodeTo(target, {
      decode: SchemaGetter.transformEffect((input: T) =>
        convert(() => {
          const walk = new Walk(isModelError)
          return walk.at([], () => {
            const doc = applyUrlPolicy(read(input, walk), options)
            doc.checkUnsafe()
            return doc
          })
        })
      ),
      encode: SchemaGetter.transformEffect((doc: Node<Sc>) => convert(() => write(doc, new Walk(isModelError))))
    })
  )
}

/**
 * The attributes, unless the type lacks one, whose value would be lost.
 *
 * @internal
 */
export const knownAttrs = (
  type: NodeType<any, any> | MarkType<any, any>,
  attrs: Attrs,
  fail: (message: string) => never
): Attrs => {
  const unknown = Rec.keys(attrs).filter((name) => !Rec.has(type.attrs, name))
  return Arr.match(unknown, {
    onEmpty: () => attrs,
    onNonEmpty: (names) => fail(`${type.name} has no attribute named ${names.join(", ")}`)
  })
}
