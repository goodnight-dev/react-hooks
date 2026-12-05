---
'@goodnight-dev/react-hooks': patch
---

Fix `useDebouncedValue` for function values. A function passed as `value` was
called as `useState`'s lazy initializer on the first render, and the next one
was called as a state updater when the debounce settled, so the hook returned
the function's result instead of the function. Both writes now wrap the value,
so a function is returned as-is and never called.
