---
'@goodnight-dev/react-hooks': minor
---

Add `usePrefersReducedMotion()`: whether the user has asked for less motion
(`prefers-reduced-motion`), live-updating as they change the setting. A thin
specialization of `useMediaQuery`, so it is `undefined` on the server and during
hydration, and known on the first render of anything that is not hydrating.
Treat `undefined` like `true`: start motion only on an explicit `false`
(`prefersReducedMotion === false`), so nobody who asked for less motion gets it
while the setting is still unknown.
