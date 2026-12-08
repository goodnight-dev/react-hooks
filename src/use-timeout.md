# `useTimeout`

> Run a callback once after a delay, with a dynamic delay that can
> cancel it.

## Chosen implementation

```ts
export function useTimeout(
  callback: () => void,
  delay: number | null,
): void {
  const callbackRef = useLatestRef(callback);

  useEffect(() => {
    if (delay === null) return;
    const id = setTimeout(() => callbackRef.current(), delay);
    return () => clearTimeout(id);
  }, [delay, callbackRef]);
}
```

The one-shot sibling of [`useInterval`](./use-interval.md): identical
structure, `setTimeout` instead of `setInterval`. All the reasoning
lives in that doc — the latest-ref (the shared
[`useLatestRef`](./use-latest-ref.md)) synced in an effect (so a
changing `callback` neither restarts the countdown nor goes stale),
`delay` as a dependency rather than a ref (so a new `delay` restarts
it), `number | null` where `null` cancels, and the `void` return of a
side-effect hook. Only the differences are worth restating here:

- **It fires once, not repeatedly.** `setTimeout` schedules a single
  call; there is no recurrence to pause, only a pending call to
  cancel.
- **`null` cancels a pending timeout.** Setting `delay` to `null` on a
  later render clears a timeout that has not fired yet — the idiomatic
  way to call off a scheduled action (dismiss early, abort a deferred
  fetch) without a separate cancel handle.
- **A new `delay` restarts the countdown from zero.** Because `delay`
  is the effect's only dependency, changing it clears the in-flight
  timeout and starts a fresh one — so a timeout driven by a changing
  `delay` is continually deferred, not fired on the original schedule.

## Alternatives considered

The same four alternatives weighed for
[`useInterval`](./use-interval.md#alternatives-considered) apply
unchanged — a `callback` dependency (restarts every render or goes
stale), a separate `enabled` flag (duplicates what `null` encodes), a
returned clear/reset handle (unnecessary — `null` already cancels),
and reading `delay` from a ref (wrong here, since a `delay` change
_should_ restart the countdown). See that doc for the full treatment
rather than repeating it.

The one timeout-specific temptation is **building `useTimeout` on top
of `useInterval`** (a self-clearing interval that stops after one
tick). Rejected: it is more machinery than a bare `setTimeout`, and
`setTimeout` already expresses "once" directly. The two hooks share a
_pattern_, not an implementation — the same call
[`useDebouncedValue`](./use-debounced-value.md) makes by composing
`useDebouncedCallback`, but here the shared pattern is small enough
that each hook owning its five lines is clearer than one deriving from
the other.

## Gotchas

- **`callback` is intentionally not a dependency.** Changing it does
  not restart the countdown; the ref picks up the new closure, and the
  pending timeout fires the latest one.
- **Changing `delay` restarts the countdown from zero.** A timeout
  whose `delay` keeps changing never fires — each change defers it.
  Prefer a stable `delay`.
- **`null` cancels; it does not fire early.** Setting `delay` to
  `null` drops the pending call entirely rather than flushing it.
