# Recipe: cutting a release

Releases are automated with
[Changesets](https://github.com/changesets/changesets) and published
to npm through **trusted publishing (OIDC)**, with provenance and no
stored token, from a job that checks out and installs nothing. See
[ADR 0001](../adr/0001-versioning-and-commit-conventions.md) for the
versioning and [ADR 0002](../adr/0002-oidc-trusted-publishing.md) for
the publishing.

## The normal flow

1. **Every PR that changes the published package includes a
   changeset.** Run `pnpm changeset`, pick the bump level (`patch` /
   `minor` / `major`), and write a one-line summary. Commit the
   generated `.changeset/*.md` file alongside your change.

2. **Merge your PR(s) to `main`.** The `Release` workflow's `build`
   job sees the pending changeset(s), and its `version` job opens (or
   updates) a **"Version Packages" PR** that bumps the version and
   regenerates `CHANGELOG.md`.

3. **Approve the Version Packages PR's CI run.** The workflow's token
   opened the PR, so GitHub holds its CI run: the run shows "Action
   required" and waits for a maintainer's approval on the PR. Approve
   it there; the run starts again as its second attempt. The ruleset
   requires these checks, so the PR cannot merge until they pass.

4. **Review and merge the "Version Packages" PR.** On merge, `build`
   finds a version npm does not have yet. It builds and packs the
   tarball and takes the version's section of `CHANGELOG.md` as the
   release notes. `publish` sends the tarball to npm over OIDC, with
   provenance, and `github-release` then creates the version's tag
   (`name@version`) and a GitHub Release with those notes.

In the normal flow you never run `npm publish` by hand.

## When a release job fails

`publish` and `github-release` work from the tarball and notes that
`build` uploaded, which the run keeps as long as the repository keeps
artifacts (90 days). Open the failed run and choose **Re-run failed
jobs**:

- **`publish` failed:** npm does not have the version. Fix the cause
  (most often the `npm` environment or the trusted publisher, below)
  and re-run the failed jobs; `github-release` follows. Once the
  artifacts have expired, re-run all jobs instead: `build` finds the
  version still missing from npm and packs it again.
- **`github-release` failed:** the version is already on npm. Re-run
  the failed jobs; `publish` does not run again.

## One-time setup

### a. Let the workflow open the Version PR

The `Release` workflow opens the "Version Packages" PR with the
workflow token, which GitHub blocks by default. Enable it **once**
(both levels, org first):

- **Org:**
  `https://github.com/organizations/goodnight-dev/settings/actions` →
  _Workflow permissions_ → check **"Allow GitHub Actions to create and
  approve pull requests."**
- **Repo:** _Settings → Actions → General_ → the same checkbox — or
  `gh api --method PUT repos/goodnight-dev/react-hooks/actions/permissions/workflow -F can_approve_pull_request_reviews=true -f default_workflow_permissions=read`.

### b. Bootstrap the package onto npm

A package can't be "trusted" before it exists, so the **first**
publish is a one-time manual bootstrap:

```sh
npm login
pnpm publish --access public
```

- This bootstrap has **no provenance** — provenance is generated only
  by the CI release workflow (`npm publish --provenance` over OIDC).
  That's expected; the bootstrap version just exists to create the
  package. (Do **not** put `provenance: true` in `publishConfig`, or
  local publishes fail with "provider: null".)

### c. Create the `npm` environment

The `publish` job runs in a GitHub environment named `npm`. Only
`main` can deploy to it, and the rule holds for administrators too.
Create it before the workflow first runs `publish`: a workflow that
names a missing environment creates it with no protection rules. In
_Settings → Environments_, add `npm`, set its deployment branches and
tags to **Selected branches and tags** with one branch rule for
`main`, and clear **Allow administrators to bypass configured
protection rules**, which is on by default. Leave reviewers and wait
timers off; approving the Version Packages PR's CI run and merging the
PR are the release's gates. Or with `gh`:

```sh
gh api --method PUT repos/goodnight-dev/react-hooks/environments/npm \
  -F can_admins_bypass=false \
  -F 'deployment_branch_policy[protected_branches]=false' \
  -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api --method POST \
  repos/goodnight-dev/react-hooks/environments/npm/deployment-branch-policies \
  -f name=main -f type=branch
```

### d. Configure the trusted publisher

On npmjs.com, open the package → **Settings → Trusted Publisher** and
add:

- Provider: **GitHub Actions**
- Repository: `goodnight-dev/react-hooks`
- Workflow: `release.yml`
- Environment: `npm`

Or with npm 11.15.0 or later:

```sh
npm trust github @goodnight-dev/react-hooks --repo goodnight-dev/react-hooks \
  --file release.yml --env npm --allow-publish
```

npm keeps one trusted publisher per package and refuses a second. To
change it, `npm trust list @goodnight-dev/react-hooks` shows its id,
and `npm trust revoke @goodnight-dev/react-hooks --id=<id>` removes it
before you add the new one.

From then on, the `Release` workflow publishes over OIDC, and only its
`publish` job on `main` can.

## Notes

- Want to see what a release _would_ include without cutting it? Run
  `pnpm changeset status`.
- The `npm` environment lists every publish as a deployment, with the
  run that made it.
