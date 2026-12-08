# `useHoverPrefetch`

> Warm a destination before the user commits to it: prefetch once
> hover or keyboard focus has rested on an element, and drop the
> pending prefetch if they move on first.

## Chosen implementation

```ts
export function useHoverPrefetch(
  prefetch: (() => void) | undefined,
  delay: number = DEFAULT_DELAY, // 100
): HoverPrefetchHandlers {
  const intent = useDebouncedCallback(() => {
    if (prefetch === undefined || prefersSaveData()) return;
    prefetch();
  }, delay);

  return useMemo<HoverPrefetchHandlers>(() => {
    const start = (): void => {
      intent();
    };
    return {
      onBlur: intent.cancel,
      onFocus: start,
      onMouseEnter: start,
      onMouseLeave: intent.cancel,
    };
  }, [intent]);
}
```

The package's first hook shaped around **user interaction** rather
than state: it neither reads an external store (the Subscriptions
family) nor exposes a bare timing primitive. Underneath, it _is_ a
utility — a debounced call plus its `cancel()` — so it was listed with
the Utilities until a second interaction hook,
[`useClickOutside`](./use-click-outside.md), arrived. The two now
share the README's Interactions family with
[`useCopyToClipboard`](./use-copy-to-clipboard.md); one hook alone did
not earn a family.

It started life in a production app, warming TanStack Query caches
from navigation links and list cards, and was cleaned up to this
package's standards on the way in.

Why this one:

- **Hover intent _is_ a debounce with a cancel.** Entering schedules
  the prefetch; leaving before the delay drops it. That is exactly
  [`useDebouncedCallback`](./use-debounced-callback.md) called on
  enter and cancelled on leave — its docs name this use case — so the
  hook owns no timer of its own. Stable identity, the latest-closure
  ref, and unmount cleanup all come from the primitive, which is why
  the hook is a dozen lines. The app-local version it grew out of
  hand-rolled the same timer, ref, and cleanup; composing removes all
  three.
- **Returns event handlers, not a callback ref.** The element-scoped
  observers
  ([`useIntersectionObserver`](./use-intersection-observer.md),
  [`useResizeObserver`](./use-resize-observer.md)) need the DOM node
  because the APIs they wrap take one (`observer.observe(element)`).
  Hover and focus are already React props. Handlers work on any
  element without a type parameter, need no ref-merging when the
  consumer already has a ref, and cost no extra render on attach. See
  alternative #1.
- **No state, so no re-renders.** Hovering never re-renders the
  component: the hook holds a timer, not a value. Compare React
  Router's `prefetch="intent"`, which tracks intent in `useState` and
  re-renders to emit `<link rel="prefetch">` tags — right for its job,
  because its prefetch is markup. Ours is a callback, so it needs no
  state. See alternative #2.
- **Hover _and_ focus.** Keyboard users get the same head start as
  pointer users. React's `onFocus` / `onBlur` bubble (they listen for
  `focusin` / `focusout`), so spreading onto a card also covers a
  focusable child inside it; `onMouseEnter` / `onMouseLeave` do not
  bubble, so moving between children does not restart the delay.
- **Respects `Save-Data`.** A prefetch is speculative work the user
  did not ask for, so when they have asked the browser to cut data
  usage (`navigator.connection.saveData`), the hook skips it. The
  Network Information API is Chromium-only and missing from
  TypeScript's DOM lib, so the read is a narrow structural cast, and
  elsewhere it falls through to "prefetch." The CSS
  `prefers-reduced-data` media feature would be the declarative twin,
  but it is still experimental; `Save-Data` is the signal with real
  support.
- **Every check happens at fire time.** Both "is there a prefetch?"
  and "is Save-Data on?" are decided when the timer fires, inside the
  debounced callback, which always runs the latest committed closure.
  A prefetch that is disabled mid-hover (`prefetch` becomes
  `undefined`) is honored, and nothing browser-only is read during
  render — SSR-safe with no `useSyncExternalStore` needed, because
  there is nothing to snapshot.
- **`undefined` disables it, with the same handler shape.** The
  consumer can spread the handlers unconditionally. This is a real
  need, not speculation: a navigation link that looks up its prefetch
  by path finds none for most paths.
- **Fires on every settled intent; deduplication belongs to the
  caller.** A second hover prefetches again. The thing being
  prefetched lives in a cache that already knows what the hook cannot
  — TanStack Query's `prefetchQuery` dedupes in-flight requests and
  does nothing while cached data is fresh, and a router caches its own
  prefetches. See alternative #3.
