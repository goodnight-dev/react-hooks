/**
 * Conventional Commits, enforced on the `commit-msg` Git hook (see lefthook.yml).
 *
 * Commit messages are for history hygiene only — they do NOT drive version
 * numbers. Version bumps are declared explicitly with Changesets. See
 * docs/adr/0001-versioning-and-commit-conventions.md.
 */

// commitlint's level for a rule that fails the commit; 1 only warns.
const ERROR = 2;

export default {
  extends: ['@commitlint/config-conventional'],
  // The bots' commits carry no issue reference. Each is matched exactly, so
  // a person's commit cannot pass as one: Dependabot ends every commit with
  // its sign-off, and the release workflow's commit says only
  // `Version Packages`. Merges, reverts, and fixups are exempt by default.
  ignores: [
    (message) =>
      message.includes('\nSigned-off-by: dependabot[bot] <support@github.com>'),
    (message) => message.trim() === 'Version Packages',
  ],
  rules: {
    // Every change has an issue, and every commit ends with a trailer that
    // names it, in lowercase, after a blank line: `refs: #123`.
    // `references-empty` requires a reference to an issue, which it finds
    // anywhere in the message; `trailer-exists` requires it as that trailer.
    'references-empty': [ERROR, 'never'],
    'trailer-exists': [ERROR, 'always', 'refs:'],
  },
};
