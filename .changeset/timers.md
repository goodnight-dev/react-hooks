---
'@goodnight-dev/react-hooks': minor
---

Add `useInterval` and `useTimeout` — declarative `setInterval` / `setTimeout`
timing utilities. Each takes a callback and a `delay`, where
`delay: number | null` pauses the interval or cancels the timeout when `null`.
The callback is read through a ref synced in an effect, so a changing callback
never restarts the timer or goes stale, and only a `delay` change restarts it —
the same concurrent-safe latest-ref discipline as `useDebouncedCallback`. Pure
utilities: no external store, SSR-safe.
