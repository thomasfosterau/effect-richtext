/**
 * The steps for marks and attributes that differ between two documents
 * with the same nodes and text. None of them moves a position.
 *
 * @internal
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import { type AnySchema, type Attrs, Mark, type Node } from "../Model.ts"
import { compareDeep } from "../model/comparedeep.ts"
import { AttrStep } from "./attr_step.ts"
import { AddMarkStep, RemoveMarkStep } from "./mark_step.ts"
import { ReplaceStep } from "./replace_step.ts"
import type { Step } from "./step.ts"

/** @internal */
export interface AttrChange {
  readonly name: string
  readonly value: unknown
}

/**
 * The attributes that `right` has other values for.
 *
 * @internal
 */
export const changedAttrs = (left: Node<any>, right: Node<any>): ReadonlyArray<AttrChange> => {
  const attrsA: Attrs = left.attrs
  const attrsB: Attrs = right.attrs
  return Record.keys(attrsB)
    .filter((name) => !compareDeep(attrsA[name], attrsB[name]))
    .map((name) => ({ name, value: attrsB[name] }))
}

// A stretch of one text or inline leaf node in both documents.
interface Segment<Sc extends AnySchema> {
  readonly from: number
  readonly to: number
  readonly marksA: ReadonlyArray<Mark<Sc>>
  readonly marksB: ReadonlyArray<Mark<Sc>>
}

interface Visitor<Sc extends AnySchema> {
  readonly node: (a: Node<Sc>, b: Node<Sc>, pos: number) => void
  readonly leaf: (segment: Segment<Sc>) => void
}

// Text is split into nodes by its marks, so the children of `a` and `b`
// needn't line up: step through both, one shared stretch at a time.
const visitBoth = <Sc extends AnySchema>(
  firstNode: Node<Sc>,
  secondNode: Node<Sc>,
  start: number,
  visitor: Visitor<Sc>
): void => {
  let pos = start
  let indexA = 0
  let indexB = 0
  let endA = start
  let endB = start
  while (indexA < firstNode.childCount && indexB < secondNode.childCount) {
    const childA = firstNode.childUnsafe(indexA)
    const childB = secondNode.childUnsafe(indexB)
    if (endA === pos) endA += childA.nodeSize
    if (endB === pos) endB += childB.nodeSize
    const to = Math.min(endA, endB)
    if (childA.isLeaf) visitor.leaf({ from: pos, to, marksA: childA.marks, marksB: childB.marks })
    else {
      visitor.node(childA, childB, pos)
      visitBoth(childA, childB, pos + 1, visitor)
    }
    if (endA === to) indexA++
    if (endB === to) indexB++
    pos = to
  }
}

type MarkStep<Sc extends AnySchema> = AddMarkStep<Sc> | RemoveMarkStep<Sc>

// The steps for one kind of change, each extended while the next segment
// changes the same mark.
const markSteps = <Sc extends AnySchema>(
  segments: ReadonlyArray<Segment<Sc>>,
  marksOf: (segment: Segment<Sc>) => ReadonlyArray<Mark<Sc>>,
  make: (from: number, to: number, mark: Mark<Sc>) => MarkStep<Sc>
): ReadonlyArray<MarkStep<Sc>> => {
  const steps: Array<MarkStep<Sc>> = []
  let open: ReadonlyArray<number> = []
  segments.forEach((segment) => {
    open = marksOf(segment).map((mark) => {
      const index = Array.findFirst(
        open,
        (position) => steps[position].to === segment.from && steps[position].mark.eq(mark)
      )
      if (Option.isNone(index)) return steps.push(make(segment.from, segment.to, mark)) - 1
      steps[index.value] = make(steps[index.value].from, segment.to, mark)
      return index.value
    })
  })
  return steps
}

const without = <Sc extends AnySchema>(
  marks: ReadonlyArray<Mark<Sc>>,
  others: ReadonlyArray<Mark<Sc>>
): ReadonlyArray<Mark<Sc>> => marks.filter((mark) => !mark.isInSet(others))

// Marks of one type that are allowed together keep the order they were
// added in, which adding and removing single marks can't always give.
const hasRepeatedType = ({ marksB }: Segment<any>): boolean =>
  marksB.some((mark, index) => index > 0 && marksB[index - 1].type === mark.type)

/**
 * The steps that give the nodes and text of `left` the marks and attributes
 * they have in `right`.
 *
 * @internal
 */
export const markupSteps = <Sc extends AnySchema>(left: Node<Sc>, right: Node<Sc>): ReadonlyArray<Step<Sc>> => {
  const attributes: Array<Step<Sc>> = []
  const segments: Array<Segment<Sc>> = []
  visitBoth(left, right, 0, {
    node: (nodeA, nodeB, pos) => {
      attributes.push(...changedAttrs(nodeA, nodeB).map(({ name, value }) => new AttrStep<Sc>(pos, name, value)))
    },
    leaf: (segment) => {
      if (!Mark.sameSet(segment.marksA, segment.marksB)) segments.push(segment)
    }
  })
  const ordered = segments.filter(hasRepeatedType)
  const simple = segments.filter((segment) => !hasRepeatedType(segment))
  return [
    ...attributes,
    // Removed first, since a mark can exclude the one that takes its place.
    ...markSteps(
      simple,
      ({ marksA, marksB }) => without(marksA, marksB),
      (from, to, mark) => new RemoveMarkStep(from, to, mark)
    ),
    ...markSteps(
      simple,
      ({ marksA, marksB }) => without(marksB, marksA),
      (from, to, mark) => new AddMarkStep(from, to, mark)
    ),
    ...ordered.map(({ from, to }) => new ReplaceStep(from, to, right.sliceUnsafe(from, to)))
  ]
}
