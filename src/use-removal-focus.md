# `useRemovalFocus`

> Keep keyboard focus in a list when a row the user removed leaves it:
> focus moves to the same control on the row that takes its place.

## Chosen implementation

```ts
export function useRemovalFocus<Key>(
  keys: readonly Key[],
  fallback: RefObject<HTMLElement | null>,
): RemovalFocus<Key> {
  const targetsRef = useRef(new Map<Key, HTMLElement>());
  const keysRef = useRef(keys);
  const pendingRef = useRef<PendingRemoval<Key> | undefined>(
    undefined,
  );
  const stopWaitingRef = useRef<(() => void) | undefined>(undefined);

  useLayoutEffect(() => {
    const previous = keysRef.current;
    keysRef.current = keys;
    const pending = pendingRef.current;
    if (pending === undefined || keys.includes(pending.key)) {
      return;
    }
    pendingRef.current = undefined;
    const moveFocus = (): void => {
      const neighbor = findNeighbor(
        previous,
        keysRef.current,
        pending.key,
      );
      const element =
        (neighbor === undefined
          ? undefined
          : targetsRef.current.get(neighbor)) ?? fallback.current;
      element?.focus();
    };
    const holder = focusHolder();
    if (holder === undefined) {
      moveFocus();
    } else {
      stopWaitingRef.current = waitForHolderToLeave(
        holder,
        moveFocus,
      );
    }
  });

  useLayoutEffect(
    () => () => {
      stopWaitingRef.current?.();
    },
    [],
  );

  return useMemo(
    () => ({
      removing: (key) => {
        if (!keysRef.current.includes(key)) {
          return;
        }
        stopWaitingRef.current?.();
        pendingRef.current = { key };
      },
      target: (key) => (element) => {
        const targets = targetsRef.current;
        if (element !== null) {
          targets.set(key, element);
        }
        return () => {
          targets.delete(key);
        };
      },
    }),
    [],
  );
}
```

`findNeighbor` returns the first row after the removed one that is
still in the list, else the last one before it. `focusHolder` returns
the focused element, or `undefined` when nothing is focused, the body
is, or the focused element has left the page. `waitForHolderToLeave`
watches the element that held focus when a noted row left, and calls
back once that element leaves the page, unless focus moves first.

The problem is where focus goes when the element that has it leaves
the page. A row's remove button usually opens a confirmation dialog,
and the row leaves only after the request behind it succeeds and the
list is fetched again. By then the focused element, either the
dialog's button or the row's own button that the dialog returned focus
to, leaves with the row. The browser puts focus on the body, and the
next Tab starts again from the top of the page. Dialogs return focus
to the element that opened them, and that return does nothing once the
element is gone.

The list is the one part of the page that outlives its rows and knows
their order, so the hook belongs to the list:

- **An explicit note.** `removing(key)` records the removal the user
  confirmed. Nothing else counts: a row that leaves because another
  tab removed it, or because a refetch dropped it, does not move
  focus. A key that is not in the list is ignored, and a later note
  replaces an earlier one, so a list never chases two removals.
- **Checked after every commit.** The layout effect has no dependency
  array, because the cue is a key leaving `keys`, and a consumer
  usually builds `keys` fresh on every render (`items.map(...)`). A
  check on each commit is one `includes` while a note is pending and
  nothing otherwise.
- **The neighbor is found when the row leaves, not when it is noted.**
  The effect keeps the keys of the previous commit, where the noted
  row still stood, and looks for the first row after it that is still
  in the list, else the last one before it. Rows can come and go
  between the note and the removal (another removal lands, a page of
  results loads), so an index saved at the note could point one row
  off. Rows that left in the same commit as the noted one are skipped
  on either side.
- **Only when focus was lost.** The request can take a while, and the
  user may have moved on, into a search box, say. The effect moves
  focus only when nothing has it: `activeElement` is `null`, the body,
  or an element that has left the page. Browsers have differed on how
  soon they move focus off an element that leaves, so a detached
  `activeElement` counts as lost too.
- **Before paint.** A layout effect runs after React has applied the
  commit to the page and before the browser paints it, so no frame
  shows the list with nothing focused. A component's children commit
  before its own layout effects run, so the new rows' ref callbacks
  are attached by then.
- **Either order.** If the row leaves while its dialog is still
  closing, the dialog goes with it, and the dialog library's own
  return of focus, which some libraries schedule for after the
  unmount, finds its target gone and does nothing. If the dialog
  closes first, it returns focus to the row's button, which then
  leaves with the row, and the effect takes over from the body. The
  hook needs nothing from the dialog either way.
