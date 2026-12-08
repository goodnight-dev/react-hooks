# `useLatestRef` (internal)

> Keep a ref pointing at the latest value, synced after each commit —
> the shared latest-ref primitive behind the timing utilities and
> `useClickOutside`.

**Not exported.** This is an internal helper, deliberately kept off
the public API; see "Why internal" below.

## Chosen implementation

```ts
export function useLatestRef<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
```

Four of the utility hooks —
[`useDebouncedCallback`](./use-debounced-callback.md),
[`useThrottledCallback`](./use-throttled-callback.md),
[`useInterval`](./use-interval.md), [`useTimeout`](./use-timeout.md) —
need the same thing: a stable identity (a memoized function, or an
interval that is not torn down every render) that nonetheless always
sees the newest `callback` (and, for debounce/throttle, the newest
`delay`). That is exactly a ref whose `current` an effect keeps up to
date, and each hook was hand-rolling the `useRef` + sync-`useEffect`
pair. This collapses it to one call: a debounce hook goes from two
`useRef`s and a combined sync effect to `useLatestRef(callback)` and
`useLatestRef(delay)`.

[`useClickOutside`](./use-click-outside.md) needs the same thing for
an event listener: it attaches its document listeners once each time
it is enabled, and every press calls the newest `onClickOutside`
through the ref.

Why this one:

- **Synced in an effect, not during render.** Writing
  `ref.current = value` in the component body is the tempting
  shortcut, but it is a render-phase side effect: a concurrent render
  can be started and thrown away, leaving the ref holding a value from
  a render that never committed. Updating it in an effect keeps the
  write in the commit phase, preserving the concurrent-safety the rest
  of the package is careful about (see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)).
  The `useRef` initializer seeds the first value, so the first commit
  is covered.
- **Returns the ref, not a stable callback.** A
  `useEventCallback`-style helper (returning a stable function that
  calls the latest closure) would cover the _callback_ case, but not
  the _value_ case — debounce and throttle also need a latest `delay`,
  which is a value, not something to call. A ref is the more general
  primitive: it carries callbacks and plain values alike, which is why
  it DRYs all four timing hooks rather than just their callbacks. See
  alternative #2.

## Why internal

Exporting a latest-ref (or a `useEventCallback`) was considered and
declined:

- **The `.current`-is-stale-during-render edge is a footgun in public
  hands.** Internally, every read of `ref.current` happens after
  commit (in a timer, an event handler, an effect), where it is
  correct. A public consumer could reasonably write
  `<div>{ref.current}</div>` and get the _previous_ value — a subtle
  bug the internal contract rules out but a public API cannot.
- **The name belongs to React's roadmap.** `useEventCallback` is the
  community name for the stable-callback pattern React itself has been
  shaping — the withdrawn `useEvent` RFC, which shipped in React 19.2
  as the effects-scoped `useEffectEvent`. Minting a competing public
  hook risks colliding with, or being obsoleted by, what React
  standardizes. If a public primitive is ever wanted, the better move
  is to re-export or thinly wrap React's, not front-run it. (The
  package cannot build on `useEffectEvent` itself while its peer range
  includes React 19.0 and 19.1.)

Keeping it internal gets the DRY benefit with none of that exposure,
and the change is a pure refactor — no public surface moves, so it
ships as a patch.

## Alternatives considered

### 1. Mutating the ref during render (`ref.current = value` in the body)

- Common in the wild and usually harmless, but a render-phase side
  effect: under concurrent rendering a discarded render could leave
  the ref stale. The effect sync keeps the write in the commit phase,
  matching the package's concurrent-safety stance. (The trade is that
  the value is a commit behind _during_ render — see Gotchas — which
  is exactly why reads are confined to post-commit code.)

### 2. A `useEventCallback` (stable function) instead of a ref

```ts
const run = useEventCallback(callback); // stable fn that calls the latest callback
```

- Reads a touch nicer at a call site that only needs the callback, but
  it does not help the `delay` value, so debounce and throttle would
  still hand-roll a `delayRef`. The ref form is the common denominator
  across all four timing hooks, so it removes more duplication. (And
  see "Why internal" for why the `useEventCallback` _name_ is one to
  avoid shipping publicly anyway.)

## Gotchas

- **`ref.current` is one commit behind during render.** It catches up
  in an effect, so a render that reads it sees the _previous_ value.
  Read it only in code that runs after commit — effects, event
  handlers, timers. Every caller in this package does.
- **`eslint-plugin-react-hooks` does not know the ref is stable.**
  Because the ref comes from a custom hook, `exhaustive-deps` cannot
  see that its identity never changes the way it can for an inline
  `useRef`, so the consuming hooks list it in their dependency arrays
  (e.g. `[delay, callbackRef]`). It is stable, so this is correct and
  triggers no re-runs — just more explicit than an inline ref would
  be. That minor friction is the cost of the extraction.
