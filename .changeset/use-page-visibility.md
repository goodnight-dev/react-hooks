---
'@goodnight-dev/react-hooks': minor
---

Add `usePageVisibility`, a `useSyncExternalStore`-backed hook that reads whether
the page is currently visible (`document.visibilityState === 'visible'`) and
stays in sync on the Page Visibility API's `visibilitychange` event. Returns
`boolean | undefined` — `undefined` on the server and until the client's first
read — so a server render never guesses the focus of a tab it cannot see. Use it
to pause off-screen work (polling, video, animation loops) and resume it on
return. A near-twin of `useOnlineStatus`: one piece of ambient browser state,
one event, a primitive snapshot.
