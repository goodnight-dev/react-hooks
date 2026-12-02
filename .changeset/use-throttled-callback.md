---
'@goodnight-dev/react-hooks': minor
---

Add `useThrottledCallback`, the rate-limiting sibling of `useDebouncedCallback`:
a stable throttled function (with `cancel()`) that runs `callback` at most once
per `delay` ms — immediately on the leading edge, then once more at the window's
end with the latest arguments (leading + trailing). The `callback` is read
through a ref synced in an effect (concurrent-safe, no stale closures), and a
non-null timer doubles as the "cooldown open" flag, so the hook needs no
timestamps. Pure utility: no external store, SSR-safe.
