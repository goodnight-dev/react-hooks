import { useEffect } from 'react';

import { useLatestRef } from './use-latest-ref.js';

/**
 * Run a callback on a fixed interval, with a dynamic delay that can pause it.
 *
 * A declarative `setInterval`: pass `delay` in milliseconds to tick, or `null`
 * to pause (no interval runs). Changing `delay` restarts the interval with the
 * new period; passing `null` stops it and resumes when a number returns.
 *
 * Like the debounce utilities, this is a pure timing helper — no external store,
 * SSR-safe (nothing is scheduled on the server). The `callback` is read through
 * a ref synced in an effect, so the running interval always calls the newest
 * closure _without_ being torn down and recreated on every render — only a
 * `delay` change restarts it. That is the same concurrent-safe latest-ref
 * discipline as [`useDebouncedCallback`](./use-debounced-callback.ts): the ref
 * is updated after commit, never during render.
 *
 * @param callback - the function to run each tick. May change between renders;
 * the latest is always used, without restarting the interval.
 * @param delay - the interval period in milliseconds, or `null` to pause.
 *
 * @example
 * ```tsx
 * const [count, setCount] = useState(0);
 * const [running, setRunning] = useState(true);
 *
 * useInterval(() => setCount((c) => c + 1), running ? 1000 : null); // null pauses
 * ```
 */
export function useInterval(callback: () => void, delay: null | number): void {
  const callbackRef = useLatestRef(callback);

  useEffect((): (() => void) | undefined => {
    if (delay === null) {
      return undefined;
    }
    const id = setInterval(() => {
      callbackRef.current();
    }, delay);
    return () => {
      clearInterval(id);
    };
  }, [delay, callbackRef]);
}
