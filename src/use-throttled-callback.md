# `useThrottledCallback`

> Run a callback at most once per interval — immediately on the
> leading edge, then once more at the end of the window with the
> latest arguments.

## Chosen implementation

```ts
return useMemo<ThrottledCallback<Arguments>>(() => {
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
      callbackRef.current(...callArguments); // leading edge
      openWindow();
    } else {
      lastArgumentsRef.current = callArguments; // coalesce into the trailing call
    }
  }

  throttled.cancel = (): void => {
    /* clear the timer, forget pending args */
  };

  return throttled;
}, [callbackRef, delayRef]);
```

The rate-limiting sibling of
[`useDebouncedCallback`](./use-debounced-callback.md). It shares that
hook's spine — a stable identity from `useMemo` over stable refs, the
`callback`/`delay` read through refs from the shared
[`useLatestRef`](./use-latest-ref.md), synced in an effect
(concurrent-safe, never stale), a `cancel()` method, cleanup on
unmount — so that reasoning is not repeated here. Debounce and
throttle differ only in _when_ they fire: debounce waits for a burst
to stop and fires once; throttle fires steadily across the burst,
capped to one call per window.

Why this one:

- **Leading _and_ trailing edge.** The first call in a window runs
  immediately, so the UI reacts without lag; calls during the window
  collapse into a single trailing call at its close, carrying the most
  recent arguments, so the _final_ event is never dropped. For the
  canonical uses — a scroll or resize handler — both matter: you want
  the immediate response and the settled end state. Leading-only or
  trailing-only each throw one of those away (alternatives #1, #2).
- **A timer _is_ the window; no timestamps.**
  `timerRef.current !== null` means "a cooldown window is open," so
  the hook needs no `Date.now()` arithmetic to decide whether to fire.
  Besides being simpler, this sidesteps reading an impure clock inside
  the hook body — which the timestamp formulation does, and which
  `eslint-plugin-react-hooks`' purity rule (rightly) flags, since a
  function created during render should not call `Date.now()` even if
  it only runs later. The timer-as-flag model is both cleaner and
  lint-honest. See alternative #3.
- **Trailing call reopens the window.** When the trailing call fires
  it counts as an invocation, so it starts a fresh cooldown rather
  than letting the next call fire immediately — matching the "at most
  once per `delay`" contract across the boundary, the same behavior
  `lodash.throttle` has.
- **A `ThrottledCallback<Arguments>` type, parallel to
  `DebouncedCallback<Arguments>`.** The two are structurally identical
  (a callable with a `readonly cancel`), but named for their hook.
  They are kept as separate names rather than one shared type because
  `DebouncedCallback` is already public; unifying them into a neutral
  `CancelableCallback` would be a breaking rename, better left to a
  deliberate future pass than smuggled in here. See alternative #5.

## Alternatives considered

### 1. Leading edge only

```ts
if (timerRef.current === null) {
  callbackRef.current(...args);
  timerRef.current = setTimeout(
    () => (timerRef.current = null),
    delay,
  );
}
// calls during the window are dropped entirely
```

- Simpler, and fine when only the _first_ event matters. Rejected as
  the default because it silently drops the last event of a burst — on
  a scroll handler, the component never sees the final position, which
  is usually the one that matters most. The trailing call is what
  makes a throttled scroll/resize correct.

### 2. Trailing edge only

- Fire only at the end of each window, never on the leading edge. This
  is close to [`useDebouncedCallback`](./use-debounced-callback.md)
  with a maximum wait, and loses the immediate first response that
  distinguishes throttle from debounce. If "wait for the burst to
  settle" is what you want, that is debounce; reach for it directly.

### 3. A timestamp-based implementation (`Date.now()` + remaining time)

```ts
const remaining = delay - (Date.now() - lastRun);
if (remaining <= 0) run(args);
else scheduleTrailing(remaining);
```

- The textbook throttle, and what most hand-rolled versions do.
  Rejected for two reasons: it reads `Date.now()` from a function
  created during render, which the React purity lint flags (correctly
  — a render-phase closure shouldn't depend on a wall clock), and it
  is simply more moving parts than the timer-as-flag model, which
  expresses the same leading+trailing behavior with one timer and no
  arithmetic.

### 4. `{ leading, trailing }` options (lodash-style)

- `lodash.throttle` lets you switch either edge off. A real feature,
  but configurable edges are a larger API to design, type, and
  document for a need no consumer here has; the leading+trailing
  default covers the common case. Same minimal-surface call as
  [`useDebouncedCallback`](./use-debounced-callback.md) declining a
  configurable edge — add it if a concrete need appears.

### 5. `lodash.throttle` wrapped in a hook

- Battle-tested, but adds a runtime dependency to a zero-dependency
  package, and like `lodash.debounce` it is not React-aware — wrapping
  it still needs the latest-`ref` sync and the unmount cleanup, so
  most of this hook would remain. The throttle core is small enough to
  own.

## Gotchas

- **The leading call fires synchronously, during the triggering
  event.** Unlike debounce, the first call is not deferred — so
  throttling an event whose handler must _not_ run during the event
  itself is the wrong tool.
- **The trailing call uses the most recent arguments, not every
  intervening one.** Throttle is lossy by design: intermediate calls
  within a window are discarded except for their final arguments. If
  you need every call, do not throttle.
- **A changed `delay` applies to the next window.** `delay` is read
  when a window opens (via its ref), so a delay change does not
  reschedule a window already in flight — the same contract as
  [`useDebouncedCallback`](./use-debounced-callback.md).
- **This throttles an _action_.** There is no `useThrottledValue`; to
  throttle a changing value, throttle the setter, or reach for
  [`useDebouncedValue`](./use-debounced-value.md) if "settle after it
  stops" fits better than "sample while it changes."