- **A dialog that outlives the row.** A list can share one
  confirmation dialog among its rows, outside them, so the row does
  not take the dialog with it. When the refetch is quicker than the
  dialog's exit animation, the row leaves while the closing dialog
  still holds focus, and only later does the dialog leave and take
  focus with it. In a browser that took about 85 ms against about 300
  ms. The effect cannot tell that dialog from a search box the user
  moved on to, so instead of moving focus it waits for the element
  that holds it. If that element leaves the page before focus moves
  anywhere else, focus moves on then, to the row that took the removed
  row's place among the rows left by then. A `focusin` anywhere, a
  later note, or unmounting ends the wait, so the search box keeps
  focus. The wait ends in a layout effect's cleanup on unmount, in the
  commit that removes the list, before the observer can report the
  list's own elements leaving. jsdom plays no exit animations, so
  tests stand in for the closing dialog with any focused element
  outside the list.
- **Refs only at commit.** `target(key)` builds a ref callback; React
  calls it while committing, never during render, so the hook reads
  and writes no ref during render. The callback returns a cleanup,
  which React 19 calls instead of calling the callback again with
  `null` when it detaches the element, so a `null` call, which only
  older React made, is ignored. Because `target(key)` returns a new
  callback on each render, React detaches and reattaches each row's
  element on every render of the list: one `delete` and one `set` per
  row, in that order. Caching a callback per key would avoid that, but
  only by writing to a ref during render.
- **Stable.** The returned object is memoized with no dependencies, so
  it keeps one identity for the component's lifetime and can sit in a
  dependency array.
- **Server rendering.** Nothing runs during render but `useRef` and
  `useMemo`, and React does not run layout effects on the server, so
  there is nothing to guard.

## Alternatives considered

### 1. Moving focus from the remove handler

Focus the next row's button when the user confirms, or when the
request succeeds. On confirm, the dialog is still open and keeps focus
inside itself, so a move out of it is undone. On success, the row is
usually still there, because the list has not been fetched again yet,
and the dialog's return of focus can still be on its way, taking focus
back to the row's button just before the row leaves. And a success
callback tied to a component that leaves with the row may never run:
TanStack Query, for one, skips the callbacks passed to `mutate` when
the component unmounts first.

### 2. Redirecting the dialog's return of focus

Dialog libraries let the caller choose where focus goes on close, such
as Radix's `onCloseAutoFocus`. A dialog in the row cannot tell whether
its row is about to leave: on a failed request, or on Cancel, the
row's button is exactly where focus should go back to. If the row
leaves first, the dialog leaves with it. A dialog shared by the list
would have to learn which row it removed and wait out the refetch.
Each dialog would also have to know its list's order to find a
neighbor, which only the list knows.

### 3. Watching for the focused element's removal

A `MutationObserver` on the list, or a `focusout` listener, could
notice the focused element leaving. Browsers have not agreed on firing
`blur` or `focusout` for an element that leaves the page, and a
`MutationObserver` sees every node that leaves, not the one that
mattered. Either way it would react to every departure, including the
ones the user did not ask for, and it would still need the list's
order to pick a neighbor.

The hook does use a `MutationObserver`, narrowly: only once a noted
row has left while some other element held focus, and only to see that
one element go, until it does or focus moves on. It does not rely on
`focusout` for that, for the reason above.

### 4. Tracking which row had focus

Record the row that had focus from `focusin`, and move focus when that
row leaves, with no call from the consumer. The row rarely has focus
when it leaves: the confirmation dialog took it. Safari does not focus
a button on a mouse click at all, so a mouse user's row may never have
had focus. A call that names the row works whatever focus did.

### 5. Always focusing the heading

One place to go, and no neighbors to find. Removing several rows in a
row then costs a trip back down the list each time, and a screen
reader user hears the heading rather than the row they will act on
next. The hook keeps the heading as the fallback, for when the list
empties.

### 6. A component library's list

Libraries that render a list themselves, from a collection model of
their own, can move focus inside their components when a row goes. A
list rendered from data with `map` gets nothing from them, and
adopting one to keep focus after a remove button is a much larger
change than one hook.

## Gotchas

- **Note the removal on confirm.** Call `removing(key)` when the user
  confirms, not in a callback that belongs to the row: by the time the
  request succeeds, the component holding that callback may have left
  with the row.
- **A fallback that stays.** `fallback` must be on the page when the
  list is empty. A heading that renders only while the list has rows
  leaves with the last one; point at the section's heading instead,
  and give it `tabIndex={-1}` so it can take focus.
- **One target per row.** The target is the element that takes focus
  for its row, usually the remove button, so the next removal is one
  keypress away. A row without one falls back to `fallback`.
- **Unique, stable keys.** Keys are compared as
  `Array.prototype.includes` compares them. A key reused for a
  different row reads as the same row.