- **`prefetch: () => void`, deliberately not promise-returning.** A
  prefetch is fire-and-forget; the hook never awaits it. Typing it
  `() => void` means a strictly linted consumer writes
  `void queryClient.prefetchQuery(…)` inside a block at the call site
  (`@typescript-eslint/no-misused-promises` flags a promise-returning
  callback here, `no-floating-promises` an un-voided call), so the
  fire-and-forget is visible where it happens rather than hidden in
  the hook.
- **A 100 ms default delay.** Long enough to ignore a cursor sweeping
  across a list on its way elsewhere, short enough to stay well ahead
  of the click. It matches React Router's intent delay.

## Alternatives considered

### 1. A callback ref and native listeners (the observers' shape)

```ts
const [ref] = useHoverPrefetch(prefetch);
return <a ref={ref} href="/next" />;
```

- Avoids prop collisions (alternative #2's problem) and matches the
  `[ref, value]` shape the observers established, which made it the
  first instinct. Rejected because it pays the observers' costs
  without their reason: the element in `useState` (an extra render on
  attach), `addEventListener` bookkeeping on attach / swap / detach,
  and ref-merging for any consumer that already holds a ref to the
  element. The observers need the node; hover and focus are props
  React already delivers.

### 2. A prop-getter that composes the consumer's own handlers

```ts
const getProps = useHoverPrefetch(prefetch);
return <a {...getProps({ onFocus: track })} />;
```

- Solves the spread-order gotcha: the hook calls the consumer's
  `onFocus` and then its own. React Router does exactly this, and lets
  a consumer opt out per event with `event.preventDefault()`. Rejected
  for now as more surface — a getter, merge rules, an opt-out
  convention — for a collision that is visible at the call site and
  fixed in one line (call the hook's handler from yours). A clean
  addition if consumers keep hitting it.

### 3. Fire once per mount

- Guarding with a "has prefetched" ref is cheap and looks
  network-friendly. Rejected because the hook cannot know when data
  goes stale: once the guard trips, a user who hovers again five
  minutes later gets no re-warm, even though the cache would have
  refetched. The prefetch target already dedupes and tracks freshness;
  a second guard can only be wrong.

### 4. Treat touch as intent (`onTouchStart`)

- React Router includes `onTouchStart` in its intent handlers. But
  `touchstart` fires whenever a finger lands, including at the start
  of every scroll gesture, and nothing cancels it when the gesture
  turns out to be a scroll. In a scrolling list of cards, every card
  the thumb lands on would prefetch. That is cheap for route modules;
  for an arbitrary callback the hook cannot judge the cost, so touch
  is left out. Touch users are not broken — a tap fires compatibility
  mouse events just before the click, so the hook schedules and the
  navigation usually wins — they just get no head start. A consumer
  who wants one can wire `onTouchStart={handlers.onMouseEnter}`.

### 5. Pointer events (`onPointerEnter` / `onPointerLeave`)

- One event family for mouse, pen, and touch looks more modern. But
  for a pointer that cannot hover (touch), the browser fires
  `pointerleave` right after `pointerup`, so a quick tap cancels its
  own pending prefetch — the touch case gains nothing — while the
  mouse case behaves identically. Mouse events say what the hook
  means, hover, and match the prior art.

## Gotchas

- **Spread order decides who wins.**
  `<a {...handlers} onFocus={track} />` replaces the hook's `onFocus`;
  `<a onFocus={track} {...handlers} />` is replaced by it. A wrapper
  component that spreads `{...handlers} {...props}` lets any handler
  its caller passes silently disable that event's prefetch. To keep
  both, call the hook's handler from yours.
- **The prefetch runs from a timer.** Its return value is ignored and
  an error it throws surfaces as an uncaught timer error, not in
  render. Mark a promise `void` and handle rejection inside `prefetch`
  (TanStack Query's `prefetchQuery` never rejects, so it needs nothing
  extra).
- **Focus moving between children restarts the delay.** Because
  React's focus events bubble, tabbing from one focusable child to
  another fires `onBlur` then `onFocus` on the spread element,
  cancelling and rescheduling. Harmless: the prefetch still fires once
  focus settles.
- **A changed `delay` applies to the next hover, not a pending one** —
  inherited from `useDebouncedCallback`, which reads `delay` when it
  schedules.
- **`Save-Data` is Chromium-only.** Elsewhere the prefetch always
  runs; there is no cross-browser signal yet.
