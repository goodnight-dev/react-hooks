---
'@goodnight-dev/react-hooks': minor
---

Add `useHydrated()` — whether the app has hydrated, for gating output only the
client can produce (such as dates in the reader's locale and time zone) without
a hydration mismatch. Returns `false` on the server and during the hydration
render, then `true`. Backed by `useSyncExternalStore`, so a client-only render,
or a component that mounts after hydration, gets `true` on its first render
instead of rendering a fallback first, as the common `useEffect` + `useState`
version does on every mount.
