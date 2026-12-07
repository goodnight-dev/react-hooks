import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import vitest from '@vitest/eslint-plugin';
import functional from 'eslint-plugin-functional';
import perfectionist from 'eslint-plugin-perfectionist';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/docs/api/**',
      // Local working folders: ESLint reads no ignore file, and `.claude/`
      // holds full copies of the repository in agent worktrees.
      '.claude/',
      '.planning/',
      '**/.tmp/**',
    ],
  },
  {
    // By default ESLint only warns about an `eslint-disable` that suppresses
    // nothing, and says nothing about an inline `/* eslint ... */` comment that
    // sets a rule to the severity and options it already has. Make both
    // errors, so a directive does not outlive the code it was written for.
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },
  eslint.configs.recommended,
  // Keep each disable directive narrow: it names the rules it turns off, a
  // block `eslint-disable` has a matching `eslint-enable`, and none repeats
  // another.
  comments.recommended,
  {
    // Every directive comment also says why, after ` -- `, so a reviewer can
    // judge the exception and a later edit can tell when it no longer applies.
    rules: {
      '@eslint-community/eslint-comments/require-description': 'error',
    },
  },
  {
    files: ['**/*.ts'],
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat.recommended,
    ],
    plugins: { perfectionist, functional },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // `reactHooks.configs.flat.recommended` ships these three as warnings,
      // unlike the rest of its rules. `--max-warnings 0` (package.json,
      // lefthook.yml) fails a lint run on any warning, but only a run that
      // passes the flag: an editor shows a warning as advisory, and
      // `eslint --quiet` skips warning-level rules entirely. As errors, a
      // missing effect dependency (`exhaustive-deps`), a library that defeats
      // memoization (`incompatible-library`), or syntax the React Compiler
      // cannot handle (`unsupported-syntax`) fails every run.
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/unsupported-syntax': 'error',
      // Keep the barrel (`src/index.ts`) and any named exports alphabetised, so
      // a re-export lands in a deterministic place. Both are autofixable
      // (`eslint --fix`).
      'perfectionist/sort-exports': 'error',
      'perfectionist/sort-named-exports': 'error',
      // Every property of an exported `interface`/`type` must be `readonly`
      // (CONTRIBUTING.md §1) — a hook's return value and any props/options
      // object are shapes a consumer reads, never mutates in place. Flags the
      // declaration (not autofixable for `interface` — the plugin only
      // rewrites `type` aliases, whose whole body is one text expression it
      // can pattern-replace; an `interface`'s members are a structural list,
      // so the modifier has to be added by hand). Scoped to `ReadonlyShallow`
      // rather than the plugin's stricter default (recursive `Immutable`,
      // which would also demand e.g. `ReadonlyArray` for any array property)
      // — narrower, and matches what CONTRIBUTING.md asks for today; raising
      // it later is a one-line change.
      'functional/type-declaration-immutability': [
        'error',
        {
          rules: [
            {
              identifiers: '.+',
              immutability: 'ReadonlyShallow',
              comparator: 'AtLeast',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{js,cjs,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.test.ts'],
    extends: [vitest.configs.recommended],
    rules: {
      // Vitest rejects `.only` when it runs in CI, but a `.skip` passes there
      // as quietly as it does locally, and the preset only warns about it.
      // Fail both, so a focused or disabled test cannot merge.
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
      // A test without an assertion passes whatever the code does. Count
      // Vitest's `expectTypeOf` as an assertion alongside `expect` and
      // `assert`.
      'vitest/expect-expect': [
        'error',
        { assertFunctionNames: ['assert', 'expect', 'expectTypeOf'] },
      ],
      // One test function everywhere: `it`, which the suite already uses at
      // the top level and inside `describe`.
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
    },
  },
  {
    // Ban lingering work-in-progress markers everywhere, so a half-wired hook
    // cannot merge — `pnpm check` stays red until each one is resolved.
    rules: {
      'no-warning-comments': [
        'error',
        { terms: ['todo', 'fixme'], location: 'anywhere' },
      ],
    },
  },
  prettier,
);
