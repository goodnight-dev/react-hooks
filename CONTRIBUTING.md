# Contributing

Thanks for your interest in `@goodnight-dev/react-hooks`. This
repository doubles as a showcase of how to build a modern, strict,
well-packaged React hooks library — so _how_ the code is written
matters as much as _what_ it does. These principles are the point of
the project.

## Principles

### 1. SSR-safe and concurrent-safe by default

A hook must behave correctly outside a plain client-only render: under
React's concurrent features, and during server rendering / hydration.

- **Subscribe to external state with `useSyncExternalStore`**, not
  `useEffect` + `useState`. Anything living outside React —
  `matchMedia`, `localStorage`, a WebSocket, `window` dimensions — is
  a store, and `useSyncExternalStore` is the primitive React ships to
  read one without tearing under concurrent rendering.
- **Never guess a server value.** `getServerSnapshot` returns
  `undefined` (or another explicit "unknown yet" sentinel) rather than
  a default that risks a hydration mismatch. Pushing that decision to
  the consumer is correct; picking for them is not.
- **No unguarded browser globals at module or render scope.**
  `window`, `document`, and friends are read inside `subscribe` /
  `getSnapshot` functions, never at module top level, so importing the
  package never throws in a server environment.

### 2. Zero third-party runtime dependencies

A published hook must add **nothing** to a consumer's `node_modules`
except our own code and React itself.

- `react` is a **peer dependency only** — never a runtime
  `dependency`. A hooks library must use exactly the React instance
  the consumer's app is already running.
- No other runtime dependencies. `devDependencies` are unrestricted —
  they never ship to consumers.

### 3. Per-hook academic docs

A hook may carry a sibling Markdown file describing _how else it could
be done_ and _why we chose what we chose_:

```text
src/use-theme.ts
src/use-theme.md   ← sibling note
```

These are reference notes — and seeds for future blog posts — **not**
API docs. API docs are generated from the TSDoc comment on the hook
itself. A good per-hook note covers:

- the chosen implementation and its rationale,
- alternative implementations and why they were rejected,
- SSR / concurrency implications, and
- gotchas worth remembering.

Sibling `.md` files live in `src/` and are **not published to npm** —
only `dist/` ships (see the `files` field in `package.json`). They
exist for the repository and its author.

### 4. Every export tree-shakes

A consumer who imports one hook must bundle only that hook — never its
siblings.

- **One hook per module**, re-exported from the barrel with a static
  `export { useX } from './useX.js'`. The unit a bundler keeps or
  drops is a single hook.
- **A subpath export per hook**
  (`@goodnight-dev/react-hooks/useTheme`), in addition to the barrel
  (`@goodnight-dev/react-hooks`). A consumer who wants a hard
  tree-shaking guarantee — not just trust in their bundler — can
  import the subpath directly and never touch the barrel module at
  all.
- **`"sideEffects": false`**, and no top-level side effects in any
  module.
- **Import siblings by file path, never through the barrel.** If one
  hook ever reuses another internally, write
  `import { useX } from './useX.js'`, not `from './index.js'` —
  routing internal reuse through the barrel couples a module to
  everything the barrel re-exports.

### 5. Rules of Hooks, enforced

`eslint-plugin-react-hooks` (`recommended`) runs as part of
`pnpm lint` and `pnpm check`, so a hook that violates the Rules of
Hooks or has an incomplete dependency array fails CI rather than
shipping a subtle bug. The preset ships `exhaustive-deps` and two
React Compiler rules as warnings; `eslint.config.js` raises them to
errors, and `pnpm lint` and the pre-commit hook fail on any warning
(`--max-warnings 0`). Hooks that return non-primitive values (objects,
arrays, callbacks) should keep the reference stable across renders
where a consumer would reasonably depend on it — memoize with
`useMemo` / `useCallback` rather than returning a new identity on
every render.

### 6. Immutable public shapes

