# `useDebouncedValue`

> Return the latest value once it has stopped changing for a delay —
> the settled form of a fast-changing input.

## Chosen implementation

```ts
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(() => value);
  const update = useDebouncedCallback((next: T) => {
    setDebounced(() => next);
  }, delay);

  useEffect(() => {
    update(value);
  }, [value, update]);

  return debounced;
}
```

This is the composition payoff of
[`useDebouncedCallback`](./use-debounced-callback.md): a debounced
call to the setter is the stable callback, and an effect feeds it each
new `value`. The whole debounce mechanism — the timer, the
latest-closure ref, cleanup on unmount, the stable identity that keeps
the effect from re-subscribing — lives in that one hook, the same way
`useTheme` is a thin derivation over `useMediaQuery`.

Why this one:

- **Built on `useDebouncedCallback`, not a second timer
  implementation.** A standalone `useState` + `useEffect(setTimeout)`
  version would re-derive the exact debounce core the callback hook
  already owns — including the stale-closure and unmount-cleanup
  subtleties. Reusing it keeps one implementation to reason about and
  test, and keeps this hook to a handful of lines. See alternative #1.
- **Immediate initial value, trailing updates.**
  `useState(() => value)` seeds the returned value to the current one,
  so the first render is correct with no delay; only _changes_ are
  debounced. The effect's `update(value)` on mount schedules a set to
  that same value, which React bails on as `Object.is`-equal — a
  no-op, not a redundant render (a test pins the single render).
- **Any value, functions included.** Both writes wrap the value in a
  function: `useState(() => value)` and `setDebounced(() => next)`.
  React calls a bare function passed to `useState` as a lazy
  initializer, and one passed to a state setter as an updater, so a
  debounced callback value would be _called_, and its return value
  stored in its place. Wrapping it is
  [React's documented fix](https://react.dev/reference/react/useState#im-trying-to-set-state-to-a-function-but-it-gets-called-instead).
  See alternative #4.
- **A pure utility, SSR-safe.** Like the callback hook it builds on,
  there is no external store and nothing is scheduled during render,
  so a server render returns `value` directly.

## Alternatives considered

### 1. A standalone `useState` + `useEffect(setTimeout)` implementation

```ts
const [debounced, setDebounced] = useState(value);
useEffect(() => {
  const id = setTimeout(() => setDebounced(value), delay);
  return () => clearTimeout(id);
}, [value, delay]);
```

- Correct and common, and arguably simpler read in isolation. Rejected
  because it duplicates the debounce timer this package already has in
  [`useDebouncedCallback`](./use-debounced-callback.md): two copies of
  the same mechanism to keep in step, for no gain. Composing is the
  same call `useTheme` makes over `useMediaQuery` — one
  implementation, reused. (One behavioral note: this inline version
  reschedules on a `delay` change, whereas composing inherits the
  callback hook's "new `delay` applies to the next change" semantics;
  see Gotchas.)

### 2. Returning `[debouncedValue, isPending]`

- Some versions expose whether a debounce is in flight, handy for a
  "searching…" spinner. A real convenience, but added surface with no
  consumer here, and a consumer can derive it
  (`value !== debouncedValue`). Left out; a scalar return keeps this a
  drop-in replacement for the raw value.

### 3. Updating on the leading edge (reflect the newest value immediately)

- That is just the undebounced `value`; the point of this hook is the
  _trailing_ settle. Leading-edge behavior belongs to the callback
  primitive's options (see
  [use-debounced-callback.md § 2](./use-debounced-callback.md)), not
  here.

### 4. Passing the value and the setter bare

```ts
const [debounced, setDebounced] = useState(value);
const update = useDebouncedCallback(setDebounced, delay);
```

- The first version of this hook, and two lines shorter. It is correct
  for every value except a function, which is exactly where it breaks
  twice: `useState(value)` calls the function as a lazy initializer on
  the first render (during render, too), and the debounced
  `setDebounced(value)` calls the next one as an updater with the
  previous state. Either way the hook returns the function's result
  instead of the function. The wrappers cost one closure each and make
  "may be any type" true. A test debounces two `vi.fn()`s and asserts
  that neither is called.

## Gotchas

- **The returned value equals `value` on the first render.** Only
  subsequent changes are delayed; there is no initial "unknown" state
  (contrast the SSR-`undefined` subscription hooks — this one has a
  real value from the start).
- **A new `delay` applies to the next change, not an in-flight one** —
  inherited from
  [`useDebouncedCallback`](./use-debounced-callback.md). Prefer a
  stable `delay`.
- **Equal values do not re-render.** If `value` changes and then
  settles back to something `Object.is`-equal to the current debounced
  value, React skips the update — expected, not a missed change.
