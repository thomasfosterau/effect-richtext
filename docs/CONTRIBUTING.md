# Contributing

## Workflow

The main branch is `trunk`. Branch off `trunk`, open a pull request into `trunk`, and squash-merge with a conventional prefix (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).

- **Open a draft PR early**, so others can see the work is taken.
- **Rebase, don't merge.** Rebase onto `origin/trunk`; never merge `trunk` into your branch (GitHub's Update-branch button merges).
- **File issues** for bugs or improvements you spot outside your change, rather than fixing them in passing or leaving a TODO. Keep issue bodies evergreen: context, problem, findings and the chosen solution, edited in place.
- **Dependabot** keeps dependencies current; update one by hand only when your work needs it or Dependabot can't (see [Dependencies](#dependencies)).

## Toolchain

[Vite+](https://viteplus.dev) (`vp`) manages Node and pnpm; use it rather than calling them directly (`vp exec <bin>`, not `npx`). `vp install` installs dependencies, the git hooks and the Effect-patched `tsc` / `oxlint` (`prepare`). The pre-commit hook ([.vite-hooks/pre-commit](../.vite-hooks/pre-commit)) runs `vp staged` (format with fixes, then lint) and then `vp run fallow:audit`.

| Command | What it does |
| --- | --- |
| `vp check` | Format and lint (Oxfmt, Oxlint with the Effect presets), type-aware |
| `vp run check` | The type gate: `src`, then the tests and `tests/**/*.types.ts`, then `packages/*` |
| `vp run test:unit` | The `node` test project (happy-dom) |
| `vp run test:conformance` | TipTap, ProseKit and ProseMirror's add-ons with `prosemirror-*` aliased to `compat/*`, then the same suite on ProseMirror ([tests/conformance](../tests/conformance)) |
| `vp run test:browser` | prosemirror-view's suites in headless Chromium (installs it unless `PLAYWRIGHT_CHROMIUM_EXECUTABLE` names one) |
| `vp run build` | `vp pack` → `dist/` |
| `vp run bundle:budgets` | Checks what each entry costs an app, and that it tree-shakes, against `bundle-budgets.json`; `-- --write` resets the budgets |
| `vp run docgen` | Builds, then compiles and runs every JSDoc example; writes `docs/api/` (not committed) |
| `vp run bench` | Times `tests/bench/workloads.ts` on ProseMirror and on `dist/` (`BENCH_FILTER`, `BENCH_ROUNDS`); not a gate |
| `vp run ci` | Everything CI runs |
| `vp test run path/to/file` | One test file |

[Fallow](https://docs.fallow.tools) checks module boundaries (`.fallowrc.json`), complexity and duplication; use it to polish your work (`vp run fallow`), as guidance rather than dogma. The pre-commit hook runs `vp run fallow:audit`, which refreshes the coverage map and fails only on findings the change introduces against `origin/trunk`. `.fallow-baselines/` records what the port inherited from ProseMirror; re-save a baseline only to shrink it. Before deleting "unused" code, trace it: `vp exec fallow dead-code --trace <file>:<export>`.

## Coding guidelines

- **Effect.** Use Effect (v4) idioms throughout, and prefer Effect's own modules (`Option`, `Array`, `Match`, `Schema`, …) to hand-rolled equivalents; convert existing code when you touch it, where practical. Exceptions: non-Effect APIs (adapt them at the edge), the `compat/*` facade, which mirrors ProseMirror's API exactly, and hot paths where measurement shows plain code is needed (model, transform and view algorithms run per keystroke, so internals call the `…Unsafe` twins). Read the installed package rather than guessing an API (`node_modules/effect/`). [DESIGN.md](DESIGN.md) records the conventions: `x` / `xUnsafe` pairs, `Option` for absent values, one `Schema.TaggedError` family per layer.
- **Lint.** Every rule is at `error`: fix findings in code. A rule is `off`, for the project or for some files, only where it can't apply, with the reason beside it in `vite.config.ts`.
- **Packaging.** `dist/` is the product, one file per source module. The layout is Effect v4's: each public module is a PascalCase file (`src/Model.ts`), on its own PascalCase subpath and re-exported as a namespace from `src/index.ts`; its implementation lives in a lowercase directory (`src/model/`). A new module goes in `entries` (`vite.config.ts`), `exports` (`package.json`), `entry` and a boundary zone (`.fallowrc.json`), `src/index.ts` and the README table. A module with top-level statements needs a `sideEffects` entry in `package.json` and stays out of `index.ts`, as does a module that imports an optional peer (`/Annotation`, `/HtmlParser`, `/Svelte`); `/Pandoc` stays out too, as few need it. `compat/*` keeps ProseMirror's lowercase names. The lowercase `exports` aliases of 0.2 are deprecated and go in the next breaking release.
- **Packages.** The core package is the repository root. An integration whose dependency the core must not have is a package under `packages/<name>` (`packages/yjs`): it peers on the core, imports it by its public subpaths, and has its own `package.json`, `tsconfig.json`, `docgen.json`, README and `tests/`. The tasks above cover every package. A new one needs a `pack` config and an alias in `vite.config.ts`, a `tsc -p` in the `check` task, an entry and a zone in `.fallowrc.json`, and a [first publish](PUBLISHING.md#first-publish--new-package) by hand.
- **Tree shaking.** An app that uses one export must not ship the rest: `vp pack` writes one file per module (`unbundle`), so `export * as X` stays a namespace a bundler can take apart, and `scripts/pure-calls.ts` marks every call a module makes while loading as pure. So a call made for its effect is a statement of its own, never the value of a `const`.
- **Comments.** A file-level comment only for real context, in under 50 words. Doc comments where they help someone reading IntelliSense, adding to the signature; docgen requires `@since` and `@category` on exports, and its examples must be complete programs that run without throwing. Inline comments only for what the code can't say. Don't reference issues, PRs or CI runs.
- **Tests** follow the shared [testing policy](https://github.com/thomasfosterau/create/blob/trunk/docs/testing.md): they check logic. ProseMirror's suites are ported under `tests/` and are the spec; keep them close to the originals. `tests/fuzz.test.ts` feeds the parsers seeded mutations of valid input and lists the seeds that fail: add a new parser to it, and run it for longer after changing one (`FUZZ_RUNS=20000`). A bug it finds gets a test of its own. Don't test what the type system or a lint enforces; pin types in `tests/**/*.types.ts` instead. Tests import from `@effect/vitest` or `vite-plus/test`, never `vitest`.

## Before pushing

Run `vp run ci`, or the gates one at a time: `vp check`, `vp run check`, `vp run test:unit`, `vp run test:conformance`, `vp run test:browser`, `vp run bundle:budgets`, `vp run docgen` (builds first), `pnpm audit --audit-level high` (network). Say in the PR body which couldn't run.

CI ([ci.yml](../.github/workflows/ci.yml)) runs `vp run ci` on Node `lts`, and `vp run ci:node` (the suites and build) on `latest`; the dev container builds only when its inputs change. Workflows pin each action to a full commit SHA with its version in a comment (`uses: actions/checkout@<sha> # v7.0.1`); Dependabot updates both. `uvx zizmor --offline .github` audits the workflows.

## Changesets

Every change to the published package's behaviour carries a changeset (`vp exec changeset`), including doc-comment changes that reach the emitted `.d.ts` (`patch`). Other docs, CI and tooling changes need none. Never version or publish by hand: the Release workflow opens the `chore: version packages` PR, then isolates build/pack, npm OIDC publishing, and tagging in separate jobs. `vp run release:dry-run` shows what a local release would publish; see [PUBLISHING.md](PUBLISHING.md).

A change to the stored JSON of a node or mark this package defines (`SchemaBasic`, `SchemaList`, `/Extensions`' `define…` helpers) is breaking for stored documents, so it ships its migration. Export the `Migration.Rewrite`s for it from the module that defines the node, in a `migrations` record keyed by the release (`export const migrations = { "0.6.0": [Migration.renameNode("code_block", "codeBlock")] }`), test that they turn the old JSON into the new, and say in the changeset which entry consumers fold into their next document version's step.

## Dependencies

Dependabot ([dependabot.yml](../.github/dependabot.yml)) opens every update weekly, on Wednesday morning Melbourne time: the named runtime sets (`effect` and the like) each in one PR, and every other development dependency in the single `toolchain` group. Security updates skip the schedule and open as soon as an advisory lands, one PR each. Vite+ selects Node.js from `.node-version` and pnpm from `packageManager`; pnpm's own switching is off (`runtimeOnFail` / `pmOnFail`), so one version of each is installed and used. `packageManager` also pins pnpm with the SHA-512 of its `pnpm` npm tarball, and Vite+ fails on a mismatch. From pnpm 12 the executable is in the `@pnpm/exe.*` platform package, which the pin does not cover: Vite+ checks that against the registry's `dist.integrity`. After changing the version, print the new pin with `vp pm view pnpm@<v> dist.integrity | cut -d- -f2 | base64 -d | od -An -v -tx1 | tr -d ' \n'` and write it as `pnpm@<v>+sha512.<hex>`.

Every external version is in the `pnpm-workspace.yaml` catalog; `package.json` uses `catalog:` / `catalog:peers`. After editing the catalog, run `vp install` and commit `pnpm-lock.yaml`. Dependabot groups the sets that must move together but can't make these moves; make them in a PR from a new branch started from its head (never push to a `dependabot/*` branch, which stops it rebasing), and it closes its own PR once yours merges:

- **Toolchain** (`vite-plus`): run `vp dlx --package=vite-plus@<v> vp migrate --no-interactive` to re-pin `vite` and `vitest`, then drop any `minimumReleaseAgeExclude` it adds, and move the `.devcontainer/devcontainer.json` image tag to the same version. `typescript` / `@typescript/native` move only with an `@effect/tsgo` that supports them.
- **Peers**: raise `catalogs.peers.effect` only when a dependency requires it; that is a breaking change.
