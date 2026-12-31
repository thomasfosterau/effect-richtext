import * as Array from "effect/Array"

const time = (run: () => void): number => {
  const start = performance.now()
  run()
  return performance.now() - start
}

/**
 * How much longer `run(8 * n)` takes than `run(n)`. Linear work gives about
 * 8 and quadratic about 64, however fast the machine, so assert the ratio
 * rather than a time budget. Each size counts its fastest of six runs,
 * taken in turns so that a busy moment doesn't fall on one size alone.
 */
export const growth = (run: (n: number) => void, count: number): number => {
  run(8 * count) // warm up
  const times = Array.makeBy(6, () => [time(() => run(count)), time(() => run(8 * count))] as const)
  const fastest = (size: 0 | 1) => Math.min(...times.map((pair) => pair[size]))
  // The floor keeps a very fast small run from inflating the ratio.
  return fastest(1) / Math.max(fastest(0), 1)
}

/** Linear growth stays under this ratio. */
export const LINEAR = 24
