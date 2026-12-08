# `useDebouncedCallback`

> Wrap a callback so it only fires after calls stop for a delay —
> collapsing a burst into a single trailing invocation.

## Chosen implementation

```ts
export function useDebouncedCallback<Arguments extends unknown[]>(
  callback: (...callArguments: Arguments) => void,
  delay: number,
): DebouncedCallback<Arguments> {
  const callbackRef = useLatestRef(callback);
  const delayRef = useLatestRef(delay);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  return useMemo<DebouncedCallback<Arguments>>(() => {
    function debounced(...callArguments: Arguments): void {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        callbackRef.current(...callArguments);
      }, delayRef.current);
    }
    debounced.cancel = (): void => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    return debounced;
  }, [callbackRef, delayRef]);
}
```

This is the package's **first hook that is not a
`useSyncExternalStore` subscription** — a deliberate category shift.
The rest of the package reads state that lives _outside_ React (a
media query, storage, the viewport) and so leans on
`useSyncExternalStore` for concurrent-safe reads; debouncing owns no
external state at all. It is a pure timing wrapper, and the right
primitives for it are a ref and a timer. It is grouped with
`useDebouncedValue` as the package's small set of foundational
utilities (see the README).

Why this one:

- **Stable identity, via `useMemo` over stable refs.** The returned
  function is built once and never changes across renders, so it is
  safe in a dependency array, as a `React.memo` child's prop, or as an
  event handler, with nothing to re-bind. The memo depends only on the
  `callbackRef` / `delayRef` identities from
  [`useLatestRef`](./use-latest-ref.md), which never change — so it is
  not rebuilt when `callback` or `delay` change. Rebuilding it
  whenever `callback` changes (alternative #3) would defeat all of
  that.
- **Latest closure through the shared
  [`useLatestRef`](./use-latest-ref.md).** Because the returned
  function never changes, it must not close over a stale `callback` /
  `delay`. Both are read at fire time from refs that `useLatestRef`
  keeps current — updated in an effect, _after_ commit, not during
  render. Mutating a ref mid-render is the tempting shortcut, but a
  concurrent render can be started and thrown away, so the ref could
  end up holding a value from a render that never committed. That
  concurrent-safe sync is why the latest-ref pattern was worth
  extracting into one internal primitive the debounce, throttle, and
  timer hooks share, by the same discipline as the subscription hooks
  (see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)).
- **A callable with a `cancel()` method, not a `[fn, cancel]` tuple.**
  The call site reads as the thing it wraps — `save(draft)` — with
  `save.cancel()` right there when a pending call should be dropped. A
  tuple would force `const [save, cancelSave] = …` and two names for
  one concept. See alternative #5.
- **Trailing edge only, and `cancel()` but no `flush()`.** The default
  debounce is "fire once, after things settle," which is what the
  overwhelming majority of uses want (and what a hover-intent prefetch
  wants — fire after the pointer lingers, `cancel()` when it leaves).
  A leading edge and a `flush()` are real features for other shapes of
  problem, but each is surface with no current consumer; both are left
  out until one appears rather than shipped on spec. See alternatives
  #1 and #2.
- **Cleanup on unmount.** A pending timer is cleared when the
  component unmounts, so a debounced `setState` never fires into a
  gone component.

## Alternatives considered

### 1. A `flush()` method (invoke the pending call immediately)

- The natural companion to `cancel()`: run the trailing call now
  instead of waiting out the delay (e.g. flush a pending autosave on
  an explicit "Save"). A genuine feature — but it needs to retain the
  last arguments and track pending state, and nothing in this package
  needs it yet (a hover-intent prefetch only needs `cancel()`). Left
  out to keep the surface minimal; a clean addition the day a consumer
  wants it, exactly like `cancel()` earns its place now.

### 2. Leading edge / `{ leading, trailing }` options (lodash-style)

- `lodash.debounce` fires on the leading edge, the trailing edge, or
  both. Useful for "act immediately, then ignore the rest of the
  burst." Rejected as the default because trailing-only is the common
  case and the simplest honest primitive; a configurable edge is a
  heavier API to design and document for a need no consumer here has.
  A separate `useThrottledCallback` (fixed-rate, leading) would be the
  better home for the "fire immediately" shape if it comes up.

### 3. Rebuilding the debounced function when `callback` / `delay` change

```ts
const debounced = useMemo(
  () => makeDebounced(callback, delay),
  [callback, delay],
);
```

- Avoids the refs, but hands back a _new_ function identity whenever
  `callback` or `delay` changes — and `callback` is usually a fresh
  closure every render, so this is "new identity every render." That
  breaks dependency arrays and `React.memo`, and worse, abandons any
  in-flight timer on each rebuild so a rapidly re-rendering parent
  never actually fires the debounced call. The ref-based version is
  what makes a _stable_ identity and a _current_ closure coexist.

### 4. Mutating the ref during render instead of in an effect

```ts
callbackRef.current = callback; // in the component body
```

- Common in the wild and usually harmless, but it is a render-phase
  side effect, and under concurrent rendering React may render a
  component and discard the result; the ref would then reflect a
  render that never committed. Syncing in an effect keeps the write in
  the commit phase, consistent with this package's concurrent-safety
  stance.

### 5. Returning `[debounced, cancel]` instead of a function with `.cancel`

- Mirrors `useState`'s tuple, but the two are not peers: `debounced`
  is the thing you call, `cancel` is an operation _on_ it. Attaching
  `cancel` as a method keeps one name and reads naturally (`search(q)`
  / `search.cancel()`), and the stable identity means the method is
  stable too. Rejected the tuple as more ceremony for less clarity.

### 6. `lodash.debounce` (or another library) wrapped in a hook

- Battle-tested, but pulls a runtime dependency into a package whose
  first principle is zero of them, and `lodash.debounce` is not
  React-aware: wrapping it still requires the latest-`ref` dance to
  avoid stale closures and an effect to cancel on unmount, so most of
  this hook's code would remain. The debounce core is a dozen lines;
  owning it is cheaper than depending on it here.

## Gotchas

- **A changed `delay` applies to the next call, not a pending one.**
  `delay` is read when the trailing timer is scheduled; a call already
  waiting keeps the delay it was scheduled with. Re-rendering with a
  new `delay` does not reschedule an in-flight call.
- **Trailing only: the first call does not fire immediately.** Every
  invocation waits out the delay. If you need "act now, then settle,"
  this is the wrong primitive (alternative #2).
- **For a debounced _value_, reach for
  [`useDebouncedValue`](./use-debounced-value.md).** This hook
  debounces an _action_; wrapping a `setState` in it to debounce a
  value works but is exactly what `useDebouncedValue` already
  packages.
