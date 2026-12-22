import { useEffect } from 'react';

import { useLatestRef } from './use-latest-ref.js';

/**
 * Run a callback once after a delay, with a dynamic delay that can cancel it.
 *
 * A declarative `setTimeout` — the one-shot sibling of
 * [`useInterval`](./use-interval.ts), sharing its exact shape: pass `delay` in
 * milliseconds to arm it, or `null` to cancel (no timeout runs). Changing
 * `delay` to a new number restarts the countdown from zero; `null` clears a
 * pending timeout.
 *
 * Like `useInterval`, it is a pure timing helper (no external store, SSR-safe),
 * and reads `callback` through a ref synced in an effect, so the armed timeout
 * always fires the newest closure without the countdown restarting on every
 * render — only a `delay` change does that.
 *
 * @param callback - the function to run when the timeout fires. May change
 * between renders; the latest is always used, without restarting the countdown.
 * @param delay - the delay in milliseconds before firing, or `null` to cancel.
 *
 * @example
 * ```tsx
 * const [visible, setVisible] = useState(true);
 *
 * // Auto-dismiss after 3s; `null` cancels if it is dismissed sooner.
 * useTimeout(() => setVisible(false), visible ? 3000 : null);
 * ```
 */
export function useTimeout(callback: () => void, delay: null | number): void {
  const callbackRef = useLatestRef(callback);

  useEffect((): (() => void) | undefined => {
    if (delay === null) {
      return undefined;
    }
    const id = setTimeout(() => {
      callbackRef.current();
    }, delay);
    return () => {
      clearTimeout(id);
    };
  }, [delay, callbackRef]);
}
