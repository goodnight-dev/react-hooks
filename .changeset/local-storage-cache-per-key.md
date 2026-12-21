---
'@goodnight-dev/react-hooks': patch
---

Fix `useLocalStorage` returning the previous key's `initialValue` when
`key` changes and neither key has anything stored, or both hold the
same corrupted text. An updater passed to `setValue` was given that
default too, and its result was saved under the new key. A value also
keeps its reference now while a transition to another key is pending,
so effects that depend on it no longer run again.
