---
'@goodnight-dev/react-hooks': patch
---

Internal only: the source now meets eslint-plugin-unicorn's
recommended rules, with no change to any public API or behavior. The
hooks reach browser globals through `globalThis` where an API is not
specific to a window, and the type parameter of `DebouncedCallback`
and `ThrottledCallback` is now named `Arguments` (was `Args`) in the
declaration files.
