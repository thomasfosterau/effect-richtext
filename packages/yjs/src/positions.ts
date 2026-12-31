// Positions that survive others' changes. A document position is found by
// walking the shared types, with the size each element's node has.
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Y from "yjs"
import type { Mapping } from "./codec.ts"

const isText = (type: Y.AbstractType<any>): type is Y.XmlText => type instanceof Y.XmlText

const sizeOf = (child: Y.XmlElement | Y.XmlText | Y.XmlHook, mapping: Mapping): number =>
  isText(child) ? child.length : (mapping.get(child)?.nodeSize ?? 0)

// The relative position of a position within a type's content.
const within = (type: Y.XmlFragment, pos: number, mapping: Mapping): Y.RelativePosition => {
  let left = pos
  for (const [index, child] of type.toArray().entries()) {
    const size = sizeOf(child, mapping)
    if (isText(child) && left <= size) return Y.createRelativePositionFromTypeIndex(child, left)
    if (left === 0) return Y.createRelativePositionFromTypeIndex(type, index)
    if (left < size && child instanceof Y.XmlElement) return within(child, left - 1, mapping)
    left -= size
  }
  return Y.createRelativePositionFromTypeIndex(type, type.length)
}

/** The relative position of a position in the document `root` holds. */
export const toRelative = (root: Y.XmlFragment, pos: number, mapping: Mapping): Y.RelativePosition =>
  // The start of an empty document stays its start when content arrives.
  Array.isReadonlyArrayEmpty(root.toArray())
    ? Y.createRelativePositionFromTypeIndex(root, 0, -1)
    : within(root, pos, mapping)

const sizeBefore = (type: Y.XmlFragment, index: number, mapping: Mapping): number =>
  type
    .toArray()
    .slice(0, index)
    .reduce((total, child) => total + sizeOf(child, mapping), 0)

const isDeleted = (type: Y.AbstractType<any>): boolean => type._item?.deleted === true

// Where a type is, or was before it was deleted, among its parent's items.
const indexInParent = (type: Y.AbstractType<any>): number => {
  let index = 0
  for (let item = type._item?.left; item; item = item.left) if (!item.deleted && item.countable) index += item.length
  return index
}

/** The position in the document `root` holds, or none when it isn't in there (yet). */
export const toAbsolute = (
  root: Y.XmlFragment,
  relative: Y.RelativePosition,
  mapping: Mapping
): Option.Option<number> => {
  const found = root.doc && Y.createAbsolutePositionFromRelativePosition(relative, root.doc)
  if (!found) return Option.none()
  // SAFETY: a document's fragment holds only XML types.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  let type = found.type as Y.XmlFragment | Y.XmlText
  let pos = isText(type) ? found.index : sizeBefore(type, found.index, mapping)
  while (type !== root) {
    const { parent }: Y.AbstractType<any> = type
    if (!(parent instanceof Y.XmlFragment)) return Option.none()
    // A deleted node's content collapses to where the node was.
    const inside = isDeleted(type) ? 0 : pos + (isText(type) ? 0 : 1)
    pos = inside + sizeBefore(parent, indexInParent(type), mapping)
    type = parent
  }
  return Option.some(pos)
}