A hook's return value — and any props/options object a future hook
accepts — is a shape the consumer reads, never mutates in place.

- **Every property of an exported `interface` is `readonly`, and so is
  what it holds.** Enforced by `eslint-plugin-functional`'s
  `functional/type-declaration-immutability` rule (`eslint.config.js`)
  at `ReadonlyDeep`: a property missing `readonly` fails `pnpm lint`,
  and so does one that holds a mutable array, set, or object. The rule
  can only flag an interface, not autofix it — its fixer works by
  pattern-replacing a `type` alias's body, which is a single text
  expression; an interface's members are a structural list, so add the
  modifier by hand.
- **Wrap the type in `Readonly<...>` at the point a hook returns or
  accepts it** — e.g.
  `export function useTheme(): Readonly<ThemePreference>`. Once every
  member is already `readonly`, `Readonly<T>` is structurally
  redundant as far as the type checker is concerned — but it documents
  the contract at the function signature itself, visible without
  opening the interface, so the guarantee still reads correctly even
  if a later edit to the interface ever slipped on a member's
  `readonly`. Not lint-enforced: the only mechanical check available
  is a syntactic match against the literal `Readonly<...>` text, which
  produces false positives the moment a hook returns something that
  isn't a named interface (a tuple, a union, an inline object literal)
  — worse coverage than the previous bullet's real, type-checked
  property, for no type-safety gain of its own. Apply it by hand and
  hold it in review instead.
- **Every parameter's type is readonly, so a function cannot change
  what it is given.** Enforced by
  `@typescript-eslint/prefer-readonly-parameter-types`. A parameter
  whose type comes from where the function is passed, as an inline
  event handler's does, is skipped. The DOM's types and React's
  events, elements, and refs have no readonly form, so the config
  allows the ones the hooks use by name.

### 7. A lint rule bends at one site, with a reason

The lint rules hold for tests as they do for source, and every finding
fails `pnpm lint`. Where following a rule would make the code worse,
break it at one site and say why there:

- **A line or a function, never a file or the whole repository.** Put
  `// eslint-disable-next-line <rule> -- <reason>` above the line, or
  wrap one function in `/* eslint-disable <rule> -- <reason> */` and
  `/* eslint-enable <rule> -- <reason> */`. A reason too long for one
  line runs over several lines of a block comment, as in
  `vitest.setup.ts`. ESLint rejects a directive that gives no reason,
  names no rule, or suppresses nothing.
- **The reason says why the rule is wrong at that site.** Performance
  is a reason, and an override made for performance cites the
  benchmark that measured it.
- **A function's cyclomatic complexity stays at 10 or below**
  (`complexity`). Every `if`, loop, `case`, `catch`, ternary, `&&`,
  `||`, `??`, optional chain and default value adds a path through it.
  Over the cap, split the function, or override at that function with
  the reason.
- **Turning a rule off, or narrowing where it applies, for the whole
  repository is a maintainer's decision,** recorded in
  `eslint.config.js` with its reason.

### 8. A type is checked, never asserted

TypeScript checks what a value is only where the code shows it: an
annotation, `satisfies`, or a check it follows, such as a type guard,
`typeof`, `in`, or `instanceof`. A type assertion (`value as T`) tells
it to stop checking, so none is written but `as const`.

- **Enforced by `@typescript-eslint/consistent-type-assertions`** with
  `assertionStyle: 'never'`. An assertion kept at one site
  (principle 7) is also checked by
  `@typescript-eslint/no-unsafe-type-assertion`, which reports one
  that narrows a type or turns `any` into another, so that override
  names both rules.
- **A value from outside the program stays `unknown` until a check
  accepts it,** such as a platform API that TypeScript's DOM library
  lacks, or parsed JSON.
- **A test's fake has the type of what it stands in for,** or, for a
  global stubbed in with `vi.stubGlobal`, a `Pick` of the members the
  code under test uses, so the compiler checks the fake as it checks
  the real one.

