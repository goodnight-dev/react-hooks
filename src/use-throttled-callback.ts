import { useEffect, useMemo, useRef } from 'react';

import { useLatestRef } from './use-latest-ref.js';

/**
 * A throttled function: call it like the original, plus `cancel()` to drop a
 * pending trailing invocation. The call returns `void` — a trailing call runs
 * later, so there is nothing to return synchronously.
 *
 * @typeParam Arguments - the arguments of the function it throttles.
 */
export interface ThrottledCallback<Arguments extends unknown[]> {
  (...callArguments: Arguments): void;

  /**
   * Drops the pending trailing call, if there is one, and ends the window, so
   * the next call runs at once.
   */
  readonly cancel: () => void;
}

/**
 * Throttle a callback: return a stable function that runs `callback` at most
 * once per `delay` ms. The first call in a window runs immediately (leading
 * edge); calls during the window are coalesced into a single trailing call at
 * the window's end, with the most recent arguments.
 *
 * The rate-limiting sibling of
 * [`useDebouncedCallback`](./use-debounced-callback.ts): debounce waits for a
 * burst to _stop_, throttle fires _steadily_ across one. Like it, this is a pure
 * timing utility (no external store, SSR-safe), with a stable identity, the
 * `callback` read through a ref synced in an effect (concurrent-safe, never
 * stale), and cleanup on unmount.
 *
 * @typeParam Arguments - the arguments of `callback`, and so of the throttled
 * function.
 * @param callback - the function to throttle. May change between renders; the
 * latest is always used.
 * @param delay - the minimum time in milliseconds between invocations.
 * @returns a stable throttled function with a `cancel()` method that drops a
 * pending trailing call.
 *
 * @example
 * ```tsx
 * const onScroll = useThrottledCallback(() => {
 *   setProgress(window.scrollY / document.body.scrollHeight);
 * }, 100);
 *
 * useEffect(() => {
 *   window.addEventListener('scroll', onScroll, { passive: true });
 *   return () => window.removeEventListener('scroll', onScroll);
 * }, [onScroll]);
 * ```
 */
export function useThrottledCallback<Arguments extends unknown[]>(
  callback: (...callArguments: Arguments) => void,
  delay: number,
): ThrottledCallback<Arguments> {
  const callbackRef = useLatestRef(callback);
  const delayRef = useLatestRef(delay);
  const lastArgumentsRef = useRef<Arguments | null>(null);
  const timerRef = useRef<null | ReturnType<typeof setTimeout>>(null);

  // Drop any pending trailing call when the component unmounts.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return useMemo<ThrottledCallback<Arguments>>(() => {
    // A non-null `timerRef` is the "a cooldown window is open" flag — this is
    // why the hook needs no timestamps (and no impure `Date.now()` read during
    // render). When the window elapses, args captured during it fire as one
    // trailing call, which opens a fresh window; otherwise the window closes.
    function openWindow(): void {
      timerRef.current = setTimeout(() => {
        const trailingArguments = lastArgumentsRef.current;
        if (trailingArguments === null) {
          timerRef.current = null;
        } else {
          lastArgumentsRef.current = null;
          callbackRef.current(...trailingArguments);
          openWindow();
        }
      }, delayRef.current);
    }

    function throttled(...callArguments: Arguments): void {
      if (timerRef.current === null) {
        // No window open: run immediately (leading edge) and start one.
        callbackRef.current(...callArguments);
        openWindow();
      } else {
        // Inside the window: keep only the most recent args for the trailing run.
        lastArgumentsRef.current = callArguments;
      }
    }

    throttled.cancel = (): void => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastArgumentsRef.current = null;
    };

    return throttled;
  }, [callbackRef, delayRef]);
}
