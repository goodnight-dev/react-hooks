import { useCallback, useSyncExternalStore } from 'react';

// A running clock: the readers to notify on each tick, and how to stop it.
/* eslint-disable-next-line functional/type-declaration-immutability --
 * A clock's set of readers changes in place as components subscribe and
 * unsubscribe, and nothing outside this module sees the type. */
interface Clock {
  readonly listeners: Set<() => void>;
  readonly stop: () => void;
}

// The clocks currently running, one per interval. Every component that reads
// an interval shares its clock: one timer, whose tick notifies every reader in
// the same task, so React renders them together. A clock starts with its first
// reader and stops, and leaves this map, after its last.
const clocks = new Map<number, Clock>();

// The current time, floored to a multiple of `interval` since the Unix epoch.
// The value holds for the whole interval, so `getSnapshot` can read the clock
// directly and still return the same snapshot on every call until the next
// boundary, which is the stability `useSyncExternalStore` requires. There is no
// cached copy to go stale while no clock is running.
function readClock(interval: number): number {
  return Math.floor(Date.now() / interval) * interval;
}

function startClock(interval: number): Clock {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  // A chained `setTimeout` aimed at the next boundary, not a `setInterval`
  // started whenever the first reader mounted: every tick lands on a boundary,
  // so a clock showing seconds never shows the previous second for most of
  // one, and a timer that fires early or late shifts only that tick.
  function schedule(): void {
    timer = setTimeout(tick, interval - (Date.now() % interval));
  }

  function tick(): void {
    schedule();
    for (const listener of listeners) {
      listener();
    }
  }

  // Browsers throttle the timers of hidden pages (Chrome, once a page has been
  // hidden for five minutes, wakes a chained timer at most once a minute), so
  // the clock can fall behind while nobody is looking. When the page is shown
  // again, it ticks at once rather than wait for the throttled timer.
  function onVisibilityChange(): void {
    if (document.visibilityState !== 'visible') {
      return;
    }

    clearTimeout(timer);
    tick();
  }

  schedule();
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    listeners,
    stop: () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}

// Called by `useSyncExternalStore` after commit, so never on the server. Starts
// the interval's clock for its first reader and stops it after its last.
function subscribeToClock(interval: number, onTick: () => void): () => void {
  let clock = clocks.get(interval);
  if (clock === undefined) {
    clock = startClock(interval);
    clocks.set(interval, clock);
  }

  const { listeners, stop } = clock;
  listeners.add(onTick);
  return () => {
    // `delete` reports whether `onTick` was still subscribed, so a second call
    // cannot stop a clock that a later reader has started for this interval.
    const wasSubscribed = listeners.delete(onTick);
    if (!wasSubscribed || listeners.size > 0) {
      return;
    }

    stop();
    clocks.delete(interval);
  };
}

// The server has a clock, but not the client's. It renders at one moment and
// the client hydrates at a later one, and the two machines' clocks need not
// agree, so any time rendered on the server is a guess the client may
// contradict. `undefined` says the time is not known yet.
const getServerSnapshot = (): undefined => undefined;

/**
 * Read the current time, updated every `interval` milliseconds, on the
 * interval's boundaries: on the second for `1000`, on the minute for `60_000`.
 *
 * The clock is state outside React, so this reads it the way the other
 * subscriptions read theirs, through `useSyncExternalStore`. Reading it during
 * render instead breaks React's purity rules (`react-hooks/purity` flags
 * `Date.now()` there), and `Date.now()` is one of the causes React's
 * hydration-mismatch warning lists. The value is `undefined` on the server and
 * during hydration, because the server cannot know what time it will be when
 * the client hydrates: render a placeholder, or something that does not depend
 * on the time, until it is a number.
 *
 * - **Floored to the interval.** `useNow(60_000)` at 12:05:42 returns 12:05:00.
 *   The value changes only on a boundary, and every reader of an interval sees
 *   the same one.
 * - **One clock per interval.** Readers of the same interval share one timer,
 *   so they update together, in one render.
 * - **On the boundary.** Ticks land on the wall clock's boundaries, not a whole
 *   interval after the first reader mounted, so a clock showing seconds never
 *   shows the previous second for most of one.
 * - **Catches up when shown.** Browsers throttle the timers of hidden pages;
 *   when the page becomes visible again, the clock ticks at once.
 * - **Stops with its last reader.** No timer runs for an interval that no
 *   mounted component reads.
 *
 * Boundaries are multiples of `interval` since the Unix epoch, so they follow
 * UTC: seconds and minutes match local time everywhere, but
 * `useNow(86_400_000)` ticks at midnight UTC, not local midnight.
 *
 * @param interval - how often the value updates, in milliseconds: a positive,
 * finite number. Changing it moves the component to that interval's clock.
 * @returns the current time in milliseconds since the Unix epoch, floored to a
 * multiple of `interval`, or `undefined` on the server and during hydration.
 * @throws {RangeError} if `interval` is not a positive, finite number.
 *
 * @example
 * ```tsx
 * const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
 *
 * function TimeAgo({ time }: { time: number }) {
 *   const now = useNow(60_000);
 *   return (
 *     <time dateTime={new Date(time).toISOString()}>
 *       {now === undefined
 *         ? null // unknown on the server and while hydrating
 *         : relative.format(Math.round((time - now) / 60_000), 'minute')}
 *     </time>
 *   );
 * }
 * ```
 */
export function useNow(interval: number): number | undefined {
  // Zero, a negative number, `NaN`, or `Infinity` has no boundaries to land
  // on: the value would be `NaN` or nonsense, and the timer would fire as fast
  // as the browser allows. That is a mistake at the call site, so fail loudly.
  if (!Number.isFinite(interval) || interval <= 0) {
    throw new RangeError(
      `useNow: interval must be a positive, finite number of milliseconds, not ${String(interval)}`,
    );
  }

  // Keyed on `interval`, like `useMediaQuery`'s `query`: a stable `subscribe`
  // keeps the component on its clock across renders, and a new interval moves
  // it to that interval's clock.
  const subscribe = useCallback(
    (onTick: () => void) => subscribeToClock(interval, onTick),
    [interval],
  );
  const getSnapshot = useCallback(() => readClock(interval), [interval]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
