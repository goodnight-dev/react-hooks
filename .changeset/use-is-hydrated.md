---
'@goodnight-dev/react-hooks': minor
---

**Breaking:** `useHydrated` is renamed `useIsHydrated`, and its
subpath export `@goodnight-dev/react-hooks/useHydrated` is now
`@goodnight-dev/react-hooks/useIsHydrated`. Its behavior is unchanged;
update the import and the call. The new name puts the hook's boolean
as a question, with an `is` prefix, the way React names its own
(`isPending`).
