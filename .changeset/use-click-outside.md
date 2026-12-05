---
'@goodnight-dev/react-hooks': minor
---

Add `useClickOutside(onClickOutside)`: calls `onClickOutside` when the user
presses anywhere outside the elements you spread its returned handler on,
usually a menu's trigger and panel. Inside means the React tree, so a press in a
portal rendered from the panel counts as inside. It listens for `pointerdown`,
and a touch waits for its tap, so scrolling the page never dismisses. It starts
listening one tick after it is enabled, so the press that opens a panel cannot
close it, and passing `undefined` disables it. Also exports the
`ClickOutsideHandlers` type.
