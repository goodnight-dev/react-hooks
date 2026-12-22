# `useCloseRequest`

> Call a function when the user asks to close whatever is on top:
> Escape on a keyboard, the back gesture on Android.

## Chosen implementation

```ts
interface Watcher {
  readonly destroy: () => void;
}

// `CloseWatcher` is not in TypeScript's DOM library yet.
interface NativeCloseWatcher extends Watcher {
  readonly addEventListener: (
    type: 'close',
    listener: () => void,
  ) => void;
}

const escapeWatchers: (() => void)[] = [];
// The `keyCode` of a `keydown` that an IME processed.
const IME_KEY_CODE = 229;

function onKeyDown(event: KeyboardEvent): void {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === IME_KEY_CODE
  ) {
    return;
  }
  const close = escapeWatchers.pop();
  if (escapeWatchers.length === 0) {
    globalThis.removeEventListener('keydown', onKeyDown);
  }
  close?.();
}

function watchEscape(onClose: () => void): Watcher {
  const watcher = (): void => {
    onClose();
  };
  if (escapeWatchers.length === 0) {
    globalThis.addEventListener('keydown', onKeyDown);
  }
  escapeWatchers.push(watcher);
  return {
    destroy: () => {
      // remove `watcher` from the stack, and the listener with the last one
    },
  };
}

// A function is the most that can be checked of a constructor
// without calling it.
function isWatcherClass(
  value: unknown,
): value is new () => NativeCloseWatcher {
  return typeof value === 'function';
}

function watchCloseRequests(onClose: () => void): Watcher {
  const scope: object = globalThis;
  if (
    !('CloseWatcher' in scope) ||
    !isWatcherClass(scope.CloseWatcher)
  ) {
    return watchEscape(onClose);
  }
  const watcher = new scope.CloseWatcher();
  watcher.addEventListener('close', onClose);
  return watcher;
}

export function useCloseRequest(
  onCloseRequest: (() => void) | undefined,
): void {
  const callbackRef = useLatestRef(onCloseRequest);
  const isEnabled = onCloseRequest !== undefined;
  const [requests, countRequest] = useReducer(
    (count: number) => count + 1,
    0,
  );

  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    const watcher = watchCloseRequests(() => {
      countRequest();
      callbackRef.current?.();
    });
    return () => {
      watcher.destroy();
    };
  }, [isEnabled, requests, callbackRef]);
}
```

The package's fourth interaction hook, and the keyboard half of
[`useClickOutside`](./use-click-outside.md), whose docs have always
told readers to pair it with an Escape handler. Like
`useClickOutside`, it reads nothing during render and listens in an
effect. Unlike it, there is nothing to spread: a close request belongs
to the page, not to an element, so the hook takes a callback and
returns nothing. The README's description of the Interactions family
now covers that third shape.

Every menu, popover, and dialog closes on Escape, and the usual
one-liner, `onKeyDown={(e) => e.key === 'Escape' && close()}` on the
panel, gets three things wrong: it needs focus inside the panel, it
closes every nested panel that sees the event, and it closes the panel
when Escape only meant to cancel a half-typed word in an input method.
The platform now has an API for exactly this job, `CloseWatcher`,
which handles all three and more.

Why this one:

