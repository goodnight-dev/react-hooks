---
'@goodnight-dev/react-hooks': minor
---

Add `useHoverPrefetch(prefetch, delay?)` — warm a destination before the user
commits to it. Returns stable `onMouseEnter` / `onMouseLeave` / `onFocus` /
`onBlur` handlers to spread onto a link or card: once hover or keyboard focus
has rested for `delay` ms (default `100`), `prefetch` runs; leaving or blurring
first cancels it. Built on `useDebouncedCallback`. Skips the prefetch when the
browser reports `Save-Data`, treats an `undefined` prefetch as disabled, and
fires on every settled intent (deduplication is left to the caller's cache).
Also exports the `HoverPrefetchHandlers` type.
