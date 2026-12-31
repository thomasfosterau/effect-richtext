import * as Predicate from "effect/Predicate"

/** @internal */
export function compareDeep(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (!Predicate.isObjectOrArray(left) || !Predicate.isObjectOrArray(right)) return false
  // Runs for every attribute comparison, so these stay plain loops.
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false
    // oxlint-disable-next-line effect/imperative-loops
    for (let index = 0; index < left.length; index++) if (!compareDeep(left[index], right[index])) return false
  } else {
    if (Array.isArray(right)) return false
    // oxlint-disable-next-line effect/imperative-loops
    for (const key in left) if (!(key in right) || !compareDeep(left[key], right[key])) return false
    // oxlint-disable-next-line effect/imperative-loops
    for (const key in right) if (!(key in left)) return false
  }
  return true
}
