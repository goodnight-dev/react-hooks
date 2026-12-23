# Roadmap

The road to 1.0.0, in milestones. Every item below is an issue in the
[`v1` milestone](https://github.com/goodnight-dev/react-hooks/milestone/1),
and the work is tracked in those issues and their pull requests. The
target is **2027 Q2**.

## What 1.0.0 promises

1.0.0 freezes the public API: the hooks and types exported from the
package root and from each `./useX` subpath, with their names,
signatures, return shapes, server values, and documented behavior.
Every 1.x release keeps code written against 1.0.0 compiling and
behaving as documented. A breaking change waits for 2.0.0, and a
deprecation lands in a minor before the removal. A written support
policy names the React, Node, TypeScript, and browser versions that
1.x is tested on, and security fixes land on the latest 1.x minor.

## M0: foundations, done in 0.20.1

23 hooks in three families, each with TSDoc and an example, tests, and
a rationale doc; an ESM-only build with a subpath export per hook,
checked by publint and are-the-types-wrong; releases through
Changesets, published to npm through trusted publishing with
provenance; the API reference on GitHub Pages; and strict lint rules,
enforced on every commit and in CI.

## M1: standards, in patch releases

- a release workflow whose publishing job checks out and installs
  nothing ([#104], first used for 0.24.2);
- this roadmap, and docs that give their reasons in this repository's
  own terms ([#123]);
- the community files ([#124]);
- stricter lint rules: type safety ([#125]), the rules that need no
  API decision ([#162]), and documentation checks ([#128]);
- the remaining rules for the tests, and a type check of every script
  and config file ([#126]);
- dependency versions from the pnpm catalog, lint rules for JSON,
  Markdown, and the package files, and a check for unused code and
  import cycles ([#168]); and
- checks in CI for leaked secrets and commit messages, with mutation
  testing every week ([#127]).

M1 is done when those issues are closed.

## M2: the API review

- the last two hooks before 1.0.0: `useKeyboardShortcut` ([#129]), and
  a hook that delays a pending indicator, then keeps it up for a
  minimum time ([#130]). `useControllableState` and
  `useDebouncedDraft` shipped early, in 0.21.0 and 0.22.0;
- server-render and hydration tests for every hook ([#131]), and the
  test suite run under the React Compiler ([#132]);
- a review of every export, an ADR for the conventions it settles, an
  API report that CI compares, and the review's breaking changes in
  one minor release ([#133]); and
- a type guard from the caller to check what `useLocalStorage` reads,
  a breaking change that ships in the same minor ([#164]).

M2 is done when that minor is on npm.

## M3: ready for 1.0

- the support policy, written down and tested in CI ([#134]);
- test coverage at 100% per file ([#135]);
- a check of the files the package ships ([#136]);
- release candidates published to npm's `next` tag ([#137]); and
- the 1.0.0 docs: the README, ADRs for the founding decisions, and
  upgrade notes from 0.x ([#138]).

M3 is done when every issue in the milestone but the release itself is
closed.

## 1.0.0: release candidate, soak, release

`1.0.0-rc.0` goes to npm's `next` tag, and a production app runs it
for 30 days with no breaking change. A fix ships as the next release
candidate, and a breaking change restarts the 30 days. Then 1.0.0
([#139]).

[#104]: https://github.com/goodnight-dev/react-hooks/issues/104
[#123]: https://github.com/goodnight-dev/react-hooks/issues/123
[#124]: https://github.com/goodnight-dev/react-hooks/issues/124
[#125]: https://github.com/goodnight-dev/react-hooks/issues/125
[#126]: https://github.com/goodnight-dev/react-hooks/issues/126
[#127]: https://github.com/goodnight-dev/react-hooks/issues/127
[#128]: https://github.com/goodnight-dev/react-hooks/issues/128
[#129]: https://github.com/goodnight-dev/react-hooks/issues/129
[#130]: https://github.com/goodnight-dev/react-hooks/issues/130
[#131]: https://github.com/goodnight-dev/react-hooks/issues/131
[#132]: https://github.com/goodnight-dev/react-hooks/issues/132
[#133]: https://github.com/goodnight-dev/react-hooks/issues/133
[#134]: https://github.com/goodnight-dev/react-hooks/issues/134
[#135]: https://github.com/goodnight-dev/react-hooks/issues/135
[#136]: https://github.com/goodnight-dev/react-hooks/issues/136
[#137]: https://github.com/goodnight-dev/react-hooks/issues/137
[#138]: https://github.com/goodnight-dev/react-hooks/issues/138
[#139]: https://github.com/goodnight-dev/react-hooks/issues/139
[#162]: https://github.com/goodnight-dev/react-hooks/issues/162
[#164]: https://github.com/goodnight-dev/react-hooks/issues/164
[#168]: https://github.com/goodnight-dev/react-hooks/issues/168
