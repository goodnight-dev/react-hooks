---
'@goodnight-dev/react-hooks': minor
---

Add `useWindowScroll`, a `useSyncExternalStore`-backed hook that reads the
window's scroll offset (`window.scrollX` / `scrollY`) as `{ x, y }` and stays in
sync on a passive `scroll` listener. Each field is `number | undefined` —
`undefined` on the server and until the client's first read — so a server render
never guesses an offset. The scroll sibling of `useWindowSize`, and the second
hook to memoize its compound snapshot with a per-instance cache so the returned
object's identity only changes when the position does.
