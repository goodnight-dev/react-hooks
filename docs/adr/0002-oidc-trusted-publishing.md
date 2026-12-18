# 2. OIDC trusted publishing from a job that installs nothing

- **Status:** Accepted
- **Date:** 2026-07-03
- **Revised:** 2026-12-18 (#104): the publish moved out of the job
  that installs and builds the package, into a job of its own.

## Context

The package publishes to npm from CI, in the `Release` workflow. We
want **npm's OIDC trusted publishing**: no long-lived npm token stored
as a secret, a provenance attestation on every version, and the
approach npm recommends for CI.

Trusted publishing gives the right to publish to a workflow rather
than to a token: any step of a job that holds `id-token: write` can
mint an OIDC token and trade it for a publish token. So what runs in
that job matters. A job that installs the dev dependencies runs their
install scripts, and the build runs their code; one compromised dev
dependency in that job could publish a version of its own. A write
token that a checkout leaves on disk is open to the same code.

Versions come from Changesets (ADR 0001). changesets/action can
publish too, but its `publish` sub-action needs the repository checked
out and `@changesets/cli` installed in the job that publishes: the one
job where installed code must not run.

## Decision

The `Release` workflow (`.github/workflows/release.yml`) runs four
jobs, and only `publish` can publish:

1. **`build`** (`contents: read`) checks out without credentials,
   installs from the lockfile without a dependency cache, and asks
   changesets/action's `select-mode` what the push calls for:
   `version` while changesets wait, `publish` when npm does not have
   `package.json`'s version, `none` otherwise. On a release it builds
   the package, packs the tarball with `pnpm pack`, takes the
   version's section of `CHANGELOG.md` as the release notes, and
   uploads both.
2. **`version`** (`contents: write`, `pull-requests: write`) runs only
   while changesets wait. changesets/action's `version` opens or
   updates the "Version Packages" pull request, committing through the
   GitHub API, so GitHub signs the commit and the checkout keeps no
   token.
3. **`publish`** (`id-token: write` and nothing else) runs only on a
   release. It checks out nothing, installs nothing, and restores no
   cache: it downloads the tarball and runs
   `npm publish <tarball> --provenance --access public --ignore-scripts`
   with the npm bundled with Node 26 (trusted publishing needs npm
   11.5.1 or later). It runs in the `npm` environment, which deploys
   only from `main`, and the package's trusted publisher on npm names
   that environment, so no other job or branch can publish.
4. **`github-release`** (`contents: write`) runs after `publish`. It
   creates the version's tag (`name@version`) and GitHub Release
   through the API, with `gh release create --target <commit>`, so
   nothing pushes with git.

## Alternatives considered

- **One job that installs, builds, and publishes**, this decision's
  first form: changesets/action ran a publish script that packed the
  package, ran `npm publish`, tagged the version with
  `git push --tags`, and made the GitHub Release. One job, but every
  installed dev dependency ran where it could publish, beside a
  persisted write token.
- **changesets/action's `publish` sub-action in a job of its own.** It
  keeps the credential out of the jobs that build, but the publishing
  job still checks out the repository and installs `@changesets/cli`
  and its dependencies to run `changeset publish`.
- **An `NPM_TOKEN` secret.** A long-lived token stored with the
  repository, which npm discourages for CI; a granular token also
  expires, a future breakage. Rejected in favor of storing no secret.

## Consequences

- No npm token is stored anywhere. The job that can publish runs two
  pinned actions (`actions/setup-node` and
  `actions/download-artifact`) and the npm bundled with Node, nothing
  from the lockfile. Installed code still builds the tarball in
  `build`, so a compromised dev dependency could change what ships,
  but it cannot publish, push, or open a pull request, and the
  provenance ties each version to the commit and run that built it.
- The workflow's token opens the "Version Packages" pull request, so
  GitHub holds that pull request's CI run until a maintainer approves
  it. Approving the run and merging the pull request are the two steps
  of every release
  ([`cutting-a-release.md`](../recipes/cutting-a-release.md)).
- Two settings live outside the repository: the `npm` environment on
  GitHub and the trusted publisher on npm. A publish from anywhere
  they do not name fails.
- A failed `publish` or `github-release` re-runs on its own, from the
  tarball and notes that `build` uploaded.
- A brand-new package needs a one-time manual bootstrap publish before
  a trusted publisher can be configured for it (npm requires the
  package to exist first), documented in
  [`cutting-a-release.md`](../recipes/cutting-a-release.md).
