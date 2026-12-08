---
'@goodnight-dev/react-hooks': patch
---

Internal only: the source now meets stricter lint and TypeScript
settings, with no change to any public API, type, or behavior. The
declaration files list union members and interface properties in
sorted order (`CopyStatus` reads `'copied' | 'error' | 'idle'`), and
they are now generated with isolated declarations.
