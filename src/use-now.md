# `useNow`

> Read the current time, updated every `interval` milliseconds, on the
> interval's boundaries: on the second for `1000`, on the minute for
> `60_000`.

## Chosen implementation

```ts
const clocks = new Map<number, Clock>();

function readClock(interval: number): number {
  return Math.floor(Date.now() / interval) * interval;
}

function startClock(interval: number): Clock {
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(): void {
    timer = setTimeout(tick, interval - (Date.now() % interval));
  }
  function tick(): void {
    schedule();
    for (const listener of listeners) listener();
  }
  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
      clearTimeout(timer);
      tick();
    }
  }

  schedule();
  document.addEventListener('visibilitychange', onVisibilityChange);
  return {
    listeners,
    stop: () => {
      clearTimeout(timer);
      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange,
      );
    },
  };
}

function subscribeToClock(
  interval: number,
  onTick: () => void,
): () => void {
  let clock = clocks.get(interval);
  if (clock === undefined) {
    clock = startClock(interval);
    clocks.set(interval, clock);
  }
  const { listeners, stop } = clock;
  listeners.add(onTick);
  return () => {
    const wasSubscribed = listeners.delete(onTick);
    if (!wasSubscribed || listeners.size > 0) return;
    stop();
    clocks.delete(interval);
  };
}

const getServerSnapshot = (): undefined => undefined;

export function useNow(interval: number): number | undefined {
  if (!Number.isFinite(interval) || interval <= 0) {
    throw new RangeError(/* … */);
  }
  const subscribe = useCallback(
    (onTick: () => void) => subscribeToClock(interval, onTick),
    [interval],
  );
  const getSnapshot = useCallback(
    () => readClock(interval),
    [interval],
  );
  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

The package's thirteenth subscription, and the first whose store is
not a browser API but the clock itself. Every app reads the time
somewhere ("5 minutes ago," a countdown, a clock), and the usual ways
of doing it, `Date.now()` during render or state that an interval
refreshes, are the shape
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)
refuses: a client-only value read during render, which a server render
can only guess.

Why this one:

- **The clock is an external store.** React treats reading the time
  during render as impure. Its
  [purity reference](https://react.dev/reference/rules/components-and-hooks-must-be-pure)
  uses a `Clock` component as the example, because `new Date()`
  "changes its result every time it's called." The lint enforces part
  of it: `eslint-plugin-react-hooks` 7's `react-hooks/purity` rule
  lists `Date.now` and `Math.random` as impure and reports "Cannot
  call impure function during render" for a call in a hook's body or a
  `useMemo` (this package met it when the first draft of
  `useThrottledCallback` read `Date.now()`). It does not flag
  `new Date()`. A store is where React expects reads of outside state
  during render: `useSyncExternalStore` calls `getSnapshot` while
  rendering, under a contract (the same value until the store changes)
  that makes the read safe. The clock can meet that contract, which
  the next point is about.
- **Floored to the interval, and read on demand.** `getSnapshot`
  returns `Math.floor(Date.now() / interval) * interval`, the start of
  the current interval, which holds for the whole interval. That is
  the stability `useSyncExternalStore` requires. React's development
  build checks it by calling `getSnapshot` twice in a row and warning
  "The result of getSnapshot should be cached to avoid an infinite
  loop" when the two differ, which a raw `Date.now()` does whenever
  the calls straddle a millisecond. And because the value comes from
  the clock, not from a copy the timer keeps, it is right even when no
  clock is running: a component that mounts after a quiet spell reads
  the current interval, not the last one anybody ticked (alternative
  #2). The value's precision matches its update rate. Between ticks, a
  timestamp taken at the last tick is up to an interval old anyway;
  flooring makes that explicit and the same for every reader.
- **`undefined` on the server and during hydration.** The server has a
  clock, but it is not the client's. It renders at one moment and the
  client hydrates at a later one, so a clock on the second would
  mismatch on almost every hydration, and a clock on the minute
  whenever a minute turns over in between: an intermittent hydration
  error, the hardest kind to reproduce. The two machines' clocks need
  not agree, either. React's hydration-mismatch warning lists
  "Variable input such as `Date.now()`" among its causes, and
  react.dev's
  [`hydrateRoot` reference](https://react.dev/reference/react-dom/client/hydrateRoot)
  uses a timestamp as its example of content that is "unavoidably
  different between the server and the client." `undefined` makes that
  mismatch impossible instead of silenced.
  [`useIsHydrated`](./use-is-hydrated.md) returns a known `false` on
  the server; here the server's only answer would be its own time,
  which is a guess. See alternative #4.
- **One clock per interval.** A module-level map holds the running
  clocks, one per interval. A reader's `subscribe` adds its listener
  to the interval's clock, starting the clock if it is the first; the
  last reader's unsubscribe stops the clock and removes it from the
  map. A tick notifies every reader in one task, so React renders them
  all in one pass. Separate timers per component would fire in
  separate tasks a few milliseconds apart, each its own render, and
  could leave one component showing 12:00:01 while another still shows
  12:00:00. The map is the package's first module-level state shared
  between hook instances, and it keeps CONTRIBUTING's "no top-level
  side effects" rule: importing the module creates an empty map, and
  nothing runs until a component subscribes.
- **Ticks land on boundaries.** The timer is a chained `setTimeout`
  aimed at the next boundary (`interval - (Date.now() % interval)`
  away), not a `setInterval` started when the first reader mounted. An
  interval started at mount ticks a whole interval after mounting: a
  clock showing seconds that mounts at 12:00:00.900 shows 12:00:00
  until 12:00:01.900, the wrong second for nine-tenths of every
  second. Each tick re-aims at the next boundary, so a timer that
  fires late, or early, shifts only that tick. An early tick finds the
  floored value unchanged, so React skips the render, and the re-aimed
  timer fires on the boundary a moment later.
- **Catches up when the page is shown again.** Browsers throttle the
  timers of hidden pages. Per
  [Chrome 88's throttling rules](https://developer.chrome.com/blog/timer-throttling-in-chrome-88),
  Chrome checks the timers of a hidden, silent page once per second,
  and once the page has been hidden for five minutes, it wakes chained
  timers (a `setTimeout` called from a timer's own callback, as this
  clock's are) at most once per minute. The article does not say when
  a throttled timer runs after the page becomes visible again, so the
  clock does not depend on it: on `visibilitychange` to visible, it
  ticks at once and re-aims its timer. It keeps running while the page
  is hidden rather than pausing, so a component that acts on the time
  (ending a quiz when its countdown runs out) still acts, if late.
- **Throws on an interval it cannot honor.** The package's first
  `throw`. Zero, a negative number, `NaN`, or `Infinity` has no
  boundaries to land on. The floored value would be `NaN` or
  meaningless, and the timer's delay would be `NaN`, negative, or
  infinite, all of which a browser's `setTimeout` treats as zero, so
  the shared clock would fire as fast as the browser allows, for every
  reader of that interval. [`useInterval`](./use-interval.md) accepts
  any delay, because a short interval is a real request there; no such
  interval means anything for a clock. A `RangeError` thrown during
  render fails at the component that passed it.
- **A number, not a `Date`.** A primitive is `Object.is`-stable for
  free. A `Date` would need caching to keep one identity per interval,
  and since every reader of an interval would share it, one component
  calling `setHours` on it would change the time for all of them.
  `new Date(now)` gives a `Date` when one is needed. VueUse's and
  next-intl's `useNow` both return a `Date`.
- **No `useCountdown`.** Mantine, usehooks-ts, and @uidotdev/usehooks
  each ship one. With a clock, a countdown is arithmetic:
  `Math.max(0, deadline - now)`. It inherits the clock's server
  behavior and alignment, and a deadline on a whole second ends
  exactly on a tick of `useNow(1000)`.

## Alternatives considered

### 1. State refreshed by an interval

```ts
function useTime() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return time;
}
```

- React's own fix for the impure `Clock` in its purity reference, and
  the shape of next-intl's `useNow`, which seeds a `useState` with its
  provider's `now` (or else a `new Date()`) and runs a `setInterval`
  per call when given an `updateInterval`. It moves the updates out of
  render, but not the first read. React calls a `useState` initializer
  while rendering the component for the first time, and the
  [`useState` reference](https://react.dev/reference/react/useState)
  says an initializer "should be pure." On a server-rendered page, the
  server and the client each read their own clock, and hydration
  compares two different times.
- Each component also runs its own timer, started whenever it mounted,
  so readers tick at different moments and none of them on a boundary.
  Composing the same thing from this package's `useInterval` would
  have the same problems.

### 2. A timestamp the timer keeps

```ts
let now = Date.now(); // the shared timer sets `now` and notifies readers
const getSnapshot = () => now;
```

- Stable between ticks, as `useSyncExternalStore` requires, with one
  shared timer. But the value is only fresh while a clock runs. A
  component that mounts after every reader of its interval has
  unmounted would render the time of the last tick, possibly minutes
  old, until its subscription's first tick. Refreshing the copy from
  `getSnapshot` when no clock runs trades that for instability: two
  readers mounting in the same render could read two different
  milliseconds. Flooring makes the read itself stable, so there is no
  copy to keep.

### 3. A clock that ticks every frame

- VueUse's `useNow` updates its `Date` on every animation frame by
  default (its `scheduler` option swaps in another). In React, that is
  a render per frame for every reader, sixty or more times a second,
  to show something that changes once a second or once a minute.
  Animation belongs to `requestAnimationFrame` or CSS, outside React
  state.

### 4. The server's own time

```ts
const getServerSnapshot = () => readClock(interval);
```

- Puts a real time in the HTML, which is tempting for crawlers and the
  first paint. But it is the server's time at the moment of rendering,
  so the two renders differ whenever a boundary passes before the
  client hydrates (almost every time, on the second; now and then, on
  the minute) or the two clocks disagree. React's escape hatch for a
  timestamp, `suppressHydrationWarning`, silences the warning one
  element at a time, and the `hydrateRoot` reference warns that React
  "will not attempt to patch mismatched text content": the server's
  stale time would stay on screen until the next tick. To put a time
  in the HTML, render one that does not depend on when it renders,
  such as the event's own timestamp, formatted with a fixed locale and
  time zone.

### 5. A `null` interval that pauses, like `useInterval`'s

- `useInterval(fn, null)` stops calling `fn`. A clock cannot stop the
  same way: `getSnapshot` reads the clock, so a "paused" `useNow`
  would still show the current time whenever the component re-rendered
  for another reason, neither paused nor live. To stop the updates,
  stop reading the clock: render the ticking part as a child that
  unmounts once it is no longer needed.

## Gotchas

- **The value is the start of the interval.** `useNow(60_000)` reads
  12:05:00 from 12:05:00 until 12:06:00, so it runs up to one interval
  behind. A countdown to a deadline between boundaries reaches zero up
  to an interval late; pick an interval as fine as the display needs.
- **Long intervals follow UTC.** Boundaries are multiples of
  `interval` since the Unix epoch. Every time zone in use today is
  offset from UTC by a multiple of 15 minutes, so seconds, minutes,
  and quarter-hours line up with local time. Hours do not in India
  (UTC+5:30) or Nepal (UTC+5:45), and `useNow(86_400_000)` ticks at
  midnight UTC. For a "today" label, compute the local date from the
  value, and read it on a shorter interval, such as a minute.
- **Render something time-independent until it is a number.** The
  value is `undefined` on the server and during hydration. An ISO
  string from `toISOString()`, for a `<time dateTime>`, is the same on
  every machine; `toLocaleString()` is not, because it depends on each
  machine's locale and time zone. React's hydration warning lists that
  too ("Date formatting in a user's locale which doesn't match the
  server").
- **Not for animation.** Every tick renders every reader. For anything
  that moves, use `requestAnimationFrame` or CSS.
- **Hidden pages tick late.** The clock catches up the moment the page
  is shown, but code that acts on the time while the page is hidden
  runs only as often as the browser lets the timer fire.
- **A spurious development warning, in theory.** React's development
  build reads `getSnapshot` twice in a row and warns once if the two
  reads differ. If a boundary passes in the microseconds between them,
  it warns although the store is fine. Production builds do not check.
