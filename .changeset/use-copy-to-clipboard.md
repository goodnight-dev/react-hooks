---
'@goodnight-dev/react-hooks': minor
---

Add `useCopyToClipboard(options?)`: returns `[status, copy]`. `copy(text)`
writes `text` with the async Clipboard API and resolves to whether it worked,
without ever rejecting. `status` is `'idle'`, `'copied'`, or `'error'` for the
latest copy, so a slow failure from an earlier copy cannot overwrite a later
success. `resetAfter` returns the status to `'idle'` that many milliseconds
after each copy. There is no `execCommand` fallback: on a page that is not a
secure context, every copy reports `'error'`. Also exports the `CopyStatus` and
`CopyToClipboardOptions` types.
