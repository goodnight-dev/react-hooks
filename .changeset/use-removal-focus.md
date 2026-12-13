---
'@goodnight-dev/react-hooks': minor
---

Add `useRemovalFocus(keys, fallback)`: keeps keyboard focus in a list
when a row the user removed leaves it. Call `removing(key)` when the
user confirms a removal, and give each row's remove button
`ref={target(key)}`. Once that key has left `keys`, focus moves to the
same control on the next row still in the list, else on the row before
it, else to `fallback`'s element, such as the list's heading, when the
list is empty. It moves focus only if focus was lost, so a user who
has moved on keeps their place, and it works whether the row leaves
before or after its confirmation dialog returns focus. The returned
object keeps one identity for the component's lifetime.
