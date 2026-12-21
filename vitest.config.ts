import type { ViteUserConfig } from 'vitest/config';
import { defineConfig } from 'vitest/config';

// Typed by hand: `isolatedDeclarations` wants every export's type readable
// without inference.
const config: ViteUserConfig = defineConfig({
  test: {
    coverage: {
      // Exclude entry barrels and repo-only files (tests, notes) — none of
      // them ship in `dist`.
      exclude: ['**/*.test.ts', '**/index.ts'],
      include: ['src/**/*.ts'],
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      // `pnpm check` runs the tests with coverage and fails below these, each
      // the coverage when it was last set, rounded down to a whole percent.
      // Raise them as tests improve; never lower them.
      thresholds: { branches: 94, functions: 94, lines: 98, statements: 96 },
    },
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // Before each test, every mock's calls and implementation are reset, and
    // every `vi.spyOn` spy is taken off its object. With `unstubEnvs` and
    // `unstubGlobals` below, which put back whatever `vi.stubEnv` and
    // `vi.stubGlobal` replaced, no test starts from what an earlier one left,
    // and none has to remember to clean up after itself.
    mockReset: true,
    restoreMocks: true,
    // Files, and the tests in each file, run in a random order, so a test
    // that passes only after another fails sooner or later. The run prints
    // its seed, and `--sequence.seed=<seed>` replays that order.
    sequence: { shuffle: { files: true, tests: true } },
    setupFiles: ['./vitest.setup.ts'],
    unstubEnvs: true,
    unstubGlobals: true,
  },
});

export default config;
