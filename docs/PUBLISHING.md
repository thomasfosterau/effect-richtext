# Publishing

Releases use [Changesets](https://github.com/changesets/changesets) and npm [trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC); there is no `NPM_TOKEN`.

## Flow

1. A change that affects the published package carries a changeset (`vp exec changeset`).
2. On `trunk`, the [Release](../.github/workflows/release.yml) workflow opens or updates a "chore: version packages" PR (`pnpm run version`: `changeset version`, `vp fmt`, lockfile refresh; `"format": false` in `.changeset/config.json` because Changesets' own formatter detection picks Vite+'s IDE-only `oxfmt` shim).
3. Merging that PR runs three isolated jobs:
   - **Build** (`contents: read`, no `id-token`) installs with `--ignore-scripts` and no cache, runs the existing build/dist checks, and uses `changesets/action/pack` to emit tarballs plus `publish-plan.json` with SHA-256 integrity metadata. It publishes nothing unless the commit is the merge of the `chore: version packages` PR.
   - **Publish** (the protected `release` environment, `contents: read` and `id-token: write`) installs nothing, downloads the artifact into a fresh temporary directory, verifies every tarball and its package name/version, then publishes those exact tarballs with `vp pm publish --ignore-scripts`.
   - **Tag** (`contents: write`, no `id-token`) runs only after publishing succeeds and pushes the Changesets tags and GitHub releases.

`vp run release:dry-run` builds and lists what `vp pm publish` would publish, without publishing or tagging.

## One-time setup

1. **Settings → Actions → General**: allow GitHub Actions to create pull requests.
2. **Bootstrap the package**: a trusted publisher needs an existing package, so publish the first version by hand from a clean `trunk`: `vp install --frozen-lockfile`, `vp run release:dry-run`, then `vp run release`, then `git push origin --tags`.
3. **npm → package → Settings → Trusted Publisher**: GitHub Actions, `thomasfosterau/effect-richtext`, workflow `release.yml`, environment `release`. Remove any automation tokens.
4. **Settings → Environments → `release`**: deployments from `trunk` only; the owner as a required reviewer.
5. **Protect `trunk`**: require PRs and the `ci (node lts)` and `ci (node latest)` checks.
