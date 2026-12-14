---
'@goodnight-dev/react-hooks': patch
---

Fix `useRemovalFocus` dropping a removal when the row leaves while
some other element still holds focus, such as one confirmation dialog
shared by the whole list that is still playing its close animation.
The hook now waits for that element: if it leaves the page and takes
focus with it before focus moves anywhere else, focus moves to the row
that took the removed row's place, else the row before it, else
`fallback`. A move of focus, a later `removing` call, or unmounting
ends the wait, so a user who has moved on keeps their place.
