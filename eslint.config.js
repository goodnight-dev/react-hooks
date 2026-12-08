import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import eslint from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import functional from 'eslint-plugin-functional';
import perfectionist from 'eslint-plugin-perfectionist';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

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
  // Sort everything perfectionist can sort, in natural order (`item2` before
  // `item10`): imports and exports, object keys, interface and type members,
  // union members, class members, and each module's top-level declarations by
  // kind. A new line has one place to go, so a diff shows what changed rather
  // than where someone chose to put it. The preset ships every rule as an
  // error, and every one is autofixable (`eslint --fix`).
  perfectionist.configs['recommended-natural'],
  {
    // A number in code gets a name: a `const`, or the key of an object literal
    // (`{ resetAfter: 2_000 }`), so a reader learns what it stands for and a
    // change to it happens in one place. Tests too, where a sample value is
    // named for what it stands for (`DELAY`, not `200`). Only -1, 0 and 1 go
    // unnamed, and `enforceConst` refuses a name declared with `let`, whose
    // value could drift. The typescript-eslint version also understands
    // TypeScript syntax, such as enums and numeric literal types; the core rule
    // it extends stays off, so no number is reported twice.
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-magic-numbers': [
        'error',
        { enforceConst: true, ignore: [-1, 0, 1] },
      ],
      'no-magic-numbers': 'off',
    },
  },
  {
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat.recommended,
    ],
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { functional },
    rules: {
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
              comparator: 'AtLeast',
              identifiers: '.+',
              immutability: 'ReadonlyShallow',
            },
          ],
        },
      ],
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
    },
  },
  {
    extends: [tseslint.configs.disableTypeChecked],
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    extends: [vitest.configs.recommended],
    files: ['**/*.test.ts'],
    rules: {
      // One test function everywhere: `it`, which the suite already uses at
      // the top level and inside `describe`.
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
      // A test without an assertion passes whatever the code does. Count
      // Vitest's `expectTypeOf` as an assertion alongside `expect` and
      // `assert`.
      'vitest/expect-expect': [
        'error',
        { assertFunctionNames: ['assert', 'expect', 'expectTypeOf'] },
      ],
      // Vitest rejects `.only` when it runs in CI, but a `.skip` passes there
      // as quietly as it does locally, and the preset only warns about it.
      // Fail both, so a focused or disabled test cannot merge.
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
    },
  },
  {
    // At most 10 paths through a function: every `if`, loop, `case`, `catch`,
    // ternary, `&&`, `||`, `??`, optional chain and default value adds one
    // (`classic` counts each `case`; `modified` would count a whole `switch`
    // once). Over the cap, split the function, or break the rule at that one
    // function with the reason in the directive. The same holds for every
    // rule: an override covers a line or a function, never a file or the
    // repository, and its reason after ` -- ` says why the rule is wrong there,
    // citing the benchmark when the reason is performance (CONTRIBUTING.md,
    // principle 7).
    rules: {
      complexity: ['error', { max: 10, variant: 'classic' }],
    },
  },
  {
    // Ban lingering work-in-progress markers everywhere, so a half-wired hook
    // cannot merge — `pnpm check` stays red until each one is resolved.
    rules: {
      'no-warning-comments': [
        'error',
        { location: 'anywhere', terms: ['todo', 'fixme'] },
      ],
    },
  },
  prettier,
);