### 9. Every export is documented, with an example

The API reference is generated from the doc comments (principle 3),
and editors show the same text on hover, so every export has a doc
comment in TSDoc's form, and an exported function's shows it in use.

- **Enforced by TypeDoc's validation,** every warning an error, in
  `pnpm check` (`docs:check`): an export TypeDoc cannot reach, a
  broken link, or a member without documentation fails it.
- **And by eslint-plugin-jsdoc,** every rule it has for TypeScript: a
  doc comment on every export, TSDoc's tags (`@typeParam`, not
  `@template`) with a hyphen after a parameter's name, and, in the
  shipped modules, an example, each type parameter, each parameter,
  and the return value. Each rule left off says why in
  `eslint.config.js`.
- **A helper exported for the package's own modules is marked
  `@internal`,** which TypeDoc leaves out of the reference, and needs
  no example. A private function takes a `//` comment, since a doc
  comment is for the reference.

## Development

This is a [pnpm](https://pnpm.io) project; Node `>=24` (see `.nvmrc`).

```sh
pnpm install        # install dependencies
pnpm build          # build the package (tsdown)
pnpm test           # run the test suite (vitest)
pnpm test:coverage  # the test suite, held to the coverage thresholds
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint (strictTypeChecked + react-hooks)
pnpm knip           # unused files, exports, and dependencies, and cycles
pnpm format         # prettier --check
pnpm check:exports  # publint --strict + are-the-types-wrong
pnpm docs:check     # TypeDoc's validation, every warning an error
pnpm check          # format, lint, knip, build, typecheck, docs, coverage, exports
```

Run `pnpm check` before opening a pull request.

The test run keeps tests from leaning on each other. Files and tests
run in a random order: the run prints its seed, and
`pnpm test --sequence.seed=<seed>` replays it. Before each test,
mocks, spies, stubbed globals and stubbed environment variables are
put back, and after it, whatever it rendered is unmounted. A test that
writes to the console fails, React's warnings included; a test that
expects output, such as React's report of an error thrown while
rendering, silences it with
`vi.spyOn(console, 'error').mockReturnValue(undefined)`. `pnpm check`
also fails when coverage falls below the thresholds in
`vitest.config.ts`, which are only ever raised.

## Adding a hook

There is no scaffold yet — open an issue, branch, add the files by
hand, then open a PR:

1. **Open an issue, then branch off `main` before you change
   anything** — `git switch -c <type>/<issue>-use-<name>` (e.g.
   `feat/42-use-media-query`). Each commit ends with the issue's
   `refs:` trailer, which commitlint checks (see
   [Referencing an issue](#referencing-an-issue)). `main` is
   protected: a direct push is rejected, and every change lands
   through a pull request (see
   [Branching & pull requests](#branching--pull-requests)). The branch
   is step 1 because nothing else in this checklist catches its
   absence — `pnpm check` passes just as happily on `main` as on a
   branch, so nothing downstream will remind you.
2. Create `src/use-<name>.ts` (kebab-case filename, camelCase export —
   e.g. `use-local-storage.ts` exporting `useLocalStorage`) with a
   thorough TSDoc comment (summary, `@returns`, `@example`),
   implemented per §1 — SSR-safe, no unguarded browser globals.
3. Add `src/use-<name>.test.ts` covering the initial value, updates,
   and cleanup on unmount.
4. Re-export it from `src/index.ts`. This is the step that makes it
   importable from the barrel, and the easiest to skip — `pnpm check`
   still passes without it.
5. Add it to `src/index.test.ts` so a forgotten re-export fails the
   build instead of shipping.
6. Add a subpath export for it in `package.json`'s `exports` map and
   an entry point in `tsdown.config.ts` (§4).
7. Add the hook to this README's API section (hand-maintained, so a
   new export is invisible to consumers until you do).
8. If the implementation has interesting alternatives, add
   `src/use-<name>.md` (§3).
9. Run `pnpm check`, then add a changeset: `pnpm changeset`.
10. Push the branch and open a PR against `main` (see
    [Branching & pull requests](#branching--pull-requests)).

For the full walkthrough, see the [recipes](docs/recipes/):

- [Adding a hook](docs/recipes/adding-a-hook.md)
- [Cutting a release](docs/recipes/cutting-a-release.md)

## Branching & pull requests

Every change lands on `main` through a pull request. There is no
direct push to `main` outside of the one-time repo bootstrap.

### Branching

Every change starts from an issue: open one first, then branch off
`main`, named for it:

```text
<type>/<issue-number>-<short-slug>
```

`<type>` matches the Conventional Commits type of the change (`feat`,
`fix`, `chore`, `docs`, `refactor`, …). One unit of work per branch,
one branch per PR — keep it small enough to review in a sitting.

Examples: `feat/109-use-removal-focus`,
`fix/148-local-storage-key-default`, `chore/154-import-order`.

### Referencing an issue

Both the commits and the pull request point to the issue:

- Every commit on the branch ends with a `refs: #<number>` trailer, in
  lowercase, after a blank line, so the connection is traceable from
  `git log` alone, independent of GitHub. commitlint fails a commit
  without it (see [Commit conventions](#commit-conventions)).
- The **PR body** — not the commit body — includes `Closes #<number>`
  (or `Fixes #<number>` for a bug fix), so GitHub closes the issue
  automatically on merge.

Keeping the closing keyword out of commit trailers is deliberate: a
commit that merely references an issue shouldn't auto-close it before
the rest of the PR has landed. The PR body is the one place that
actually triggers closure, and it only fires once, on merge to `main`.

### Pull requests

1. Push the branch and open a PR against `main`. Fill in the PR
   template honestly — every checkbox is something CI or a reviewer
   would otherwise have to catch by hand.
2. `pnpm check` must pass locally before you open the PR; CI re-runs
   it across the full Node matrix, and its `workflows` job checks the
   workflow files (see [`ci.yml`](.github/workflows/ci.yml) and
   [GitHub Actions workflows](#github-actions-workflows)).
3. **Merge with a merge commit** once CI is green and the PR is
   approved — the only method this repository allows. Every commit on
   the branch lands on `main` as it is, so make each one clean and
   self-contained before the merge; `git log --first-parent main`
   still lists one merge per pull request.

`main` is protected by a repository ruleset, enforced technically
rather than by convention: changes arrive through pull requests merged
with a merge commit, every commit is signed (GitHub shows it as
**Verified**; see
[Signing commits](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits)),
every CI check passes on a branch that is up to date with `main`, and
every review thread is resolved. The ruleset has no bypass. It
requires each CI check by name, so a change to CI's Node matrix
changes the ruleset too, in a set order: see
[Changing the Node version matrix](docs/recipes/changing-the-node-version-matrix.md).

## GitHub Actions workflows

The CI workflow's `workflows` job checks the workflow files and
Dependabot's config on every pull request and every push to `main`:
[actionlint](https://github.com/rhysd/actionlint) checks their syntax,
expressions, and the scripts in `run` steps, and
[zizmor](https://docs.zizmor.sh) audits them for security problems at
its strictest persona, `auditor`, with the settings in
`.github/zizmor.yml`.

Every workflow here follows these rules, and zizmor enforces most of
them:

- It starts from `permissions: {}`, and each job asks for only what it
  needs, with a comment saying why.
- Every action is pinned to a full commit SHA, with its exact version
  in a comment (`# v7.0.1`), which Dependabot keeps in step with the
  SHA. A container image is pinned by digest.
- `actions/checkout` sets `persist-credentials: false`. Nothing pushes
  with git: commits, tags, and releases go through the GitHub API.
- The workflow and every job have a `name`; a job's name is its
  check's name. Every job sets `timeout-minutes` to a few times its
  usual run.
- It sets `concurrency`. A newer push to a pull request cancels the
  older run; a run on `main`, a release, or a deploy is never
  cancelled midway.
- Text from outside the repository (titles, bodies, branch names)
  reaches a script through `env:`, never through `${{ }}` inside
  `run:`.
- Nothing is installed outside a lockfile. A release restores no
  dependency cache, so a cache another run wrote cannot change what
  ships.
- A workflow whose jobs are required checks has no `paths` filter: a
  workflow that never runs never reports, and the merge blocks.

A zizmor finding that is wrong for its line is ignored on that line,
with the reason in the same comment
(`# zizmor: ignore[artipacked] <reason>`), never in `zizmor.yml`,
which would hide the reason from the line.

Both tools run in CI only. To run them by hand from the repository
root, zizmor through [uv](https://docs.astral.sh/uv/) and actionlint
through Docker:

```sh
GH_TOKEN="$(gh auth token)" uvx zizmor@1.33.1 --persona auditor --strict-collection .
docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667 -color
```

Without a token, zizmor skips its online audits without a word. These
are the versions CI runs: the actionlint image pinned in `ci.yml`, and
the zizmor release that the pinned `zizmor-action` installs.

## Commit conventions

Commit messages follow
[Conventional Commits](https://www.conventionalcommits.org/) and are
**enforced** by `commitlint` on the `commit-msg` git hook. The hooks
are wired up with [lefthook](https://lefthook.dev) and installed
automatically by the `prepare` script when you run `pnpm install`.

Format:

```text
<type>(<optional scope>): <description>
```

- **type** — `feat`, `fix`, `docs`, `refactor`, `perf`, `test`,
  `build`, `ci`, `chore`, `revert`, …
- **scope** (optional, encouraged) — the affected hook or area:
  `use-theme`, `repo`, `ci`, `deps`.

```text
feat(use-theme): add useTheme
fix(use-theme): clean up the change listener on unmount
docs(use-theme): expand use-theme.md notes
chore(repo): bump dev dependencies
```

Every commit ends with its issue's trailer, as the message's last
paragraph:

```text
feat(use-theme): add useTheme

refs: #42
```

The trailer counts only in lowercase and only in the last paragraph,
where `git interpret-trailers` finds trailers: `Refs:`, or an issue
number elsewhere in the message, does not. Merges, reverts, fixups,
and the bots' commits (Dependabot's, and the release workflow's
`Version Packages`) are exempt.

> **Conventional commits here are for history hygiene only — they do
> _not_ drive version numbers.** Version bumps are declared explicitly
> with Changesets (see below). Rationale:
> [docs/adr/0001-versioning-and-commit-conventions.md](docs/adr/0001-versioning-and-commit-conventions.md).

The `pre-commit` hook also runs ESLint (`--fix`) and then Prettier on
the staged files, and the `pre-push` hook runs `pnpm check`, which
catches what a staged-files lint cannot, such as a type error in a
file the commit did not touch.

## Versioning & releases

[Changesets](https://github.com/changesets/changesets) is the **single
source of truth** for version bumps.

Workflow:

1. Make your change and commit it with a conventional-commit message.
2. Run `pnpm changeset`, pick the bump level (patch / minor / major),
   and write a short summary. This writes a markdown file under
   `.changeset/`.
3. Commit that changeset alongside your change.

At release time, the `Release` workflow runs `pnpm version-packages`
(`changeset version`), which consumes the accumulated changesets: it
bumps the package version and regenerates `CHANGELOG.md` in a "Version
Packages" pull request. Merging that pull request publishes the
package over OIDC, from a job that checks out and installs nothing —
see
[docs/adr/0002-oidc-trusted-publishing.md](docs/adr/0002-oidc-trusted-publishing.md)
for why, and [Cutting a release](docs/recipes/cutting-a-release.md)
for the steps.
