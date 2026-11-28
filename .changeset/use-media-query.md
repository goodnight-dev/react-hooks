---
'@goodnight-dev/react-hooks': minor
---

Add `useMediaQuery`, a `useSyncExternalStore`-backed hook that reads whether a
CSS media query matches (`window.matchMedia(query).matches`) and stays in sync
on the query's `change` event. Returns `boolean | undefined` — `undefined` on
the server and until the client's first read — so a server render never guesses
a match. It is the general form of a `matchMedia` subscription (breakpoints,
`prefers-reduced-motion`, pointer/hover capability, `print`, …).

Internally, `useTheme` is now a thin specialization of `useMediaQuery` over
`'(prefers-color-scheme: dark)'`, dropping its own
`subscribe`/`getSnapshot`/`getServerSnapshot`. No change to `useTheme`'s public
API or behavior.
