import * as Effect from "effect/Effect"
import { identity } from "effect/Function"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as SchemaIssue from "effect/SchemaIssue"

const Path = Schema.Array(Schema.Union([Schema.String, Schema.Finite]))

/**
 * A foreign tree, or a document, that can't be converted: what is wrong, and where.
 *
 * @internal
 */
export class TreeError extends Schema.TaggedError<TreeError, { readonly brand: unique symbol }>()("TreeError", {
  message: Schema.String,
  path: Path
}) {}

/**
 * Where a walk over a tree is, so that what it throws says where. Errors
 * that `isExpected` recognises become `TreeError`s; others are left as they are.
 *
 * @internal
 */
export class Walk {
  private path: ReadonlyArray<string | number> = []

  constructor(private readonly isExpected: (u: unknown) => u is { readonly message: string }) {}

  at<A>(keys: ReadonlyArray<string | number>, transform: () => A): A {
    const outer = this.path
    this.path = [...outer, ...keys]
    const result = Result.mapError(Result.try(transform), (error) =>
      this.isExpected(error) ? new TreeError({ message: error.message, path: this.path }) : error
    )
    this.path = outer
    return Result.match(result, {
      onSuccess: identity,
      onFailure: (error) => {
        throw error
      }
    })
  }

  fail(message: string): never {
    throw new TreeError({ message, path: this.path })
  }
}

/**
 * Run part of a conversion, changing the paths of its failures.
 *
 * @internal
 */
export const relocate = <A>(transform: () => A, path: (path: TreeError["path"]) => TreeError["path"]): A =>
  Result.match(Result.try(transform), {
    onSuccess: identity,
    onFailure: (error) => {
      throw error instanceof TreeError ? new TreeError({ message: error.message, path: path(error.path) }) : error
    }
  })

/**
 * Run a conversion for a codec, failing with an issue at the path of what couldn't be converted.
 *
 * @internal
 */
export const convert = <A>(transform: () => A): Effect.Effect<A, SchemaIssue.Issue> =>
  Effect.suspend(() =>
    Result.match(Result.try(transform), {
      onSuccess: Effect.succeed,
      onFailure: (error) =>
        error instanceof TreeError
          ? Effect.fail(new SchemaIssue.Pointer(error.path, new SchemaIssue.InvalidValue({ message: error.message })))
          : Effect.die(error)
    })
  )
