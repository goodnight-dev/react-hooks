import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import eslint from '@eslint/js';
import json from '@eslint/json';
import markdown from '@eslint/markdown';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import functional from 'eslint-plugin-functional';
import jsdoc from 'eslint-plugin-jsdoc';
import packageJson from 'eslint-plugin-package-json';
import perfectionist from 'eslint-plugin-perfectionist';
import { configs as pnpm } from 'eslint-plugin-pnpm';
import reactHooks from 'eslint-plugin-react-hooks';
import regexp from 'eslint-plugin-regexp';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// The JavaScript and TypeScript files. ESLint applies a block without `files`
// to every file it lints, so each block of rules written for code names these
// files, which keeps the rules off files in other languages, such as JSON and
// Markdown.
const CODE_FILES = ['**/*.{cjs,js,mjs,ts}'];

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
  {
    extends: [eslint.configs.recommended],
    files: CODE_FILES,
  },
  // Keep each disable directive narrow: it names the rules it turns off, a
  // block `eslint-disable` has a matching `eslint-enable`, and none repeats
  // another.
  {
    extends: [comments.recommended],
    files: CODE_FILES,
  },
  {
    // Every directive comment also says why, after ` -- `, so a reviewer can
    // judge the exception and a later edit can tell when it no longer applies.
    files: CODE_FILES,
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
  {
    extends: [perfectionist.configs['recommended-natural']],
    files: CODE_FILES,
  },
  {
    // One order for imports, in groups with a blank line between them: side
    // effects, kept in the order written, which is the order they run in;
    // packages, Node's built-ins among them; internal paths (`@/`, `#`);
    // parents; siblings and the index. Types are imported in a statement of
    // their own, right before the values from the same module, so a module's
    // imports read together and show which of them are only types. The preset
    // would put types in groups of their own, away from those values, and
    // parents in one group with siblings. ESLint fixes the order, but a
    // `type` inside mixed braces is split by hand.
    files: CODE_FILES,
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          message:
            'Import types in a statement of their own: import type { ... }.',
          selector:
            'ImportDeclaration[importKind!="type"] > ImportSpecifier[importKind="type"]',
        },
      ],
      'perfectionist/sort-imports': [
        'error',
        {
          fallbackSort: { type: 'type-import-first' },
          groups: [
            ['side-effect', 'side-effect-style'],
            ['builtin', 'external'],
            'internal',
            'parent',
            ['sibling', 'index'],
            'ts-equals-import',
            'unknown',
          ],
          order: 'asc',
          type: 'natural',
        },
      ],
    },
  },
  // Every eslint-plugin-regexp rule, so one that is new in an upgrade is on
  // from the start: patterns that cannot match what they appear to (an empty
  // alternative, a backreference that is always empty), that can backtrack
  // catastrophically or take quadratic time on a crafted input, or that carry
  // a needless flag, quantifier or escape, and one way to write each thing
  // (named groups, escapes and property names in one form each, sorted
  // alternatives and character classes, a lookaround in place of a group that
  // a replacement only puts back). The preset replaces three core rules
  // (`no-invalid-regexp`, `no-useless-backreference`,
  // `no-empty-character-class`) with its own, stricter versions. The two
  // blocks after it raise its warnings and record each departure, with its
  // reason.
  {
    extends: [regexp.configs.all],
    files: CODE_FILES,
  },
  {
    // The regexp preset ships these six as warnings. As errors, they fail
    // every lint run, not only the ones that pass `--max-warnings 0`.
    files: CODE_FILES,
    rules: {
      'regexp/confusing-quantifier': 'error',
      'regexp/no-empty-alternative': 'error',
      'regexp/no-lazy-ends': 'error',
      'regexp/no-potentially-useless-backreference': 'error',
      'regexp/no-useless-flag': 'error',
      'regexp/optimal-lookaround-quantifier': 'error',
    },
  },
  {
    files: CODE_FILES,
    rules: {
      // unicorn/prefer-unicode-code-point-escapes writes a character as
      // `\u{A9}`, in strings and regular expressions alike, where this rule's
      // default wants `\xA9`, so no escape of a character below U+0100 could
      // pass both. With `never` the two agree, and this rule still checks a
      // pattern given to `RegExp` as a string, which unicorn reads as text.
      'regexp/hexadecimal-escape': ['error', 'never'],
      // Escapes take uppercase digits (`\u{A9}`), as unicorn/escape-case
      // writes them; this rule's default of lowercase contradicts it. As
      // above, this rule also checks a pattern given to `RegExp` as a string.
      // Letters under the `i` flag stay lowercase, and control escapes
      // uppercase (`\cJ`), as by default.
      'regexp/letter-case': [
        'error',
        { hexadecimalEscape: 'uppercase', unicodeEscape: 'uppercase' },
      ],
      // Core `require-unicode-regexp`, below, asks for the `v` flag wherever
      // these two ask for a flag, so each would report the same expression
      // again.
      'regexp/require-unicode-regexp': 'off',
      'regexp/require-unicode-sets-regexp': 'off',
    },
  },
  // Every eslint-plugin-unicorn rule, so one that is new in an upgrade is on
  // from the start: modern, readable JavaScript (`globalThis`, `.at()`, guard
  // clauses, `Set#has`, numeric separators, names without abbreviations,
  // booleans named as questions) and code that is likely a mistake. The two
  // blocks after it record each departure, with its reason.
  {
    extends: [unicorn.configs.all],
    files: CODE_FILES,
  },
  {
    files: CODE_FILES,
    rules: {
      // A comment writes a tool, format, or acronym the way it is spelled
      // (`GitHub`, `JSON`, `URL`), as the rule's strict default asks, except
      // `git`, which in these comments means the command. A name meant as code
      // goes in backticks, which the rule leaves alone.
      'unicorn/comment-content': [
        'error',
        { replacements: { [String.raw`\bgit\b`]: false } },
      ],
      // Whether an arrow function's body spans lines is Prettier's choice, so a
      // longer name or another print width would change what this rule wants.
      'unicorn/consistent-arrow-return-style': 'off',
      // A hook names its useSyncExternalStore callbacks `getSnapshot` and
      // `getServerSnapshot`, as React's documentation and ADR 0003 do,
      // whatever they return.
      'unicorn/consistent-boolean-name': [
        'error',
        { ignore: ['^get(?:Server)?Snapshot$'] },
      ],
      // perfectionist's `sort-classes` already orders class members, by more
      // groups than this rule and alphabetically within each, and fixes the
      // order itself. The two disagree (private fields before public ones or
      // after, static methods before the constructor or after), so no class
      // with both kinds could pass both; the stricter one stays.
      'unicorn/consistent-class-member-order': 'off',
      // It holds every identifier to one pattern, and checks nothing without
      // one. Names here follow rules for their kind instead
      // (`consistent-boolean-name`, `name-replacements`).
      'unicorn/id-match': 'off',
      // The options the core rule would take, on the version the preset uses
      // in its place. The core rule stays off, so the two never report the
      // same line.
      'unicorn/logical-assignment-operators': [
        'error',
        'always',
        { enforceForIfStatements: true },
      ],
      // `ref` and `props` are React's words (`useRef`, `RefObject`, the `ref`
      // prop, Testing Library's `initialProps`), so they are not expanded to
      // `reference` and `properties`. Every other abbreviation is.
      'unicorn/name-replacements': [
        'error',
        { replacements: { props: false, ref: false } },
      ],
      // TSDoc and TypeDoc write a doc comment with a ` * ` before each line,
      // as every doc comment here is written. This rule would strip them all.
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // `newValue` is the DOM's own name (`StorageEvent`), and one such as
      // `newOuter` reads plainly beside the `outer` it replaces.
      'unicorn/no-keyword-prefix': 'off',
      // Comments are wrapped by hand, since Prettier leaves them as they are.
      'unicorn/no-manually-wrapped-comments': 'off',
      // React and the DOM use `null` for "nothing": a component that renders
      // nothing, `createElement`'s empty props, a callback ref's detached
      // element, `IntersectionObserver`'s `root`, `Storage#getItem`'s missing
      // key. So does this package's API: `useInterval` and `useTimeout` pause
      // on a `null` delay.
      'unicorn/no-null': 'off',
      // It wants a variable in the middle of code that is plain without one,
      // such as `new Date().getFullYear()`.
      'unicorn/no-unreadable-new-expression': 'off',
      // Group the digits of a decimal number with four or more in threes
      // (`1_000`), and hexadecimal digits in fours, so a code point reads as
      // its `U+` form does (`0xd800`, U+D800), not split in pairs (`0xd8_00`).
      'unicorn/numeric-separators-style': [
        'error',
        {
          hexadecimal: { groupLength: 4 },
          number: { groupLength: 3, minimumDigits: 4 },
        },
      ],
      // Seven rules for APIs the hooks cannot use yet. `lib` stops at ES2023,
      // so six of them are not typed. `@types/node` does type the seventh,
      // `Symbol.dispose`, but the hooks run in browsers, and Safari has it only
      // from 27.3. Turn each on when `lib` and the browsers reach it.
      'unicorn/prefer-dispose': 'off',
      'unicorn/prefer-error-is-error': 'off',
      'unicorn/prefer-iterator-concat': 'off',
      'unicorn/prefer-regexp-escape': 'off',
      'unicorn/prefer-temporal': 'off',
      'unicorn/prefer-uint8array-base64': 'off',
      'unicorn/prefer-uint8array-hex': 'off',
      // A doc comment with one line of text stays on one line, as TSDoc writes
      // it (`/** Options for useCopyToClipboard. */`).
      'unicorn/single-line-block-comment-style': ['error', 'single-line'],
      // At most 3 paths through a `try` block, counted as `complexity` counts
      // them below, so what it expects to throw stays clear. The default of 1
      // reports even `getItem(key) ?? null`.
      'unicorn/try-complexity': ['error', { max: 3 }],
    },
  },
  {
    // The package's entry point re-exports every hook, on purpose. A barrel
    // anywhere else would hide where an import comes from (CONTRIBUTING.md,
    // principle 4), so the rule stays on for every other file.
    files: ['src/index.ts'],
    rules: { 'unicorn/no-barrel-files': 'off' },
  },
  {
    // A number in code gets a name: a `const`, or the key of an object literal
    // (`{ resetAfter: 2_000 }`), so a reader learns what it stands for and a
    // change to it happens in one place. Tests too, where a sample value is
    // named for what it stands for (`DELAY`, not `200`). Only -1, 0 and 1 go
    // unnamed, and `enforceConst` refuses a name declared with `let`, whose
    // value could drift. The typescript-eslint version also understands
    // TypeScript syntax, such as enums and numeric literal types; the core rule
    // it extends stays off, so no number is reported twice.
    files: CODE_FILES,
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
    // At most three parameters: a function that needs more takes an options
    // object, which counts as one, so no call depends on the order of a fourth
    // argument. typescript-eslint's version does not count a `this: void`
    // parameter, which TypeScript erases; the core rule stays off, so no
    // function is reported twice.
    files: CODE_FILES,
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/max-params': ['error', { max: 3 }],
      'max-params': 'off',
    },
  },
  {
    // Stricter core rules, for all code. Most catch code that reads one way
    // and runs another: `==`, implicit coercion, a reassigned parameter, a
    // value returned from a Promise executor or a constructor, `parseInt`
    // without a radix, a regular expression without the `v` flag, an array
    // callback that returns nothing, a `for...in` that reaches inherited keys,
    // a setter without a getter. Some keep out what has no place here: `eval`,
    // `alert`, a `javascript:` URL, labels, a `new` made only for its side
    // effects, a second class in a file, a second import from one module. The
    // rest keep one way to write a thing: shorthand, template literals, `**`,
    // `Object.hasOwn`, arrow callbacks, `x += y`, the value before the literal
    // in a comparison. This block comes after unicorn's preset, which turns
    // `no-nested-ternary` off in favor of its own version, which
    // eslint-config-prettier then turns off; the core rule stays on.
    // typescript-eslint extends four of them for TypeScript files, below.
    files: CODE_FILES,
    rules: {
      'accessor-pairs': 'error',
      'array-callback-return': 'error',
      'consistent-return': 'error',
      'default-case-last': 'error',
      'default-param-last': 'error',
      eqeqeq: ['error', 'always'],
      'grouped-accessor-pairs': ['error', 'getBeforeSet'],
      'guard-for-in': 'error',
      'max-classes-per-file': ['error', 1],
      'no-alert': 'error',
      // Awaits in a loop run one at a time, which is usually an accident.
      // Where one at a time is the point (ordered steps, a rate limit), the
      // loop goes through one small, named helper whose body carries the
      // single reasoned override, so each call site says that order matters.
      'no-await-in-loop': 'error',
      'no-caller': 'error',
      // The console is for a deliberate message, made with an override and
      // its reason at the call, never for leftover debugging.
      'no-console': 'error',
      'no-constructor-return': 'error',
      // A module's re-exports count too. A type-only import stays apart from
      // the value import, as `consistent-type-imports` writes it.
      'no-duplicate-imports': [
        'error',
        { allowSeparateTypeImports: true, includeExports: true },
      ],
      'no-else-return': ['error', { allowElseIf: false }],
      'no-eval': 'error',
      'no-extend-native': 'error',
      'no-extra-bind': 'error',
      'no-implicit-coercion': 'error',
      'no-iterator': 'error',
      'no-labels': 'error',
      'no-lone-blocks': 'error',
      'no-lonely-if': 'error',
      'no-loop-func': 'error',
      'no-multi-assign': 'error',
      'no-multi-str': 'error',
      'no-nested-ternary': 'error',
      'no-new': 'error',
      'no-new-wrappers': 'error',
      'no-object-constructor': 'error',
      'no-octal-escape': 'error',
      'no-param-reassign': ['error', { props: true }],
      'no-promise-executor-return': 'error',
      'no-proto': 'error',
      'no-return-assign': ['error', 'always'],
      'no-script-url': 'error',
      'no-self-compare': 'error',
      'no-sequences': 'error',
      // A name does not repeat one declared anywhere in an enclosing scope,
      // even further down, as typescript-eslint's version holds TypeScript to
      // below.
      'no-shadow': ['error', { hoist: 'all' }],
      'no-template-curly-in-string': 'error',
      'no-undef-init': 'error',
      'no-unmodified-loop-condition': 'error',
      'no-unneeded-ternary': ['error', { defaultAssignment: false }],
      'no-unreachable-loop': 'error',
      'no-useless-call': 'error',
      'no-useless-computed-key': 'error',
      'no-useless-concat': 'error',
      'no-useless-rename': 'error',
      'no-useless-return': 'error',
      'object-shorthand': 'error',
      'operator-assignment': 'error',
      'prefer-arrow-callback': 'error',
      'prefer-exponentiation-operator': 'error',
      'prefer-numeric-literals': 'error',
      'prefer-object-has-own': 'error',
      'prefer-object-spread': 'error',
      'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
      'prefer-template': 'error',
      radix: 'error',
      // The `v` flag rather than `u`: the same Unicode mode, with set
      // operations in a character class, and a stricter syntax inside one,
      // where `(`, `-` and `|` are escaped to stand for themselves.
      'require-unicode-regexp': ['error', { requireFlag: 'v' }],
      'symbol-description': 'error',
      'unicode-bom': 'error',
      yoda: 'error',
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
      // (CONTRIBUTING.md, principle 6) — a hook's return value and any
      // props/options object are shapes a consumer reads, never mutates in
      // place. Flags the declaration (not autofixable for `interface` — the
      // plugin only rewrites `type` aliases, whose whole body is one text
      // expression it can pattern-replace; an `interface`'s members are a
      // structural list, so the modifier has to be added by hand). At
      // `ReadonlyDeep`, what a property holds is readonly too, all the way
      // down: an array is a `readonly` array and a set a `ReadonlySet`. The
      // plugin's default, `Immutable`, would also hold methods to it, which
      // even TypeScript's `ReadonlySet` meets only inside `Readonly<…>`.
      'functional/type-declaration-immutability': [
        'error',
        {
          rules: [
            {
              comparator: 'AtLeast',
              identifiers: '.+',
              immutability: 'ReadonlyDeep',
            },
          ],
        },
      ],
      // The React Compiler's rules beyond `recommended` are on too, each
      // below. Left off: `hooks`, which repeats `rules-of-hooks`; `fbt`, for a
      // library the hooks do not use; and `invariant`, `syntax`, and the rule
      // for features the compiler has yet to support, which report where it
      // gives up on a function. They wait until it gives up on none: today it
      // cannot compile `useThrottledCallback`, whose timer calls `openWindow`
      // from inside it.
      //
      // A component is rendered as an element, never called as a function.
      'react-hooks/capitalized-calls': 'error',
      // `reactHooks.configs.flat.recommended` ships this rule,
      // `incompatible-library`, and `unsupported-syntax` as warnings, unlike
      // the rest of its rules. `--max-warnings 0` (package.json,
      // lefthook.yml) fails a lint run on any warning, but only a run that
      // passes the flag: an editor shows a warning as advisory, and
      // `eslint --quiet` skips warning-level rules entirely. As errors, a
      // missing effect dependency, a library that defeats memoization, or
      // syntax the React Compiler cannot handle fails every run. An effect
      // that runs after every render says so with `undefined` for its
      // dependencies, since a missing array reads the same as a forgotten one.
      'react-hooks/exhaustive-deps': [
        'error',
        { requireExplicitEffectDeps: true },
      ],
      // The compiler's own check that an effect lists what it reads, and
      // nothing more.
      'react-hooks/exhaustive-effect-dependencies': 'error',
      'react-hooks/incompatible-library': 'error',
      // `useMemo` and `useCallback` list what they read, and nothing more.
      'react-hooks/memo-dependencies': 'error',
      // An effect's dependencies are memoized, so it does not run after every
      // render by accident.
      'react-hooks/memoized-effect-dependencies': 'error',
      // A value derived from state is computed during render, not set from an
      // effect, which would cost a second render.
      'react-hooks/no-deriving-state-in-effects': 'error',
      // An `eslint-disable` of `exhaustive-deps` or `rules-of-hooks` makes the
      // compiler skip the function, so none is allowed.
      'react-hooks/rule-suppression': 'error',
      'react-hooks/unsupported-syntax': 'error',
      // A `useMemo` returns a value, and the value is used.
      'react-hooks/void-use-memo': 'error',
    },
  },
  {
    // Type-aware rules beyond the two presets above. A condition takes a
    // boolean, not a string, number or object read as truthy, and a boolean is
    // never compared with `true` or `false`, not even one that may be
    // `undefined` (`?? false` says what is meant). A `switch` over a union
    // names every member, with no `default` to hide a new one, and a `switch`
    // over anything else has a `default`. An exported function declares its
    // types, with no exception for a higher-order function, a typed function
    // expression, or an arrow that returns `as const`; a function that returns
    // a promise is `async`; and type-only imports and exports say so. An
    // unused argument or caught error is reported unless its name starts with
    // `_`, and a `_` name that is used is reported too. `as const` on a
    // literal that is already constant is reported. Only an `Error` is thrown
    // (a caught value may be rethrown as it came), a thenable left unhandled
    // is a floating promise like any other, `??` replaces `||` in conditions
    // too, and a class method that never uses `this` is written as a
    // function. typescript-eslint's versions of four core rules replace them
    // here, since they understand TypeScript: a `void` function's bare
    // `return`, optional parameters, names that exist only as types.
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/class-methods-use-this': 'error',
      '@typescript-eslint/consistent-return': 'error',
      // No type assertion but `as const` (CONTRIBUTING.md, principle 8): a
      // type comes from an annotation, `satisfies`, or a check TypeScript
      // follows, such as a type guard, `in`, or `instanceof`.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/default-param-last': 'error',
      '@typescript-eslint/explicit-module-boundary-types': [
        'error',
        {
          allowDirectConstAssertionInArrowFunctions: false,
          allowHigherOrderFunctions: false,
          allowTypedFunctionExpressions: false,
        },
      ],
      '@typescript-eslint/method-signature-style': 'error',
      // Names are camelCase, and types PascalCase. A module-level `const` may
      // also be PascalCase, or UPPER_CASE, the shape of a named number
      // (`no-magic-numbers`). A function, or a variable or parameter that
      // holds one, may be PascalCase, as a component is. An object's keys and
      // a type's properties may also be UPPER_CASE or snake_case, for data
      // formats, and a key that needs quotes may take any form. A parameter
      // may start with `_`, the mark of one left unused on purpose. Of two
      // equally specific selectors the first applies, so the ones for
      // functions come first.
      '@typescript-eslint/naming-convention': [
        'error',
        { format: ['camelCase', 'PascalCase'], selector: 'function' },
        {
          format: ['camelCase', 'PascalCase'],
          selector: ['parameter', 'variable'],
          types: ['function'],
        },
        {
          format: ['camelCase', 'PascalCase', 'UPPER_CASE', 'snake_case'],
          selector: 'objectLiteralProperty',
          types: ['function'],
        },
        {
          format: ['camelCase', 'PascalCase', 'UPPER_CASE', 'snake_case'],
          selector: 'objectLiteralMethod',
        },
        { format: ['camelCase'], selector: 'default' },
        { format: ['PascalCase'], selector: 'typeLike' },
        {
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
          modifiers: ['const', 'global'],
          selector: 'variable',
        },
        {
          format: ['camelCase'],
          leadingUnderscore: 'allow',
          selector: 'parameter',
        },
        { format: ['camelCase', 'PascalCase'], selector: 'import' },
        {
          format: ['camelCase', 'UPPER_CASE', 'snake_case'],
          selector: [
            'objectLiteralMethod',
            'objectLiteralProperty',
            'typeProperty',
          ],
        },
        {
          // An empty list skips the format check, for names that need quotes.
          format: [],
          modifiers: ['requiresQuotes'],
          selector: [
            'objectLiteralMethod',
            'objectLiteralProperty',
            'typeProperty',
          ],
        },
      ],
      // A value turned into a string shows what it holds, never
      // `[object Object]`, and an `unknown` one is held to that too: a caught
      // error can be any value, not only an `Error`.
      '@typescript-eslint/no-base-to-string': ['error', { checkUnknown: true }],
      // `void` does not count as handling a promise: one is awaited, returned,
      // or caught, so a rejection cannot pass unseen. A call whose promise is
      // safe to leave goes in `allowForKnownSafeCalls`, with its reason.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { checkThenables: true, ignoreVoid: false },
      ],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-loop-func': 'error',
      // A name does not repeat one declared anywhere in an enclosing scope,
      // even further down (`hoist: 'all'`), or the name of a type, so a reader
      // never has to work out which of the two is meant. A parameter's name in
      // a function type stays exempt, as by default, since it binds nothing at
      // run time.
      '@typescript-eslint/no-shadow': [
        'error',
        { hoist: 'all', ignoreTypeValueShadow: false },
      ],
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': [
        'error',
        {
          allowComparingNullableBooleansToFalse: false,
          allowComparingNullableBooleansToTrue: false,
        },
      ],
      // A type guard called on a value whose type already settles the answer
      // is reported, as any other condition that cannot change.
      '@typescript-eslint/no-unnecessary-condition': [
        'error',
        { checkTypePredicates: true },
      ],
      '@typescript-eslint/no-unnecessary-qualifier': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': [
        'error',
        { checkLiteralConstAssertions: true },
      ],
      // An assertion that an override keeps is reported here too if it
      // narrows a type or turns `any` into another, so the override has to
      // name this rule as well and say why the narrowing holds.
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: false,
          reportUsedIgnorePattern: true,
          varsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-useless-empty-export': 'error',
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allowRethrowing: true,
          allowThrowingAny: false,
          allowThrowingUnknown: false,
        },
      ],
      '@typescript-eslint/prefer-nullish-coalescing': [
        'error',
        { ignoreConditionalTests: false },
      ],
      '@typescript-eslint/prefer-readonly': 'error',
      // A function's parameters are readonly types, so it cannot change what
      // it is given (CONTRIBUTING.md, principle 6). A parameter whose type
      // comes from where the function is passed, as an inline event handler's
      // does, is skipped (`ignoreInferredTypes`). The DOM's types and React's
      // events, elements, and refs have no readonly form, so the ones used here
      // are allowed as they are.
      '@typescript-eslint/prefer-readonly-parameter-types': [
        'error',
        {
          allow: [
            {
              from: 'lib',
              name: [
                'Element',
                'Event',
                'HTMLElement',
                'IntersectionObserverInit',
                'KeyboardEvent',
                'PointerEvent',
                'StorageEvent',
              ],
            },
            {
              from: 'package',
              name: ['PointerEvent', 'ReactElement', 'RefObject'],
              package: 'react',
            },
          ],
          ignoreInferredTypes: true,
        },
      ],
      '@typescript-eslint/promise-function-async': 'error',
      // unicorn's `require-array-sort-compare` checks every `sort` and
      // `toSorted` call, whatever the element type, so this one adds nothing.
      '@typescript-eslint/require-array-sort-compare': 'off',
      // An async function awaits the promise it returns, so its frame stays in
      // the stack trace of a rejection, and a `try` around the `return` catches
      // one.
      '@typescript-eslint/return-await': ['error', 'always'],
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        { allowNullableObject: false, allowNumber: false, allowString: false },
      ],
      // A function passed where its result is ignored returns nothing, so
      // nothing it computes is dropped unseen.
      '@typescript-eslint/strict-void-return': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        {
          allowDefaultCaseForExhaustiveSwitch: false,
          considerDefaultExhaustiveForUnions: false,
          requireDefaultForNonUnion: true,
        },
      ],
      'consistent-return': 'off',
      'default-param-last': 'off',
      'no-loop-func': 'off',
      'no-shadow': 'off',
    },
  },
  {
    // Doc comments, which TypeDoc renders as the API reference
    // (CONTRIBUTING.md, principle 9): every eslint-plugin-jsdoc rule for
    // TypeScript, so one that is new in an upgrade is on from the start. TSDoc
    // writes a type parameter as `@typeParam`, not JSDoc's `@template`, so
    // that is the name the plugin asks for. The block after this one keeps the
    // rules that ask for each part of a doc comment to the shipped modules.
    files: ['**/*.ts'],
    plugins: { jsdoc },
    rules: {
      ...jsdoc.configs['flat/all-typescript-error'].rules,
      // A wrapped item of a Markdown list continues under its text, as the
      // README and the rationale docs write lists; this rule wants every line
      // of a doc comment to start at the margin.
      'jsdoc/check-indentation': 'off',
      // An options object's properties are documented on its exported type,
      // which TypeDoc links from the parameter, so a doc comment does not list
      // them again (`useControllableState`'s `options`). The same holds for
      // `require-param`.
      'jsdoc/check-param-names': ['error', { checkDestructured: false }],
      // TSDoc's and TypeDoc's tags only, and none that repeats what a
      // TypeScript type already says (`@type`, `@class`).
      'jsdoc/check-tag-names': ['error', { typed: true }],
      // A `//` comment is for the reader of the code, and a `/** */` one for
      // the API reference; this rule would turn the first into the second.
      'jsdoc/convert-to-jsdoc-comments': 'off',
      // It reads a `?` or a `.` inside a code span as the end of a sentence, so
      // a ternary in backticks (`open ? close : undefined`) is reported, and
      // its fix capitalizes the code.
      'jsdoc/require-description-complete-sentence': 'off',
      // A helper exported for the package's own modules is marked `@internal`,
      // which TypeDoc leaves out, and needs no example.
      'jsdoc/require-example': [
        'error',
        { exemptedBy: ['inheritdoc', 'internal'] },
      ],
      // TypeDoc documents a module through its exports, and each hook's
      // rationale doc sits beside it (principle 3), so a `@file` block would
      // add nothing.
      'jsdoc/require-file-overview': 'off',
      // TSDoc puts a hyphen between a parameter's name and its description,
      // for a type parameter too.
      'jsdoc/require-hyphen-before-param-description': [
        'error',
        'always',
        { tags: { typeParam: 'always' } },
      ],
      // Every export has a doc comment: a function, a class, an interface, a
      // type alias, or an enum.
      'jsdoc/require-jsdoc': [
        'error',
        {
          contexts: [
            'TSEnumDeclaration',
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
          ],
          publicOnly: true,
          require: {
            ArrowFunctionExpression: true,
            ClassDeclaration: true,
            FunctionDeclaration: true,
            FunctionExpression: true,
          },
        },
      ],
      'jsdoc/require-param': ['error', { checkDestructured: false }],
      // The plugin's own order for the tags in use, with `@typeParam` where it
      // puts `@template`. A tag it does not list goes after these.
      'jsdoc/sort-tags': [
        'error',
        {
          reportIntraTagGroupSpacing: false,
          tagSequence: [
            {
              tags: [
                'typeParam',
                'internal',
                'param',
                'returns',
                'throws',
                'see',
                'example',
                'deprecated',
              ],
            },
          ],
        },
      ],
      // One blank line between the description and the tags, and any number
      // between tags, since an `@example` is set apart by one.
      'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
    },
    settings: {
      jsdoc: {
        mode: 'typescript',
        tagNamePreference: { template: 'typeParam' },
      },
    },
  },
  {
    // The rules that ask a doc comment for each part of what it documents (an
    // example, the type parameters, the parameters, the return value, what it
    // throws, rejects with, or yields) hold for the shipped modules, whose doc
    // comments TypeDoc renders, and not for the tests and the tooling, whose
    // doc comments are never rendered.
    files: ['**/*.ts'],
    ignores: ['src/**/*.ts', '!src/**/*.test.ts'],
    rules: {
      'jsdoc/require-example': 'off',
      'jsdoc/require-param': 'off',
      'jsdoc/require-rejects': 'off',
      'jsdoc/require-returns': 'off',
      'jsdoc/require-template': 'off',
      'jsdoc/require-throws': 'off',
      'jsdoc/require-yields': 'off',
    },
  },
  {
    extends: [tseslint.configs.disableTypeChecked],
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    // Every rule @vitest/eslint-plugin has, at error, so one that is new in an
    // upgrade is on from the start. Its `all` config would do the same, but it
    // ships each rule as a warning and leaves three out. The block after this
    // one turns off the rules that do not fit, each with its reason, and sets
    // the options of the rest.
    files: ['**/*.test.ts'],
    plugins: { vitest },
    rules: Object.fromEntries(
      Object.entries(vitest.rules)
        .filter(([, rule]) => !rule.meta?.deprecated)
        .map(([name]) => [`vitest/${name}`, 'error']),
    ),
  },
  {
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
      // It caps the `expect` calls in one test. A test makes as many as what it
      // checks takes, and the limits here are on a function's paths and depth,
      // not its length.
      'vitest/max-expects': 'off',
      // The commit hook runs ESLint with `--fix`, which would delete a `.only`
      // and commit the test as if it had never been focused. Fail instead, as
      // `no-disabled-tests` does on a `.skip`, so neither can merge unseen.
      'vitest/no-focused-tests': ['error', { fixable: false }],
      // The tests reset stubs, fake timers, and the page in `beforeEach` and
      // `afterEach`, which this rule bans. `require-hook` keeps that setup
      // inside a hook.
      'vitest/no-hooks': 'off',
      // Every test imports `describe`, `it`, `expect`, and `vi` from `vitest`,
      // as `prefer-importing-vitest-globals` requires; this asks the opposite.
      'vitest/no-importing-vitest-globals': 'off',
      // Each bans the matchers or `vi` methods it is given, and none is banned.
      'vitest/no-restricted-matchers': 'off',
      'vitest/no-restricted-vi-methods': 'off',
      // These also want a blank line around each group of `expect` calls,
      // which is layout only. The padding rules for hooks, `describe` blocks,
      // and tests come back on after eslint-config-prettier, below.
      'vitest/padding-around-all': 'off',
      'vitest/padding-around-expect-groups': 'off',
      // It asks for `toHaveBeenCalledOnce()`, where `prefer-called-times` asks
      // for `toHaveBeenCalledTimes(1)`, as the tests write it.
      'vitest/prefer-called-once': 'off',
      // It asks for `describe(useTheme, …)` in place of
      // `describe('useTheme', …)`, which reads the same.
      'vitest/prefer-describe-function-title': 'off',
      // It asks each test to say how many assertions it makes. A setting in the
      // Vitest config, `expect.requireAssertions`, can check that every test
      // makes one.
      'vitest/prefer-expect-assertions': 'off',
      // They ask for `toBeFalsy()` and `toBeTruthy()`, where
      // `prefer-strict-boolean-matchers` asks for `toBe(false)` and
      // `toBe(true)`, which also fail on a value that is only falsy or truthy.
      'vitest/prefer-to-be-falsy': 'off',
      'vitest/prefer-to-be-truthy': 'off',
      // It asks each test for a timeout of its own, where the Vitest config's
      // covers the suite.
      'vitest/require-test-timeout': 'off',
      // It wants each hook inside a `describe`. A hook at the top of a test
      // file covers all of its tests, as one in its only `describe` would.
      'vitest/require-top-level-describe': 'off',
    },
  },
  {
    // At most 10 paths through a function: every `if`, loop, `case`, `catch`,
    // ternary, `&&`, `||`, `??`, optional chain and default value adds one
    // (`classic` counts each `case`; `modified` would count a whole `switch`
    // once). Blocks nest at most 3 deep inside a function, and callbacks at
    // most 4 deep (two `describe`s, an `it`, and a `renderHook` inside it).
    // Over a limit, split the function, or break the rule at that one
    // function with the reason in the directive. The same holds for every
    // rule: an override covers a line or a function, never a file or the
    // repository, and its reason after ` -- ` says why the rule is wrong there,
    // citing the benchmark when the reason is performance (CONTRIBUTING.md,
    // principle 7).
    files: CODE_FILES,
    rules: {
      complexity: ['error', { max: 10, variant: 'classic' }],
      'max-depth': ['error', { max: 3 }],
      'max-nested-callbacks': ['error', { max: 4 }],
    },
  },
  {
    // A work-in-progress marker stays only with the issue that tracks it, as
    // `TODO(#123)`. A bare one fails, so a half-wired hook cannot merge with
    // work nobody has filed. unicorn's rule below checks it, and core
    // `no-warning-comments`, which also rejects a marker with its issue, stays
    // off.
    files: CODE_FILES,
    rules: {
      'no-warning-comments': 'off',
      'unicorn/expiring-todo-comments': [
        'error',
        { allowWarningComments: false, ignore: [String.raw`\(#\d+\)`] },
      ],
    },
  },
  {
    extends: [prettier],
    files: CODE_FILES,
  },
  {
    // eslint-config-prettier turns `curly` off, because some of its options
    // fight Prettier's formatting. `all` never does: every `if`, `else` and
    // loop body takes braces, so a line added to one cannot land outside it.
    files: CODE_FILES,
    rules: {
      curly: ['error', 'all'],
      // eslint-config-prettier turns this off too, since by default it
      // re-indents tagged templates that Prettier formats (`html`, `css`,
      // `gql`). Kept to the tags and functions Prettier leaves alone, as
      // eslint-config-prettier's documentation advises, it cannot conflict.
      'unicorn/template-indent': [
        'error',
        {
          comments: ['indent'],
          functions: ['dedent', 'stripIndent'],
          selectors: [],
          tags: ['outdent', 'dedent', 'sql', 'styled'],
        },
      ],
    },
  },
  {
    // eslint-config-prettier turns off every Vitest padding rule as well. The
    // six for hooks, `describe` blocks, and tests ask only for a blank line
    // between two statements, which Prettier keeps, and never for one at the
    // start or end of a block, where Prettier removes it, so they cannot
    // conflict. The two that pad groups of `expect` calls stay off, above.
    files: ['**/*.test.ts'],
    rules: {
      'vitest/padding-around-after-all-blocks': 'error',
      'vitest/padding-around-after-each-blocks': 'error',
      'vitest/padding-around-before-all-blocks': 'error',
      'vitest/padding-around-before-each-blocks': 'error',
      'vitest/padding-around-describe-blocks': 'error',
      'vitest/padding-around-test-blocks': 'error',
    },
  },
  {
    // JSON: no duplicate, empty, or unnormalized keys, no unsafe values, and
    // unicorn's checks for JSON. package.json takes its own rules below.
    extends: [json.configs.recommended, unicorn.configs['recommended-json']],
    files: ['**/*.json'],
    ignores: ['**/package.json'],
    language: 'json/json',
  },
  {
    // The TypeScript and TypeDoc configs explain their settings in comments,
    // which JSON with comments allows.
    files: ['**/tsconfig*.json', 'typedoc.json'],
    language: 'json/jsonc',
  },
  // package.json: the fields a published package needs, its properties in
  // the standard order, and its collections sorted.
  packageJson.configs['recommended-publishable'],
  packageJson.configs.stylistic,
  {
    files: ['**/package.json'],
    rules: {
      // No runtime dependencies (CONTRIBUTING.md, principle 2). React comes
      // from the app that uses the hooks, as a peer dependency.
      'package-json/restrict-top-level-properties': [
        'error',
        {
          ban: [
            'bundleDependencies',
            'bundledDependencies',
            'dependencies',
            'optionalDependencies',
          ],
        },
      ],
    },
  },
  // Every devDependency takes its version from the pnpm catalog, and the
  // catalog has no unused or repeated entries.
  pnpm.json,
  pnpm.yaml,
  {
    files: ['**/package.json'],
    rules: {
      // Its fix writes the catalog into pnpm-workspace.yaml from any lint run,
      // `--fix` or not, since ESLint builds every fix as it reports. The check
      // stays, and `catalogMode: strict` keeps `pnpm add` from writing a
      // version outside the catalog in the first place.
      'pnpm/json-enforce-catalog': ['error', { autofix: false }],
    },
  },
  {
    files: ['pnpm-workspace.yaml'],
    rules: {
      // The supply-chain settings keep their values: loosening one fails the
      // lint, so it takes a change here too, where review sees it.
      'pnpm/yaml-enforce-settings': [
        'error',
        {
          autofix: false,
          settings: {
            blockExoticSubdeps: true,
            catalogMode: 'strict',
            minimumReleaseAge: 4_320,
            minimumReleaseAgeExclude: ['@goodnight-dev/*'],
            minimumReleaseAgeIgnoreMissingTime: false,
            minimumReleaseAgeStrict: true,
            skills: { dirs: [] },
            strictDepBuilds: true,
            trustPolicy: 'no-downgrade',
          },
        },
      ],
    },
  },
  {
    // Markdown as GitHub renders it: the recommended checks and unicorn's,
    // no raw HTML, which GitHub strips, and every table row the width of its
    // header.
    extends: [
      markdown.configs.recommended,
      unicorn.configs['recommended-markdown'],
    ],
    files: ['**/*.md'],
    language: 'markdown/gfm',
    rules: {
      'markdown/no-html': 'error',
      'markdown/table-column-count': 'error',
      // GitHub looks for its community files by these uppercase names.
      'unicorn/filename-case': [
        'error',
        {
          case: 'kebabCase',
          ignore: [
            /^(?:CHANGELOG|CODE_OF_CONDUCT|CONTRIBUTING|PULL_REQUEST_TEMPLATE|README|SECURITY)\.md$/v,
          ],
        },
      ],
    },
  },
  {
    // A changeset opens with YAML front matter that names the version bump.
    files: ['.changeset/*.md'],
    languageOptions: { frontmatter: 'yaml' },
  },
  {
    // unicorn's JSON and Markdown presets take its defaults, so two choices
    // made for code are made again here: a work-in-progress marker names its
    // issue, as `TODO(#123)` does, and `ref` and `props` are React's words
    // (`use-latest-ref.md`).
    files: ['**/*.json', '**/*.md'],
    ignores: ['**/package.json'],
    rules: {
      'unicorn/expiring-todo-comments': [
        'error',
        { allowWarningComments: false, ignore: [String.raw`\(#\d+\)`] },
      ],
      'unicorn/name-replacements': [
        'error',
        { replacements: { props: false, ref: false } },
      ],
    },
  },
);
