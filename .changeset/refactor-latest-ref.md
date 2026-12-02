---
'@goodnight-dev/react-hooks': patch
---

Refactor the timing utilities (`useDebouncedCallback`, `useThrottledCallback`,
`useInterval`, `useTimeout`) onto a shared internal `useLatestRef` primitive,
collapsing the `useRef` + sync-effect pair each one hand-rolled. Internal only —
no change to any public API, type, or behavior, and the existing hook tests pass
unchanged. `useLatestRef` is intentionally **not** exported; see
use-latest-ref.md for why a public latest-ref (or `useEventCallback`) was
declined.
