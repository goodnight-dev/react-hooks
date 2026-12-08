# `useIntersectionObserver`

> Observe when an element enters or leaves the viewport (or a `root`),
> via `IntersectionObserver`.

## Chosen implementation

```ts
export function useIntersectionObserver<T extends Element = Element>(
  options?: IntersectionObserverInit,
): readonly [RefCallback<T>, IntersectionObserverEntry | undefined] {
  const {
    root = null,
    rootMargin = '0px',
    threshold = 0,
  } = options ?? {};

  const [element, setElement] = useState<T | null>(null);
  const ref = useCallback<RefCallback<T>>(
    (node) => setElement(node),
    [],
  );
  const entryRef = useRef<IntersectionObserverEntry | undefined>(
    undefined,
  );

  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (element === null) return () => {};
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (entry !== undefined) {
            entryRef.current = entry;
            onStoreChange();
          }
        },
        { root, rootMargin, threshold },
      );
      observer.observe(element);
      return () => {
        observer.disconnect();
        entryRef.current = undefined;
      };
    },
    [element, root, rootMargin, threshold],
  );

  const getSnapshot = () => entryRef.current;

  const entry = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  return [ref, entry] as const;
}
```

This is the package's first **element-scoped** hook — it observes a
specific node, not `window` / `document` — so it introduces a new
shape: the hook hands back a **callback ref** to attach, and reports
the observed value. Its sibling
[`useResizeObserver`](./use-resize-observer.md) shares that shape.

Why this one:

- **A callback ref, not a passed-in `RefObject`.** The hook returns
  the ref it wants attached. A callback ref runs synchronously when
  React attaches, detaches, or swaps the node, which is exactly the
  signal the hook needs to (re-)observe the current element and
  disconnect the old one. A passed-in `RefObject` gives no such signal
  — `.current` is set during commit and can change without re-running
  the hook's effect — so the hook would miss the first attach or an
  element swap. The callback ref makes the element a first-class,
  observable input. See alternative #1.
- **Still `useSyncExternalStore`.** The attached element lives in
  `useState` (so attaching or swapping it re-renders and
  re-subscribes); `subscribe`, keyed on the element and the options,
  creates the observer, observes, and writes each entry into a ref
  that `getSnapshot` returns; `getServerSnapshot` is `undefined`. The
  element-in-state is the one wrinkle the window/document hooks don't
  need — their target always exists — but it keeps element observers
  in the same tear-free, SSR-`undefined` model as the rest of the
  Subscriptions family. (For a _per-element_ observer the tearing
  argument is weaker than for a shared global store; uniformity and
  the SSR contract are what justify `useSyncExternalStore` over
  `useEffect` + `useState` here — see alternative #2.)
- **Returns the raw `IntersectionObserverEntry`.** The entry carries
  `isIntersecting`, `intersectionRatio`, `boundingClientRect`, `time`,
  and more. Returning it, rather than just `isIntersecting`, is the
  faithful-to-platform, flexible choice — the same stance
  `useWindowSize` and friends take with raw values — and a consumer
  writes `entry?.isIntersecting` for the common case. See alternative
  #3.
- **Options are destructured and keyed.** `root` / `rootMargin` /
  `threshold` are dependencies of `subscribe`, so changing them
  re-creates the observer. The trade is that an _unstable_ option — a
  fresh `threshold` array or a `root` built inline each render —
  re-subscribes every render; hoist or memoize those. Same "keep the
  argument stable" caveat as [`useMediaQuery`](./use-media-query.md)'s
  query.

## Alternatives considered

### 1. Accept a passed-in `RefObject` instead of returning a callback ref

```ts
const ref = useRef<HTMLDivElement>(null);
useIntersectionObserver(ref); // hook reads ref.current
```

- Lets the consumer own the ref, but the hook then has no reliable
  signal for _when_ `ref.current` becomes the element: it is assigned
  during commit, and if it changes without a re-render the hook's
  effect never re-runs, so the initial observe (or an element swap) is
  missed or needs fragile polling. A callback ref is the robust
  primitive — React calls it on every attach/detach — so the hook
  returns one. A consumer who already has a ref can still forward to
  the callback.

### 2. `useState` + `useEffect` instead of `useSyncExternalStore`

```ts
const [entry, setEntry] = useState<IntersectionObserverEntry>();
useEffect(() => {
  if (!element) return;
  const observer = new IntersectionObserver(
    ([e]) => setEntry(e),
    options,
  );
  observer.observe(element);
  return () => observer.disconnect();
}, [element /* …options */]);
```

- The common pattern, and genuinely simpler. Because each hook
  instance observes _its own_ element, the tearing that
  `useSyncExternalStore` prevents across a shared store is less of a
  concern here, so this is not wrong. Rejected for consistency: every
  hook in this package that reads outside-React state goes through
  `useSyncExternalStore`, which also hands us the SSR-`undefined`
  contract for free. Keeping observers in that one model — rather than
  carving out an effect-based exception — is the point of a package
  that is as much a showcase as a library.

### 3. Returning `isIntersecting: boolean` instead of the entry

- Covers the most common question in one value, but throws away the
  rest of the entry (`intersectionRatio` for scroll-driven animation,
  `boundingClientRect` for position, `isIntersecting`'s companion
  `intersectionRect`). Returning the entry keeps the hook a faithful
  window onto the observer; deriving a boolean is one `?.` at the call
  site.

### 4. A single shared `IntersectionObserver` for all elements

- Observing many elements with _one_ `IntersectionObserver` (keyed by
  a map) is a real optimization some libraries make — one observer is
  cheaper than hundreds. Rejected as the default for the same reason
  this package avoids other shared module-level machinery (see
  [use-window-size.md § 3](./use-window-size.md)): it couples every
  consumer's lifecycle to shared state that complicates teardown and
  testing, for a saving that does not matter at this scale. A
  per-element observer is the simple, correct baseline.

## Gotchas

- **`undefined` until the first observation commits (and on the
  server).** Branch on `undefined` before acting if a wrong first
  paint matters; `entry?.isIntersecting` is usually enough.
- **Attaching the ref costs one extra render.** Storing the element in
  state means the first attach (and any swap) re-renders before the
  observer reports — intentional, and the price of re-observing
  reliably.
- **Keep `options` stable.** A `threshold` array or `root` created
  inline each render changes identity every render and re-subscribes
  the observer each time; hoist a constant or memoize it.
