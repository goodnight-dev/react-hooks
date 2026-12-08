# `useClickOutside`

> Call a function when the user presses anywhere outside a set of
> elements: the "dismiss on click outside" behind menus, popovers, and
> dropdowns.

## Chosen implementation

```ts
export function useClickOutside(
  onClickOutside: ((event: PointerEvent) => void) | undefined,
): ClickOutsideHandlers {
  const callbackRef = useLatestRef(onClickOutside);
  const insidePressRef = useRef<Event | null>(null);
  const isEnabled = onClickOutside !== undefined;

  useEffect(() => {
    if (!isEnabled) return;
    let pendingTouch: PointerEvent | undefined;

    const onPointerDown = (event: PointerEvent): void => {
      pendingTouch = undefined;
      if (event === insidePressRef.current) return;
      if (event.pointerType === 'touch') {
        pendingTouch = event;
        return;
      }
      callbackRef.current?.(event);
    };
    const onClick = (): void => {
      const press = pendingTouch;
      pendingTouch = undefined;
      if (press !== undefined) callbackRef.current?.(press);
    };
    const onPointerCancel = (): void => {
      pendingTouch = undefined;
    };

    const timer = setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown);
      document.addEventListener('click', onClick, { capture: true });
      document.addEventListener('pointercancel', onPointerCancel, {
        capture: true,
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      // ...and remove all three listeners
    };
  }, [isEnabled, callbackRef]);

  return useMemo<ClickOutsideHandlers>(
    () => ({
      onPointerDownCapture: (event) => {
        insidePressRef.current = event.nativeEvent;
      },
    }),
    [],
  );
}
```

The package's second interaction hook, after
[`useHoverPrefetch`](./use-hover-prefetch.md), and the one that gives
the README its third family, Interactions: hooks that respond to what
the user does. Like `useHoverPrefetch`, it works through event
handlers spread onto the user's elements, holds no state, and reads
nothing during render.

Every menu, popover, and dropdown needs this, and most versions in the
wild check DOM containment against a ref. The interesting decisions
are what counts as inside, which event counts as a press, and when to
start listening.

Why this one:

- **Inside means the React tree.** The handler is an
  `onPointerDownCapture` prop, and React dispatches its events along
  the component tree, not the DOM tree. A press in a portal rendered
  from the panel reaches the panel's handler even though the portal's
  DOM lives under `document.body`. Nested menus, comboboxes, and date
  pickers usually portal their popups, so a DOM-containment check
  (`panel.contains(event.target)`) would dismiss the parent whenever
  the user picks something from the child. The trigger and the panel
  are both covered by spreading the same handler on each, with no
  array of refs. Radix's `DismissableLayer` marks inside presses the
  same way, with an `onPointerDownCapture` handler. See alternative
  #1.
- **Returns a handler, not a ref.** For `useHoverPrefetch` that choice
  was about cost: no element state, no ref merging. Here it is the
  mechanism itself. A ref can only answer DOM containment; React-tree
  containment needs a prop on the elements. The handler also works on
  any element and needs no ref merging when the consumer already holds
  a ref.
