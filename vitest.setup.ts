import { cleanup } from '@testing-library/react';
import { EventEmitter } from 'node:events';
import { format } from 'node:util';
import { afterAll, afterEach } from 'vitest';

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

// Like the unmounting below, Testing Library sets this flag, which tells React
// that it runs in a test, only where the test runner's globals are on. Without
// it, React says nothing about a state update made outside `act`.
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
  configurable: true,
  value: true,
  writable: true,
});

// A test that writes to the console fails, quoting what it wrote. React
// reports there what it cannot handle (an update outside `act`, a missing key,
// a hydration mismatch), and jsdom what it does not implement; neither would
// fail a test on its own. A test that expects output silences it with a spy,
// as a test of a hook that throws does with the error React reports:
// `vi.spyOn(console, 'error').mockReturnValue(undefined)`.
const CONSOLE_METHODS = [
  'debug',
  'dir',
  'dirxml',
  'error',
  'info',
  'log',
  'table',
  'trace',
  'warn',
] as const;

const written: string[] = [];
const restoreConsole = captureConsole((line) => {
  written.push(line);
});

// jsdom writes its own errors to Node's console, past the one a test sees.
const virtualConsole = jsdomVirtualConsole();
virtualConsole.removeAllListeners('jsdomError');
virtualConsole.on('jsdomError', (error: Readonly<Error>) => {
  written.push(`jsdom: ${error.message}`);
});

// Testing Library unmounts what a test rendered only where the test runner's
// globals are on. They are off here, so without this a hook that one test
// renders stays mounted, and subscribed, into the tests after it. This runs
// after a test file's own `afterEach` hooks, so a file that unmounts in a set
// order (under fake timers, say) still does. Output while unmounting counts
// against the test too.
afterEach(() => {
  cleanup();
  failOnConsoleOutput('The test');
});

// Output after a file's last test fails the file; anything later prints
// through the console as it was.
afterAll(() => {
  try {
    failOnConsoleOutput('The file, after its last test,');
  } finally {
    restoreConsole();
  }
});

// Swaps each console method that prints for one that records what it was
// given, and returns a function that puts back what was there.
function captureConsole(record: (line: string) => void): () => void {
  const saved = CONSOLE_METHODS.map(
    (method) =>
      [method, Object.getOwnPropertyDescriptor(console, method)] as const,
  );
  for (const method of CONSOLE_METHODS) {
    // eslint-disable-next-line no-console -- Captures output; nothing prints.
    console[method] = (...data: readonly unknown[]): void => {
      record(`console.${method}: ${format(...data)}`);
    };
  }
  return () => {
    for (const [method, descriptor] of saved) {
      if (descriptor === undefined) {
        Reflect.deleteProperty(console, method);
      } else {
        Object.defineProperty(console, method, descriptor);
      }
    }
  };
}

function failOnConsoleOutput(source: string): void {
  const lines = written.splice(0);
  if (lines.length > 0) {
    throw new Error(`${source} wrote to the console:\n${lines.join('\n')}`);
  }
}

function jsdomVirtualConsole(): EventEmitter {
  const dom: unknown = Reflect.get(globalThis, 'jsdom');
  if (
    typeof dom === 'object' &&
    dom !== null &&
    'virtualConsole' in dom &&
    dom.virtualConsole instanceof EventEmitter
  ) {
    return dom.virtualConsole;
  }
  throw new Error('Expected the jsdom environment and its virtual console');
}
