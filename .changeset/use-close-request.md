---
'@goodnight-dev/react-hooks': minor
---

Add `useCloseRequest(onCloseRequest)`: calls `onCloseRequest` when the user asks
to close whatever is on top, with Escape on a keyboard or the back gesture on
Android. It uses the browser's `CloseWatcher` where there is one, sharing the
browser's order with native modal dialogs and popovers, and listens for Escape
itself elsewhere. Each request goes to the most recently enabled hook, so one
Escape closes a menu inside a dialog and leaves the dialog open. An Escape that
another handler canceled is not a request, and without `CloseWatcher`, neither
is one that belongs to an IME composition. `undefined` disables it. Pairs with
`useClickOutside`.
