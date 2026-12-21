---
'@goodnight-dev/react-hooks': patch
---

`useIntersectionObserver` takes its options through a default
parameter, as `useCopyToClipboard` does, so untyped code that passes
`null` now gets a `TypeError`. Omit the argument, or pass `undefined`,
for the defaults. The rest is internal: the source meets newer lint
rules, with no change to any type or to any call the types allow.
