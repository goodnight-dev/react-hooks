import { useEffect, useMemo, useRef } from 'react';

/**
 * A debounced function: call it like the original, plus `cancel()` to drop a
 * pending invocation. The call itself returns `void` — the real call runs later,
 * so there is nothing to return synchronously.
 */
export interface DebouncedCallback<Args extends unknown[]> {
  (...args: Args): void;
  readonly cancel: () => void;
}

/**
 * Debounce a callback: return a stable function that delays invoking `callback`
 * until `delay` ms have passed since its last call, collapsing a burst of calls
 * into a single trailing invocation with the most recent arguments.
 *
 * Unlike the subscription hooks in this package, this is a pure timing utility —
 * there is no external store, so no `useSyncExternalStore`; it is SSR-safe
 * because it schedules nothing until called. Three things make it safe to use:
 *
 * - **Stable identity.** The returned function is created once and never
 *   changes, so it is safe in dependency arrays, `React.memo` children, and as
 *   an event handler without re-binding.
 * - **Latest closure, no staleness.** `callback` and `delay` are read through
 *   refs synced in an effect (not mutated during render — that would be unsafe
 *   under concurrent rendering), so the deferred call always uses the newest
 *   `callback` and `delay` even though the returned function never changes. A
 *   changed `delay` applies to the next call, not one already pending.
 * - **Cleanup.** A pending call is cancelled on unmount, and `cancel()` drops
 *   one on demand (e.g. when the triggering intent is abandoned).
 *
 * @param callback the function to debounce. May change between renders; the
 * latest is always used.
 * @param delay the quiet period in milliseconds before the trailing call fires.
 * @returns a stable debounced function with a `cancel()` method.
 *
 * @example
 * ```tsx
 * const search = useDebouncedCallback((q: string) => fetchResults(q), 300);
 * return (
 *   <input
 *     onChange={(e) => search(e.target.value)}
 *     onBlur={() => search.cancel()}
 *   />
 * );
 * ```
 */
export function useDebouncedCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
  delay: number,
): DebouncedCallback<Args> {
  const callbackRef = useRef(callback);
  const delayRef = useRef(delay);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync the latest callback/delay after commit rather than during render:
  // a render can be thrown away under concurrent rendering, so mutating a ref
  // mid-render could leave it holding a value from a render that never
  // committed. The `useRef` initializers already seed the first values.
  useEffect(() => {
    callbackRef.current = callback;
    delayRef.current = delay;
  });

  // Drop any pending call when the component unmounts.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return useMemo<DebouncedCallback<Args>>(() => {
    function debounced(...args: Args): void {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        callbackRef.current(...args);
      }, delayRef.current);
    }
    debounced.cancel = (): void => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    return debounced;
  }, []);
}