- **Matched by event identity, not a flag.** The capture handler
  records the native event (`event.nativeEvent`), and the document
  listener asks whether the press it sees is that same event. The
  obvious alternative, a boolean set by the capture handler and
  cleared by the document listener (Radix's shape), goes stale
  whenever a press inside never reaches the document. A handler inside
  that stops propagation does that. So does the press on the trigger
  that opens a menu, because the hook is disabled while the menu is
  closed and nothing is listening to clear the flag. Either way the
  first press outside afterward is swallowed. An event recorded
  earlier can never equal a later one, so identity cannot go stale.
  Run against a flag version, the tests fail in both cases.
- **A press, decided at `pointerdown`.** With a mouse, the panel
  closes during `pointerdown`, before the `mousedown` that follows
  moves focus. A panel that returns focus to its trigger when it
  closes therefore cannot pull focus away from the text field the user
  just clicked. And a press that starts inside never dismisses: drag a
  text selection past the panel's edge and release outside, and
  `click` fires on the nearest common ancestor of the two targets,
  outside the panel. That is the classic bug in `click`-based
  versions. See alternatives #2 and #3.
- **A touch waits for its tap.** `pointerdown` fires the moment a
  finger lands, including at the start of every scroll, so a touch
  outside is only a candidate. It dismisses when the tap's `click`
  arrives. A touch that becomes a scroll or a pinch never produces a
  click (the browser cancels the pointer instead), so scrolling the
  page leaves the menu open. Waiting for `click` follows React Aria,
  whose `useInteractOutside` finishes every outside interaction on
  `click`, and Radix's optional deferred mode. The candidate is
  dropped on `pointercancel` and when the next press begins, so a
  later click from somewhere else (a keyboard activation) cannot
  complete it. The callback still receives the touch's `pointerdown`,
  so its argument means the same thing for every pointer type. A mouse
  or pen dismisses right away.
- **Starts listening one tick late.** Picture a button that opens the
  panel on `pointerdown`. React renders an update from a discrete
  event like that one in a microtask, and runs the effects of that
  render in the same commit. During a real user event, the browser
  runs microtasks between listeners (the event loop performs a
  microtask checkpoint whenever a callback returns to an empty stack),
  so the commit lands while the opening press is still on its way to
  `document`. A listener added then receives that same press and
  dismisses the panel it just opened. Registering in `setTimeout(0)`
  waits for the next task, after the press has finished; a microtask
  would still run before the press reaches `document`. Radix defers
  the same way. Jake Archibald's
  [Tasks, microtasks, queues and schedules](https://jakearchibald.com/2015/tasks-microtasks-queues-and-schedules/)
  shows the between-listeners checkpoint. jsdom runs microtasks only
  after a whole dispatch, which hides the race, so the test opens the
  panel inside `flushSync` during a native `dispatchEvent` to get the
  browser's timing. For the same reason jsdom cannot show a microtask
  version failing for the right reason; that point rests on the event
  loop.
- **`undefined` disables it.**
  `useClickOutside(open ? close : undefined)` leaves the document
  without listeners while the panel is closed, and enabling the hook
  on open is what starts the one-tick wait. The handler keeps its
  shape either way, as with `useHoverPrefetch`.
- **No state, and no `useSyncExternalStore`.** The Subscriptions
  family reads values that live outside React and renders them. This
  hook renders nothing from outside React; it reacts to events. There
  is no snapshot to take, so `useSyncExternalStore` has nothing to do,
  and the listeners belong in an effect. Nothing runs during render,
  so it is SSR-safe as is.
- **`useLatestRef`, not `useEffectEvent`.** A document listener
  attached in an effect that calls the newest callback is exactly what
  React's `useEffectEvent` is for. It arrived in React 19.2, though,
  and this package supports React 19.0 and up. The internal
  [`useLatestRef`](./use-latest-ref.md) gives the same result: the
  effect re-runs only when the hook is enabled or disabled, and each
  press calls the latest `onClickOutside`.

## Alternatives considered

### 1. A ref and DOM containment

```ts
const panelRef = useRef<HTMLDivElement>(null);
useOnClickOutside(panelRef, close); // or [triggerRef, panelRef]
return <div ref={panelRef}>…</div>;
```

- The most common shape. usehooks-ts's `useOnClickOutside` checks
  `element.contains(event.target)`, and Mantine's `useClickOutside`
  returns a ref and checks `event.composedPath()`. Rejected because
  DOM containment is the wrong question in React: a press in a portal
  rendered from the panel is outside the panel's DOM, so picking from
  a nested menu dismisses its parent. It also needs an array of refs
  for the trigger and the panel, ref merging when the consumer already
  holds a ref, and `composedPath()` to see into shadow DOM, where
  `event.target` is retargeted to the shadow host. React-tree
  containment needs none of that.

### 2. Listening for `click`

- `click` fires only for a completed press, so on a touchscreen it
  never fires for a scroll, which is its appeal. But it fires after
  the press has already moved focus, and when a press starts inside
  and ends outside, it fires on the nearest common ancestor of the two
  targets, outside the panel: dragging a text selection past the
  panel's edge dismisses it. This hook uses `click` only to confirm a
  touch that already started outside.

### 3. `mousedown`, often paired with `touchstart`

- The usual default: usehooks-ts listens for `mousedown`, Mantine for
  `mousedown` and `touchstart`. On a touchscreen, `mousedown` is a
  compatibility event that fires only after a tap, so on its own it
  ignores scrolls. Adding `touchstart` for responsiveness dismisses at
  the start of every scroll instead. `mousedown` also never fires when
  a `pointerdown` handler calls `preventDefault()`, which suppresses
  the compatibility mouse events; drag and slider widgets often do
  that to stop text selection, so presses on them would never dismiss.
  Pointer events cover mouse, pen, and touch with one listener and
  keep the touch policy explicit.

### 4. A capture-phase document listener

- A `pointerdown` listener on `document` in the capture phase runs
  before any element's handler, so it sees a press outside even when
  the target stops propagation. React Aria listens this way. But it
  also runs before React's own capture handlers, which React
  dispatches from its root container, deeper in the capture path. At
  that point the hook cannot yet know whether the press passed through
  the panel's React tree, so it has to fall back to DOM containment
  (alternative #1). This hook keeps React-tree containment and accepts
  the cost: a press outside whose propagation is stopped does not
  dismiss (see Gotchas). Run against a capture-phase version, the
  tests fail every inside case.

### 5. Deciding every pointer type on release

- React Aria marks a press that starts outside and dismisses on the
  `click` that ends it, for a mouse as well as touch. One rule for
  every pointer, and a mouse press that starts outside and ends inside
  does not dismiss. Rejected for the mouse because the decision then
  comes after focus has moved (see "A press, decided at `pointerdown`"
  above). Touch has to wait for its tap; a mouse does not.

### 6. The platform's light dismiss

```html
<button popovertarget="menu">Menu</button>
<div id="menu" popover>…</div>
```

- An element with the `popover` attribute (Baseline since 2024) closes
  on a click outside and on Escape with no JavaScript, and renders in
  the top layer. When a panel can be a native popover, use one. This
  hook is for everything else: panels that are not popovers (an inline
  expanding search field, a custom combobox's list), and dismissal
  that should follow React's component tree rather than the DOM's.

## Gotchas

- **Spread it on the trigger too.** A toggle button without the
  handler is outside: its press closes the panel on `pointerdown`,
  then its own `onClick` opens it again. The tests build that menu the
  recommended way.
- **Keyboard users cannot click outside.** Dismissal on Escape is a
  separate job: pair the hook with
  [`useCloseRequest`](./use-close-request.md). Whether focus leaving
  the panel should close it depends on the widget (a menu closes; a
  modal dialog traps focus instead).
- **A press outside that stops propagation does not dismiss.** The
  document listener runs in the bubble phase so that presses inside
  are already marked (alternative #4). If a handler outside calls
  `stopPropagation()` on `pointerdown` (in React,
  `event.stopPropagation()` stops the native event too), the press
  never reaches `document`.
- **The handler has to reach a DOM element.** Spread onto a component
  that does not pass `onPointerDownCapture` through to its DOM
  element, it is silently dropped, and presses inside count as
  outside.
- **Presses inside an iframe never reach this document,** so clicking
  into an embedded frame does not dismiss.
- **Every button counts.** A right-click or middle-click outside
  dismisses too. Check `event.button` in the callback to narrow it
  (`0` is the primary button).
- **With touch, focus moves first.** The panel closes on the tap's
  `click`, which arrives after the tap's compatibility `mousedown` has
  moved focus.
- **For touch, the event has finished dispatching.** The callback gets
  the `pointerdown` that started the tap, delivered when its `click`
  arrives, so `preventDefault()` on it does nothing. Its `target` and
  `pointerType` are still accurate.
- **Spread order decides who wins.** An `onPointerDownCapture` of your
  own placed after the spread replaces the hook's, and one placed
  before it is replaced. To keep both, call the hook's handler from
  yours.
