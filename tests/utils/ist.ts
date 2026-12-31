/**
 * A tiny shim reproducing the `ist` assertion helper used by the
 * ProseMirror test suites, implemented on top of `@effect/vitest`'s
 * `assert`. Keeps ported tests close to the originals.
 */
import { assert } from "@effect/vitest"
import * as Array from "effect/Array"
import * as HashMap from "effect/HashMap"
import * as Predicate from "effect/Predicate"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import { getSome } from "./option.ts"

type Cmp<A, B> = string | ((a: A, b: B) => boolean)

const ops = HashMap.make<ReadonlyArray<readonly [string, (a: any, b: any) => boolean]>>(
  ["==", (left, right) => left == right],
  ["===", (left, right) => left === right],
  ["!=", (left, right) => left != right],
  ["<", (left, right) => left < right],
  ["<=", (left, right) => left <= right],
  [">", (left, right) => left > right],
  [">=", (left, right) => left >= right]
)

const quote = Schema.encodeSync(Schema.fromJsonString(Schema.String))

const show = (input: unknown): string =>
  Result.getOrElse(
    Result.try(() => (Predicate.isString(input) ? quote(input) : String(input))),
    () => Object.prototype.toString.call(input)
  )

function ist(value: unknown): void
function ist<A, B>(value: A, expected: B, cmp?: Cmp<A, B>): void
function ist(value: any, expected: any, cmp: (a: any, b: any) => boolean): void
function ist(value: unknown, ...rest: Array<unknown>): void {
  if (Array.isArrayEmpty(rest)) {
    assert.ok(value, `Expected ${show(value)} to be truthy`)
    return
  }
  // SAFETY: the overloads pass the expected value, then an optional comparison.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const [expected, cmp] = rest as [unknown, Cmp<unknown, unknown>?]
  if (cmp === undefined) {
    assert.ok(
      // Like `ist`, the default comparison is `==`.
      value == expected,
      `${show(value)} !== ${show(expected)}`
    )
    return
  }
  const some = Predicate.isString(cmp) ? getSome(HashMap.get(ops, cmp), `unknown comparison ${cmp}`) : cmp
  assert.ok(
    some(value, expected),
    `${show(value)} ${Predicate.isString(cmp) ? cmp : cmp.name || "cmp"} ${show(expected)} failed`
  )
}

ist.throws = (transform: () => void, pattern?: RegExp | string | ((e: any) => boolean)): void => {
  const result = Result.try(transform)
  assert.ok(Result.isFailure(result), "Expected function to throw")
  if (pattern !== undefined && Result.isFailure(result)) {
    const error = result.failure
    const msg = Predicate.isError(error) ? error.message : String(error)
    if (Predicate.isString(pattern)) assert.ok(msg.includes(pattern), `Error ${show(msg)} does not include ${pattern}`)
    else if (Predicate.isRegExp(pattern)) assert.ok(pattern.test(msg), `Error ${show(msg)} does not match ${pattern}`)
    else assert.ok(pattern(error), `Error ${show(msg)} did not satisfy predicate`)
  }
}

export default ist