- **Built on the platform's close request.** The HTML Standard's close
  request means "the user wishes to close something that is currently
  being shown on the screen." Its examples are the Esc key on desktop,
  the back button or gesture on Android, an assistive technology's
  dismiss gesture (VoiceOver's two-finger scrub), and a game
  controller's back button. `new CloseWatcher()` lets a page take
  part, and native elements already do: the spec's show-popover steps
  set an auto popover's "close watcher to the result of establishing a
  close watcher," and
  [MDN's `CloseWatcher` page](https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher)
  names a modal dialog or a popover as watchers too. So a panel built
  on this hook closes on Android's back gesture the way a native
  dialog does, and takes its place in the same order: a native popover
  opened over the panel takes the Escape first. Chromium shipped
  `CloseWatcher` in version 126 and Firefox in 149; in MDN's
  compatibility data, Safari's comes in 27.3, which is in beta while
  27.2 is current. Hence the fallback. React Spectrum has an
  [open pull request](https://github.com/adobe/react-spectrum/pull/9818)
  (since March 2026) that does the same for its `useOverlay`; Radix,
  Headless UI, Floating UI, and Mantine all listen for Escape
  themselves.
- **A fallback that follows the platform's rules.** Without
  `CloseWatcher`, the hook keeps its own stack of watchers and listens
  for Escape, and every choice in it copies the spec:
  - **Newest first.** A request goes to the newest watcher, and the
    spec's close steps destroy a watcher before running its close
    action, so the next request goes to the one below. The fallback
    pops the newest before calling it.
  - **A canceled Escape is not a request.** On platforms where Esc is
    the close request, the spec fires `keydown` first, and "if the web
    developer cancels the event by calling `preventDefault()`, then
    nothing further happens." So the fallback listens on `window` in
    the bubble phase, after every element's handlers and React's root
    listener, and skips an Escape that one of them canceled. An input
    that clears its text on the first Escape calls `preventDefault()`
    and keeps the panel open, in both paths.
  - **It never cancels the Escape itself,** because the platform does
    not. Radix's `DismissableLayer` calls `preventDefault()` on the
    Escape it handles. Per the spec, a browser with close watchers
    then sends no close request at all, so a native popover open over
    the layer would stay open while the layer under it closed.
  - **Not an Escape that belongs to an IME composition.** Pressing
    Escape while an input method is composing cancels the composition,
    and should not also close the panel. The fallback uses
    [MDN's check](https://developer.mozilla.org/en-US/docs/Web/API/Element/keydown_event),
    `isComposing` or a `keyCode` of 229, the value of a `keydown` the
    IME processed, because `isComposing` can be false on one. Floating
    UI tracks `compositionstart` and `compositionend` instead, with a
    short timeout after `compositionend` because, per its source,
    Safari fires `compositionend` before `keydown`. Radix, Headless
    UI, and Mantine have no check. With `CloseWatcher`, the browser
    decides.
  - **One listener for all of them,** added with the first watcher and
    removed with the last, the way [`useNow`](./use-now.md) shares one
    timer per interval. The stack is module-level state, and importing
    the module creates only an empty array.
- **Page-wide, not tied to focus.** A close request does not depend on
  where focus is, so it reaches a panel that never takes focus, such
  as a hover card. Mantine's `Popover` handles Escape in an
  `onKeyDownCapture` on its dropdown, so focus has to be inside the
  dropdown (alternative #1).
- **A request re-arms the hook.** A request destroys the watcher it
  closes, so a hook still enabled afterward needs a new one. Each
  request bumps a count in state, and the effect depends on it: after
  the commit that follows a request, an enabled hook watches again,
  and a hook the callback disabled stays off. A callback that leaves
  the panel open is called again on the next request (within the
  platform's limits; see Gotchas).
- **`undefined` disables it, and a disabled hook holds no place in the
  order.** `useCloseRequest(open ? close : undefined)`, the same
  convention as `useClickOutside`. Enabling starts a watcher, which
  goes on top.
- **A new callback keeps the hook's place.** The callback is read
  through the internal [`useLatestRef`](./use-latest-ref.md), and the
  effect depends on whether the hook is enabled, not on the callback.
  An inline closure therefore does not start a new watcher on every
  render, which would move the hook to the top of the order whenever
  its component re-rendered; run against that variant, the order test
  fails. React's `useEffectEvent` would do the same job, but it
  arrived in React 19.2 and this package supports 19.0 and up.

## Alternatives considered

### 1. `onKeyDown` on the panel

```tsx
<div onKeyDown={(event) => event.key === 'Escape' && close()}>…</div>
```

- Mantine's `Popover` works this way (as an `onKeyDownCapture` on the
  dropdown). It is simple and needs no global state, but it only hears
  Escape while focus is inside the panel, and React delivers the event
  to every panel up the component tree, so a menu portaled out of a
  popover closes along with the popover unless one of them stops the
  event. It has no part in the platform's order either.

### 2. A document listener with a shared stack

- Radix's `DismissableLayer` and Headless UI's `useEscape` both listen
  on the page and keep a stack, so only the top layer closes. Radix
  registers a capture-phase `keydown` listener on the document for the
  highest layer only, and cancels the Escape it handles. Headless UI
  listens on the window, checks that its layer is on top, and skips an
  Escape that was already canceled. The fallback is this design,
  closest to Headless UI's. Used alone, it misses Android's back
  gesture and cannot see native dialogs and popovers, so one Escape
  can close a native popover and the panel under it.

### 3. Floating UI's tree

- Floating UI's `useDismiss` listens on the document and on its
  reference and floating elements, and orders nested elements through
  its `FloatingTree`: by default the innermost open element closes and
  stops the event, unless the `bubbles` option says otherwise. That
  works inside Floating UI, where every floating element registers in
  a tree. This hook has no provider and no tree; the order it needs is
  the order in which panels open, which the stack, and the platform's
  own, already keep.

### 4. `CloseWatcher` alone

- The smallest version, and the right one once every browser has it.
  Today Safari's current release has none, and there Escape would do
  nothing.

### 5. A capture-phase listener

- A capture-phase listener on the document hears Escape before
  anything else, even when a handler stops propagation, which is why
  Radix uses one. But it runs before the handlers that might cancel
  the Escape (the input clearing its text), so it cannot respect them,
  and the platform's order is the reverse: every `keydown` handler
  first, then the close request if nothing canceled it. Run against a
  capture-phase variant, the canceled-Escape test fails.

## Gotchas

- **Cancel the Escape to keep a panel open; do not just stop it.** The
  browser checks only whether the `keydown` was canceled, so
  `stopPropagation()` does not keep the panel open where
  `CloseWatcher` exists. In the fallback it does, because the listener
  is on `window` and never hears the event. Call `preventDefault()`,
  which works in both.
- **Nested panels that open in one render close in the wrong order.**
  React runs a child's effects before its parent's, so if a dialog and
  a menu inside it open in the same commit, the menu's watcher starts
  first and the dialog takes the first Escape. Panels that open one at
  a time, as a user opens them, are ordered correctly.
- **Panels opened without a user gesture can close together.** With
  `CloseWatcher`, a watcher created without user activation can join
  the newest group, and one request closes a whole group. The spec
  does this so that a page cannot trap the back button. Two panels
  opened on page load, say, can close on one Escape. The fallback
  closes them one at a time.
- **Ignoring requests has a limit.** A keypress of Escape does not
  count as user activation, so when the callback leaves the panel
  open, the watcher the hook starts next is created without
  activation, and after enough ignored requests it joins the group
  below: one request then closes this panel and the one under it. To
  keep a panel open through an Escape, cancel the `keydown` instead.
- **The back gesture closes before it navigates.** On Android, a back
  gesture while a panel is open closes the panel, and the next one
  navigates. That is the platform's intent, and what native dialogs
  do.
- **Fullscreen comes first.** While the document is in fullscreen, a
  close request leaves fullscreen and goes no further, so the first
  Escape leaves fullscreen and the second closes the panel.
