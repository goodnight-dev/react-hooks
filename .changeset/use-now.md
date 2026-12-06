---
'@goodnight-dev/react-hooks': minor
---

Add `useNow(interval)`: reads the current time through `useSyncExternalStore`,
floored to a multiple of `interval` and updated on each boundary (on the second
for `1000`, on the minute for `60_000`). It is `undefined` on the server and
during hydration, so a server-rendered time can never mismatch the client's.
Every reader of an interval shares one timer and updates in the same render, the
clock ticks at once when a hidden page is shown again, and an `interval` that is
not a positive, finite number throws a `RangeError`.
