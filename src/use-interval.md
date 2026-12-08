# `useInterval`

> Run a callback on a fixed interval, with a dynamic delay that can
> pause it.

## Chosen implementation

```ts
export function useInterval(
  callback: () => void,
  delay: number | null,
): void {
  const callbackRef = useLatestRef(callback);

  useEffect(() => {
    if (delay === null) return;
    const id = setInterval(() => callbackRef.current(), delay);
    return () => clearInterval(id);
  }, [delay, callbackRef]);
}
```

A declarative `setInterval`, and the shape Dan Abramov settled on in
[_Making setInterval Declarative with React Hooks_](https://overreacted.io/making-setinterval-declarative-with-react-hooks/).
Like the debounce utilities it is a pure timing helper — no external
store, so no `useSyncExternalStore`, and SSR-safe because nothing is
scheduled on the server.

Why this one:

- **The `callback` lives in a ref (the shared
  [`useLatestRef`](./use-latest-ref.md)), so a `delay` change is what
  restarts the interval.** This is the crux. A naive
  `useEffect(() => setInterval(callback, delay), [callback, delay])`
  tears down and recreates the interval on _every_ render, because
  `callback` is a fresh closure each time — so the timer never
  actually reaches its period under a re-rendering parent. Dropping
  `callback` from the deps instead makes it go stale. A latest-ref
  gives both: `useLatestRef` keeps `callbackRef.current` current
  (synced after commit, never during render — concurrent-safe, the
  same discipline as
  [`useDebouncedCallback`](./use-debounced-callback.md)), so the
  effect restarts only for `delay`. `callbackRef` is listed in the
  dependency array too — the lint cannot tell a custom-hook ref is
  stable — but its identity never changes, so it never triggers a
  restart.
- **`delay: number | null`, where `null` pauses.** One parameter
  carries both the period _and_ whether the interval runs, mirroring
  the underlying reality — "no interval" is just not scheduling one. A
  consumer gates it inline (`running ? 1000 : null`) with no second
  "enabled" flag to keep in sync. See alternative #2.
- **`delay` is a dependency, not a ref — the deliberate opposite of
  `useDebouncedCallback`.** There, `delay` is held in a ref so the
  returned function keeps a stable identity. Here you _want_ a `delay`
  change to restart the interval with the new period, so it belongs in
  the effect's dependency array. Same latest-ref tool, opposite choice
  for `delay`, because the hooks want opposite things from a delay
  change. See alternative #4.
- **Returns `void`.** This is a side-effect hook (it schedules work),
  not a value hook — there is nothing meaningful to return, and
  inventing a handle would be surface with no use (alternative #3).

## Alternatives considered

### 1. `useEffect` with `callback` in the dependency array

```ts
useEffect(() => {
  const id = setInterval(callback, delay);
  return () => clearInterval(id);
}, [callback, delay]);
```

- The obvious version, and subtly broken: `callback` is almost always
  a new closure each render, so the interval is cleared and recreated
  on every render — its elapsed time resets constantly and a
  frequently-rendering parent can keep it from ever firing. Removing
  `callback` from the deps trades that for a stale closure. The ref is
  what resolves the dilemma; it is the whole reason this hook exists
  rather than an inline `setInterval`.

### 2. A separate `enabled` / `paused` boolean instead of `null`

```ts
useInterval(fn, 1000, isRunning); // third "enabled" argument
```

- Works, but adds a parameter that duplicates information `delay` can
  already carry, and invites the bug where `enabled` and `delay`
  disagree. `number | null` keeps a single source of truth — a number
  runs, `null` does not — and reads cleanly at the call site. Rejected
  the extra flag.

### 3. Returning a handle to clear/reset the interval

- Some versions return `{ clear, reset }`. Rejected as unnecessary:
  setting `delay` to `null` already clears it declaratively, and
  "reset" is just a `delay` change (or toggling through `null`). A
  scalar `void` return keeps the hook to one job.

### 4. Reading `delay` from a ref too (as `useDebouncedCallback` does)

- `useDebouncedCallback` keeps `delay` in a ref precisely so its
  returned function identity never changes. Doing that here would be
  wrong: an interval _should_ adopt a new period when `delay` changes,
  which only happens if `delay` is a real dependency. The two hooks
  share the latest-ref technique but place `delay` on opposite sides
  of it, by design.

## Gotchas

- **`callback` is intentionally not a dependency.** Changing it does
  _not_ restart the interval (the ref picks up the new closure in
  place). This is the point of the hook, not a missed dependency — the
  `eslint-plugin-react-hooks` lint stays satisfied because the effect
  only closes over `delay`.
- **Changing `delay` restarts the interval.** The old timer is cleared
  and a new one starts, so the phase resets — a tick is measured from
  the change, not from the original mount. Prefer a stable `delay` (or
  expect the reset).
- **`null` pauses; it does not fire a final tick.** While `delay` is
  `null` the callback never runs; it resumes only when a number
  returns.
