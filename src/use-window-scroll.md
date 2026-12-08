# `useWindowScroll`

> Read the window's scroll offset (`x` / `y`), staying in sync as the
> document is scrolled.

## Chosen implementation

```ts
const subscribe = (onStoreChange: () => void): (() => void) => {
  window.addEventListener('scroll', onStoreChange, { passive: true });
  return () => {
    window.removeEventListener('scroll', onStoreChange);
  };
};

export function useWindowScroll(): Readonly<WindowScroll> {
  const cacheRef = useRef<WindowScroll | null>(null);

  const getSnapshot = useCallback((): WindowScroll => {
    const x = window.scrollX;
    const y = window.scrollY;
    const cache = cacheRef.current;
    if (cache !== null && cache.x === x && cache.y === y) {
      return cache;
    }
    const next: WindowScroll = { x, y };
    cacheRef.current = next;
    return next;
  }, []);

  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

This is the scroll sibling of [`useWindowSize`](./use-window-size.md):
both read one global, compound piece of window state through
`useSyncExternalStore`, so the shared reasoning — the per-field
`| undefined`, the `useRef` snapshot cache, the shared server constant
— lives in that doc too, and is only summarized here. What's genuinely
different is the event (`scroll`, read passively) and the source
(`window.scrollX` / `scrollY`).

Why this one:

- **`{ x, y }`, each individually `number | undefined`.** Same call as
  [`useWindowSize`](./use-window-size.md): always return the shape and
  push the "unknown yet" down to each field, so a consumer can
  destructure immediately (`const { y } = useWindowScroll()`) and only
  branch on `undefined` where it matters, rather than null-checking
  the whole object before touching either axis. See alternative #1.
- **A passive `scroll` listener (`{ passive: true }`).** This is the
  one new mechanic relative to `useWindowSize`. `scroll` is the
  canonical case the passive-listener flag exists for: it tells the
  browser the handler will never call `preventDefault`, so the browser
  can scroll immediately instead of waiting to see whether this
  listener blocks it. Omitting it risks input-delay jank on a busy
  page (and a console warning in some engines). `getSnapshot` here
  only _reads_ `scrollX` / `scrollY`, so passive is always correct.
  See alternative #6.
- **A per-instance cache (`useRef`), not a shared module-level one.**
  `{ x, y }` is a compound object, and `useSyncExternalStore` requires
  `getSnapshot` to return the same reference across calls when nothing
  changed (see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md))
  — so something has to cache it, exactly as `useWindowSize` and
  `useLocalStorage` do. The scroll position is one global value, so a
  module-level cache would be an accurate model, but it's a second
  caching idiom for what the rest of the package does with a `useRef`,
  and buys nothing measurable. Consistency won; see alternative #3 and
  [use-window-size.md § 3](./use-window-size.md).
- **`window.scrollX` / `scrollY`, not `pageXOffset` / `pageYOffset`.**
  The two are exact aliases; `scrollX` / `scrollY` are the standard
  names and `pageXOffset` / `pageYOffset` the legacy ones kept only
  for old-IE compatibility this package (React `>=19`, modern ESM)
  does not target. Same call `useMediaQuery` makes against the legacy
  `addListener` API.
- **Reports _window_ scroll, not an element's.** `window.scrollX` /
  `scrollY` is the document's scroll offset. A scrollable `overflow`
  container has its own independent `scrollTop` / `scrollLeft` and its
  own `scroll` event on the element, which this hook does not read.
  See alternative #5.
- **Listens to `scroll` directly, no throttling**, and
  **`getServerSnapshot` returns a shared `const`** — both for the same
  reasons as `useWindowSize`; see its doc. Throttling in particular is
  more tempting here (`scroll` fires even more often than `resize`),
  and still declined by default — alternative #4.

## Alternatives considered

### 1. Return `WindowScroll | undefined`, gating the whole object on mount

- Mirrors `useTheme`'s all-or-nothing `theme`, but at the level of the
  whole return value — forcing a null-check before destructuring even
  `y` alone. Rejected for the same ergonomics reason as
  [use-window-size.md § 1](./use-window-size.md#1-return-windowsize--undefined-gating-the-whole-object-on-mount):
  `x` and `y` are two independent numbers a consumer destructures
  together, so the per-field `| undefined` generalizes better than one
  object-level gate.

### 2. `useEffect` + `useState`

Same rejected baseline as every hook here: a lazy `useState`
initializer reading `window.scrollY` throws during SSR unless guarded,
and a `scroll` handler that `setState`s from an effect can desync from
a store update under concurrent rendering. See
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).

### 3. A shared module-level cache instead of a per-instance `useRef`

- Would save a handful of small allocations when many components call
  `useWindowScroll()` at once, and is arguably the more honest model —
  there is one scroll position. Rejected purely for consistency with
  the `useRef` caching idiom the rest of the package uses; identical
  trade to
  [use-window-size.md § 3](./use-window-size.md#3-a-shared-module-level-cache-instead-of-a-per-instance-useref).

### 4. Throttle or debounce the scroll listener (e.g. via `requestAnimationFrame`)

- The most tempting alternative for this hook specifically: `scroll`
  can fire dozens of times a second, and rAF-throttling scroll work is
  a common pattern. Still rejected as the _default_, for the reasons
  in
  [use-window-size.md § 5](./use-window-size.md#5-throttle-or-debounce-the-resize-listener-eg-via-requestanimationframe):
  `useSyncExternalStore` only commits when React does, React batches
  the synchronous updates, and a built-in rAF hop would impose a
  per-frame latency on consumers who may be doing real-time work (a
  scroll-linked animation, position readout) that wants every event. A
  consumer with expensive re-renders should throttle _its own_ work at
  the call site — not have this hook's subscription throttled for
  everyone. The honest primitive is "one snapshot per native event";
  throttling is a policy layered on top.

### 5. An element / scroll-container variant (`useScroll(ref)`)

```ts
useScroll(ref); // scrollTop / scrollLeft of a specific element
```

- Reads a scrollable `overflow` element's own offset instead of the
  window's. A real need, but a different one: it takes a ref to a node
  that mounts _after_ render, which complicates the
  `useSyncExternalStore` subscription (the store target doesn't exist
  at first render) in a way the window never does. Kept out of scope
  deliberately — a separate `useElementScroll` / `useScroll(ref)` hook
  is the honest home for it, not an overload of this window-scoped
  one.

### 6. A non-passive listener (plain `addEventListener('scroll', ...)`)

- Works, but leaves the browser unable to assume the handler won't
  block scrolling, so it may wait on this listener before painting a
  scroll — the input-latency cost the passive flag exists to remove,
  for a handler that only reads. There is no downside to
  `{ passive: true }` here (the hook never calls `preventDefault`), so
  it is always the right default.

## Gotchas

- **`x` and `y` are `undefined` until the client commits its first
  snapshot.** Same contract as `useWindowSize` and `useTheme`'s
  `theme` — guard on `undefined` before acting on an offset (e.g.
  `y !== undefined && y > 400`) if a wrong first paint would be worse
  than rendering nothing for a frame.
- **Fires on every `scroll` event, unthrottled.** Fine for conditional
  rendering (show a back-to-top button past a threshold, a
  scroll-progress bar); a consumer doing expensive work on _every_
  update should throttle that work itself (see alternative #4).
- **Window scroll only.** This reports the document's scroll offset,
  not that of a scrollable `overflow` container. For an element,
  listen to `scroll` on that element and read its `scrollTop` /
  `scrollLeft` (alternative #5).
