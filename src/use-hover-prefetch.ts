import { useMemo } from 'react';

import { useDebouncedCallback } from './use-debounced-callback.js';

/**
 * The event handlers {@link useHoverPrefetch} returns — spread them onto the
 * link, card, or button whose destination should be warmed. Typed without an
 * event parameter, so they fit any element's `onMouseEnter` / `onFocus` / …
 * props.
 */
export interface HoverPrefetchHandlers {
  /** Drops the prefetch if it has not fired yet. */
  readonly onBlur: () => void;
  /** Starts the wait after which the prefetch fires, or restarts it. */
  readonly onFocus: () => void;
  /** Starts the wait after which the prefetch fires, or restarts it. */
  readonly onMouseEnter: () => void;
  /** Drops the prefetch if it has not fired yet. */
  readonly onMouseLeave: () => void;
}

// Long enough to filter a cursor sweeping across a list on its way somewhere
// else, short enough to stay well ahead of the click. The same value React
// Router uses for its `prefetch="intent"` links.
const DEFAULT_DELAY = 100;

/**
 * Warm a destination before the user commits to it: call `prefetch` once the
 * pointer has rested on an element — or keyboard focus has landed on it — for
 * `delay` ms, and drop the pending call if they move on first ("hover intent").
 *
 * Returns event handlers to spread onto the element. Entering or focusing
 * schedules the prefetch; leaving or blurring before `delay` elapses cancels
 * it, so a cursor sweeping across a list of links prefetches nothing. The
 * timing is {@link useDebouncedCallback}: intent is a debounced call, and
 * abandoning it is that call's `cancel()`.
 *
 * - **Hover and focus.** Keyboard users get the same head start as pointer
 *   users; `onFocus` / `onBlur` sit beside `onMouseEnter` / `onMouseLeave`.
 * - **Respects `Save-Data`.** When the user has asked the browser to reduce data
 *   usage, the prefetch is skipped — it is speculative work they did not ask
 *   for. Checked when the prefetch would fire (Chromium-only; elsewhere it
 *   always runs).
 * - **`undefined` disables it.** Pass `undefined` when there is nothing to
 *   prefetch; the handlers stay the same shape, so they can be spread
 *   unconditionally. A pending prefetch is dropped if `prefetch` becomes
 *   `undefined` before it fires.
 * - **Fires on every settled intent — deduplication is the caller's job.** A
 *   later hover prefetches again. Data layers such as a query cache already
 *   dedupe in-flight requests and know when cached data is stale; a fire-once
 *   guard here would stop re-warming data that has gone stale.
 * - **Stable, render-free.** The returned object keeps one identity for the
 *   component's lifetime, and hovering never re-renders: there is no state, only
 *   a timer. `prefetch` may be an inline closure — the latest one is always
 *   called.
 *
 * Like the utility it is built on, it reads no external state during render
 * and schedules nothing until an event fires, so it is SSR-safe as is.
 *
 * Spread order matters: an `onFocus` (or other handler) of your own placed
 * after the spread replaces the hook's, and one placed before it is replaced.
 * To keep both, call the hook's handler from yours.
 *
 * @param prefetch - the work to start — fire-and-forget; its return value is
 * ignored and never awaited. `undefined` disables the hook. May change between
 * renders; the latest is always used.
 * @param delay - how long, in milliseconds, hover or focus must rest before
 * `prefetch` fires. Defaults to `100`.
 * @returns stable `onMouseEnter` / `onMouseLeave` / `onFocus` / `onBlur`
 * handlers to spread onto the element.
 *
 * @example
 * ```tsx
 * function ProductLink({ id }: { id: string }) {
 *   const queryClient = useQueryClient();
 *   const prefetchHandlers = useHoverPrefetch(() => {
 *     void queryClient.prefetchQuery(productQuery(id));
 *   });
 *   return (
 *     <Link to={`/products/${id}`} {...prefetchHandlers}>
 *       View product
 *     </Link>
 *   );
 * }
 * ```
 */
export function useHoverPrefetch(
  prefetch: (() => void) | undefined,
  delay: number = DEFAULT_DELAY,
): HoverPrefetchHandlers {
  // `prefetch` and Save-Data are both checked when the timer fires, not when
  // it is scheduled: the debounced callback always runs the latest committed
  // closure, so a prefetch disabled mid-hover is honored.
  const intent = useDebouncedCallback(() => {
    if (prefetch === undefined || shouldSaveData()) {
      return;
    }
    prefetch();
  }, delay);

  // `intent` never changes identity, so neither does this object. Wrapping the
  // call (rather than passing `intent` itself as a handler) keeps React's
  // event object out of the pending timer's arguments.
  return useMemo<HoverPrefetchHandlers>(() => {
    const start = (): void => {
      intent();
    };
    return {
      onBlur: intent.cancel,
      onFocus: start,
      onMouseEnter: start,
      onMouseLeave: intent.cancel,
    };
  }, [intent]);
}

// Whether the user has asked the browser to cut data usage (`Save-Data`), per
// the Network Information API. Read at fire time, never during render. The API
// is Chromium-only and absent from TypeScript's DOM lib, hence each step of the
// read is checked; where it does not exist this is `false` and the prefetch
// runs.
function shouldSaveData(): boolean {
  if (!('connection' in navigator)) {
    return false;
  }
  const { connection } = navigator;
  return (
    typeof connection === 'object' &&
    connection !== null &&
    'saveData' in connection &&
    connection.saveData === true
  );
}
