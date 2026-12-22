import { useCallback, useMemo, useSyncExternalStore } from 'react';

type SetValue<T> = ((previous: T) => T) | T;

// Native `storage` events only fire in *other* tabs/windows, never the one
// that made the write — this is how `setValue` notifies subscribers in its
// own tab, reusing the same `subscribe` listener as the cross-tab case.
const SAME_TAB_EVENT = 'goodnight-dev:use-local-storage';

/**
 * Read and write a JSON-serializable value in `localStorage`, keyed by
 * `key`, re-rendering on change — including changes made from another tab.
 *
 * Mirrors `useState`'s own `[value, setValue]` shape rather than a
 * mutate-in-place object, so there is exactly one write path to reason
 * about. Backed by `useSyncExternalStore`: `localStorage` is the single
 * source of truth (nothing is cached in React state), so `getSnapshot`
 * re-reads it on every call, and `setValue`'s functional-update form always
 * sees the current stored value, not a stale render's closure.
 *
 * `initialValue` is only ever used the first time a key has nothing stored
 * for it, and — same as `useState` — only its *first* value is honored;
 * passing a new literal on a later render does not overwrite what is
 * already stored, so memoize non-primitive defaults yourself if you want to
 * avoid recreating them every render. Changing `key` starts over with the
 * `initialValue` passed with the new key, and so does going back to an
 * earlier one.
 *
 * @typeParam T - The type of the stored value.
 * @param key - The `localStorage` key. Changing it switches to that key's
 * own value, subscribing and reading independently.
 * @param initialValue - Returned when `key` has nothing stored yet, and
 * used as-is during SSR (there is no `localStorage` on the server).
 * @returns `[value, setValue]`: the value stored at `key`, or `initialValue`
 * while it has nothing stored, and a setter that takes a value or an
 * updater, as `useState`'s does.
 *
 * @example
 * ```tsx
 * const [settings, setSettings] = useLocalStorage(`users-${userId}`, defaultSettings);
 * setSettings((previous) => ({ ...previous, theme: 'dark' }));
 * ```
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T,
): [T, (value: SetValue<T>) => void] {
  // getSnapshot must return a reference-stable value across calls when
  // nothing changed (see ADR 0003), and JSON.parse hands back a new object
  // every call, so the reader caches what it last parsed. Each key gets a
  // reader, and with it a cache, of its own: the raw strings alone cannot tell
  // two keys apart, since every key with nothing stored reads as `null`.
  const read = useMemo(() => createReader<T>(key), [key]);

  const getSnapshot = useCallback(
    (): T => read(initialValue),
    [initialValue, read],
  );

  const getServerSnapshot = useCallback((): T => initialValue, [initialValue]);

  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      const handleStorage = (event: StorageEvent): void => {
        // `event.key` is `null` when the change was `localStorage.clear()`,
        // which affects every key, this one included.
        if (event.key === null || event.key === key) {
          onStoreChange();
        }
      };
      const handleSameTab = (event: Event): void => {
        if (event instanceof CustomEvent && event.detail === key) {
          onStoreChange();
        }
      };
      globalThis.addEventListener('storage', handleStorage);
      globalThis.addEventListener(SAME_TAB_EVENT, handleSameTab);
      return () => {
        globalThis.removeEventListener('storage', handleStorage);
        globalThis.removeEventListener(SAME_TAB_EVENT, handleSameTab);
      };
    },
    [key],
  );

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (next: SetValue<T>): void => {
      const resolved = isUpdater(next) ? next(getSnapshot()) : next;
      try {
        globalThis.localStorage.setItem(key, JSON.stringify(resolved));
      } catch (error) {
        /* eslint-disable-next-line no-console --
         * A failed write must not look like a successful one, so it is
         * reported rather than swallowed (use-local-storage.md), and the
         * console is where a developer will see it. */
        console.warn(
          `useLocalStorage: failed to persist "${key}" to localStorage`,
          error,
        );
        return;
      }
      globalThis.dispatchEvent(
        new CustomEvent(SAME_TAB_EVENT, { detail: key }),
      );
    },
    [key, getSnapshot],
  );

  return [value, setValue];
}

// Returns a function that reads `key`, caching the last parsed value against
// the raw string it came from, so that it is only reparsed when the stored
// string actually changes. The cache lives in this closure, not in a ref,
// because every render in progress shares a ref: while a transition to another
// key is pending, React renders both keys in turn, and each would overwrite
// the other's entry.
function createReader<T>(key: string): (initialValue: T) => T {
  let cache: null | { raw: null | string; value: T } = null;

  return (initialValue) => {
    const raw = readRaw(key);
    if (cache?.raw === raw) {
      return cache.value;
    }

    let value: T;
    if (raw === null) {
      value = initialValue;
    } else {
      try {
        /* eslint-disable-next-line @typescript-eslint/consistent-type-assertions, @typescript-eslint/no-unsafe-type-assertion --
         * TODO(#164): any valid JSON at this key is returned as `T`, unchecked,
         * until the caller passes a type guard for it. */
        value = JSON.parse(raw) as T;
      } catch {
        // Foreign or corrupted content at this key — localStorage is an
        // untrusted boundary, so fall back rather than throw.
        value = initialValue;
      }
    }
    cache = { raw, value };
    return value;
  };
}

// A function passed to `setValue` is always an updater, as in React's
// `useState`: a value stored as JSON is never a function.
function isUpdater<T>(next: SetValue<T>): next is (previous: T) => T {
  return typeof next === 'function';
}

function readRaw(key: string): null | string {
  try {
    // The DOM returns `null` for a missing key. A stub in a test may return
    // `undefined`, which a new reader would match against its empty cache.
    return globalThis.localStorage.getItem(key) ?? null;
  } catch {
    // Storage can be unavailable entirely (e.g. some private-browsing modes)
    // — treat that the same as "nothing stored yet" rather than crashing.
    return null;
  }
}
