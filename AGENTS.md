# AGENTS.md

Read [README.md](README.md) and [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) first; [docs/DESIGN.md](docs/DESIGN.md) before changing a module.

- You may open PRs in this repo. Out-of-scope work you spot goes in an issue; then move on. Use the GitHub MCP tools or `gh`.
- Use Effect idioms and Effect v4's own modules; adapt non-Effect APIs at the edge.

## Pitfalls

- **ProseMirror's ported suites are the spec.** The `compat/*` facade mirrors ProseMirror's API exactly (names, `null`, exceptions), not this repo's conventions. The core may diverge where `compat/*` can't observe it.
- **Hot paths stay synchronous.** Don't route model, transform or view inner loops through `Effect` or a Schema decode.
- **Type inference is API.** Widening a command's `R` to `any` or dropping an `E` is a regression even when tests pass; pin it in `tests/**/*.types.ts`.
- **Never bulk-autofix** `typescript/no-unnecessary-type-assertion` / `-type-arguments`: tsrs disagrees with the `check` task's tsc. Fix by hand against `vp run check`.
- **Browser tests** need Chromium; in agent containers set `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium`.

## Native packages

`native/` holds the Swift, Kotlin and C# renderers ([native/README.md](native/README.md)). They replay `native/fixtures`, which the core generates.

- **After changing `src/`, `tests/native/` or `tests/transform/`,** run `vp run native:fixtures` and commit the result. `vp run ci` does not check this; `vp run native:fixtures:check` does, as the Native workflow's `fixtures` job.
- **Build them locally before pushing,** rather than iterating in CI. On Linux (the dev container has JDK 17 and the .NET SDK; Swift comes from `swiftly install "$(cat .swift-version)"`):
  - `swift test` at the root;
  - `./gradlew build` in `native/kotlin` (`./gradlew :core:jvmTest :compose:desktopTest` without an Android SDK);
  - `dotnet test --project tests/EffectRichText.Tests` in `native/windows`, and `dotnet build src/EffectRichText.WinUI -p:AppxGeneratePriEnabled=false` to compile the WinUI C#.
- Only CI runs the iOS build, the WinUI XAML compiler, `makepri` and the snapshots. The toolchains are pinned: `.swift-version` with the Xcode and container in `native.yml`, `native/windows/global.json`, and JDK 17.

## Git hooks

- **`VP_GIT_HOOKS=0` is the recommended way to skip Git hooks.** Use it only when a hook fails for a reason unrelated to the changes being made or committed, such as a sandbox or tooling failure. If a hook fails because of those changes, fix the changes and rerun the hook instead of skipping it.

## Tests

Follow the shared [testing policy](https://github.com/thomasfosterau/create/blob/trunk/docs/testing.md): lints and type checks first; unit tests only for what they can't check, and never trivial; integration tests with mocked collaborators before end-to-end tests. Say in the PR which level a new test belongs to.

## Pull requests

- **Write the PR body with the `pr` skill** from Matt Pocock's skills (`mattpocock-skills:pr`), filling in the repository's pull request template where there is one.
- **Size PRs by judgment, not rules.** Fewer PRs are better: each one costs a CI run and can conflict with others, so don't slice a change into many small PRs. But don't hold back work that's ready to merge while a small remaining piece is finished: open it, and follow up. Keep each PR reviewable. An issue or a thread can take one PR or several, and one PR can cover several issues; do what makes sense.
- **Resolve merge conflicts before you hand a PR over.** Rebase onto `origin/trunk` and push; a PR that conflicts with `trunk` isn't finished.
- **Mark the PR ready for review before CI runs.** As soon as the initial implementation is pushed, undraft the PR — do not wait for CI to finish, for reviews, or for the owner to do it.
- **Watch the PR through to merge.** Monitor CI runs and review activity without being prompted. Fix CI failures, resolve merge conflicts, and address review findings yourself. The task is not done until the PR is merged or explicitly closed; do not stop at "opened a draft and waited."
- **Identify yourself as an agent.** End every PR body and issue you open with a footer line: `— Opened by <agent name> (AI agent)`.

## Fallow

- `vp install` links the `fallow` skill into `.claude/skills/fallow` from the installed package (approved under `permissions` in `pnpm-workspace.yaml`); the repository's own fallow rules are in [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).
