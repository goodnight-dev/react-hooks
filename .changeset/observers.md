---
'@goodnight-dev/react-hooks': minor
---

Add `useIntersectionObserver` and `useResizeObserver` — the package's first
element-scoped subscription hooks. Each returns `[ref, value]`: a callback ref
to attach to an element (`<div ref={ref}>`) plus the observed value — an
`IntersectionObserverEntry | undefined` for intersection, or an `ElementSize`
(`{ width, height }`, content box) `| undefined` for size. Both are backed by
`useSyncExternalStore` with the attached element tracked in state (so they
re-observe when it changes), and the value is `undefined` on the server and
until the first observation. Also exports the `ElementSize` type.
