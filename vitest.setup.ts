import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Node ships its own native `globalThis.localStorage` (unbacked without the
// `--localstorage-file` flag, so accessing it warns and yields `undefined`).
// jsdom detects that a `localStorage` global already exists and skips
// installing its own working `Storage` implementation on `window`, leaving
// `window.localStorage` broken in that case — observed on Node 26, not on
// Node 22/24, where the native global isn't active yet. Rather than chase
// Node-version-specific flags, install a minimal in-memory polyfill whenever
// `window.localStorage` isn't actually usable, so the test suite doesn't
// depend on this interaction at all.
/* eslint-disable-next-line @typescript-eslint/no-unnecessary-condition --
 * `window.localStorage` is typed as always present and functional — this
 * check exists precisely because that static type can lie at runtime in the
 * environment described above. */
if (typeof globalThis.localStorage?.clear !== 'function') {
  const store = new Map<string, string>();

  const polyfill: Storage = {
    clear: () => {
      store.clear();
    },
    getItem: (key) => store.get(key) ?? null,
    /* eslint-disable-next-line unicorn/prefer-iterator-to-array --
     * Iterator#toArray is ES2025, newer than the ES2023 lib that this
     * repository compiles against, and Array.from trips prefer-spread. */
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: polyfill,
    writable: true,
  });
}

// Testing Library unmounts what a test rendered only where the test runner's
// globals are on. They are off here, so without this a hook that one test
// renders stays mounted, and subscribed, into the tests after it. This runs
// after a test file's own `afterEach` hooks, so a file that unmounts in a set
// order (under fake timers, say) still does.
afterEach(() => {
  cleanup();
});
