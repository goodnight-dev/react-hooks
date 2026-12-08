# `useResizeObserver`

> Observe an element's size, via `ResizeObserver`, staying in sync as
> it changes.

## Chosen implementation

```ts
export function useResizeObserver<
  T extends Element = Element,
>(): readonly [RefCallback<T>, ElementSize | undefined] {
  const [element, setElement] = useState<T | null>(null);
  const ref = useCallback<RefCallback<T>>(
    (node) => setElement(node),
    [],
  );
  const sizeRef = useRef<ElementSize | undefined>(undefined);

  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (element === null) return () => {};
      const observer = new ResizeObserver((entries) => {
        const entry = entries.at(-1);
        if (entry === undefined) return;
        const { height, width } = entry.contentRect;
        const previous = sizeRef.current;
        if (previous?.width === width && previous.height === height) {
          return;
        }
        sizeRef.current = { height, width };
        onStoreChange();
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        sizeRef.current = undefined;
      };
    },
    [element],
  );

  const getSnapshot = () => sizeRef.current;

  const size = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  return [ref, size] as const;
}
```

The element-scoped counterpart to
[`useWindowSize`](./use-window-size.md), and the size sibling of
[`useIntersectionObserver`](./use-intersection-observer.md). It shares
the element-ref shape with the latter — a **callback ref** to attach,
the element tracked in `useState`, `subscribe` keyed on it,
`getServerSnapshot` returning `undefined` — so that reasoning (why a
callback ref, why still `useSyncExternalStore`) lives in that doc and
is not repeated here. What's specific to resize:

- **Returns `{ width, height }` from the content box**, matching
  [`useWindowSize`](./use-window-size.md)'s shape rather than the raw
  `ResizeObserverEntry`. It is the ergonomic value a consumer almost
  always wants; `contentRect` (content box, excluding padding and
  border) is the widely supported, historical default. See
  alternatives #1 and #2.
- **Reference-stable via a cache, as in `useWindowSize`.** The
  observer callback replaces the cached `{ width, height }` only when
  a dimension actually changed, so `getSnapshot` returns a stable
  reference between real changes and a redundant observer callback
  does not force a re-render. (The `previous?.width` /
  `previous.height` asymmetry is deliberate: once
  `previous?.width === width` is true, `previous` is known non-null,
  so the second access needs no optional chain.)
- **The whole value is `undefined` until attached and measured**,
  _not_ per-field `undefined` like `useWindowSize`. The viewport
  always exists, so `useWindowSize` can resolve each field
  independently; here there is no element — and so no size at all —
  until the ref is attached, which the single `undefined` states
  honestly. See alternative #4.

## Alternatives considered

### 1. Returning the raw `ResizeObserverEntry`

- The entry exposes `contentRect`, `borderBoxSize`, `contentBoxSize`,
  and `devicePixelContentBoxSize` — strictly more than
  `{ width, height }`. Rejected as the default for the same ergonomics
  reason `useWindowSize` returns bare dimensions: a scalar
  `{ width, height }` is what the overwhelming majority of consumers
  want, and it keeps the two "size" hooks symmetric. If border-box or
  device-pixel sizing turns out to be needed, exposing the entry (or a
  box option) is a reasonable future addition.

### 2. Measuring the border box (`borderBoxSize`) instead of `contentRect`

- The border box includes padding and border, which is sometimes what
  layout code wants. Chosen `contentRect` as the default because "how
  big is my content area" is the more common question and
  `contentRect` has the broadest support; this mirrors `useWindowSize`
  choosing `innerWidth` over a scrollbar-excluded measure — a
  defensible default, with the other available if a concrete need
  appears.

### 3. `useState` + `useEffect` instead of `useSyncExternalStore`

- Simpler, and (as for
  [`useIntersectionObserver`](./use-intersection-observer.md#alternatives-considered))
  defensible for a per-element observer where cross-store tearing is
  not the concern. Rejected for the same reason: consistency with the
  Subscriptions family and the SSR-`undefined` contract that
  `useSyncExternalStore` gives for free.

### 4. Per-field `undefined` (the `useWindowSize` shape)

```ts
{
  width: number | undefined;
  height: number | undefined;
}
```

- `useWindowSize` uses per-field `undefined` so a consumer can
  destructure immediately. Rejected here because the states differ:
  `useWindowSize` always has a viewport and only lacks a _reading_
  until the client commits, whereas this hook may have no observed
  element at all. A single `undefined` distinguishes "nothing attached
  / not yet measured" from a real `{ width, height }` cleanly, and a
  consumer reads `size?.width`.

## Gotchas

- **`undefined` until an element is attached and measured (and on the
  server).** `ResizeObserver` fires once on `observe`, so the size
  populates shortly after attach; guard on `undefined` for the gap.
- **Content box, not border box.** The reported size excludes padding
  and border (see alternative #2).
- **Attaching the ref costs one extra render.** The element is tracked
  in state, so the first attach re-renders before the first
  measurement — intentional, and shared with
  [`useIntersectionObserver`](./use-intersection-observer.md).
