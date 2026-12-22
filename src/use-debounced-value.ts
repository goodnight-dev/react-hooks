import { useEffect, useState } from 'react';

import { useDebouncedCallback } from './use-debounced-callback.js';

/**
 * Debounce a value: return the latest `value` once it has stopped changing for
 * `delay` ms. A rapidly changing input (a search box, a slider) settles to its
 * final value instead of firing work on every keystroke.
 *
 * Built on {@link useDebouncedCallback} — a debounced call to the setter is the
 * stable callback, and an effect feeds it each new `value`. The returned value
 * equals `value` on the first render (no initial delay) and trails it by
 * `delay` after each change; the pending update is cancelled on unmount via the
 * underlying hook. Like it, this is a pure utility: no external store,
 * SSR-safe.
 *
 * @typeParam T - the type of the value.
 * @param value - the value to debounce; may be any type, including a function.
 * @param delay - the quiet period in milliseconds before the value catches up.
 * @returns the most recent `value` from at least `delay` ms ago (immediately on
 * first render).
 *
 * @example
 * ```tsx
 * const [query, setQuery] = useState('');
 * const debouncedQuery = useDebouncedValue(query, 300);
 *
 * useEffect(() => {
 *   if (debouncedQuery) void fetchResults(debouncedQuery);
 * }, [debouncedQuery]);
 *
 * return <input value={query} onChange={(e) => setQuery(e.target.value)} />;
 * ```
 */
export function useDebouncedValue<T>(value: T, delay: number): T {
  // Both writes wrap the value in a function, so a function `value` is stored
  // as data. Passed bare, `useState` would call it as a lazy initializer and
  // the setter would call it as an updater (see use-debounced-value.md).
  const [debounced, setDebounced] = useState(() => value);
  const update = useDebouncedCallback((next: T) => {
    setDebounced(() => next);
  }, delay);

  useEffect(() => {
    update(value);
  }, [value, update]);

  return debounced;
}
