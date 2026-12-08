import { defineConfig, type ViteUserConfig } from 'vitest/config';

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
    },
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});

export default config;
