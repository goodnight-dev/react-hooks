---
'@goodnight-dev/react-hooks': minor
---

Add `useHash`, a `useSyncExternalStore`-backed hook that reads the URL's
fragment identifier (`window.location.hash`) and stays in sync on the
`hashchange` event. Returns `string | undefined` — the raw fragment with its
leading `#` (or `''` when absent), and `undefined` on the server, where the
fragment is never sent so it is genuinely unknowable. Read-only by design (set
the fragment with a native `<a href="#…">` or `location.hash = …`); the fixed,
primitive-snapshot sibling of `useOnlineStatus` and `usePageVisibility`.
