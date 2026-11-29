---
'@goodnight-dev/react-hooks': minor
---

Add `useDebouncedCallback` and `useDebouncedValue` — the package's first pure
utility hooks, alongside the existing `useSyncExternalStore` subscriptions.

`useDebouncedCallback(fn, delay)` returns a stable debounced function with a
`cancel()` method: it collapses a burst of calls into one trailing invocation
with the latest arguments, reads the newest `fn`/`delay` through refs synced in
an effect (concurrent-safe, no stale closures), and clears any pending call on
unmount. `useDebouncedValue(value, delay)` is a thin derivation over it —
immediate initial value, debounced updates. The README now groups the API into
subscription and utility families.
