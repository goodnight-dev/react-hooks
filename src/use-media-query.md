# `useMediaQuery`

> Read whether a CSS media query currently matches, staying in sync as
> it starts and stops matching.

## Chosen implementation

```ts
const getServerSnapshot = (): undefined => undefined;

export function useMediaQuery(query: string): boolean | undefined {
  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      const mediaQueryList = globalThis.matchMedia(query);
      mediaQueryList.addEventListener('change', onStoreChange);
      return () => {
        mediaQueryList.removeEventListener('change', onStoreChange);
      };
    },
    [query],
  );

  const getSnapshot = useCallback(
    (): boolean => globalThis.matchMedia(query).matches,
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

This is the general form of a `matchMedia` subscription;
[`useTheme`](./use-theme.md) is now a specialization of it (see
below).

Why this one:

- **`useSyncExternalStore`, not `useEffect` + `useState`.** A media
  query is a store that lives outside React, and this is the hook
  React ships for exactly that. It is the only approach safe under
  concurrent rendering: with `useEffect` + `useState`, a mid-render
  match change can be read inconsistently across a tree that suspends
  or is interrupted (tearing). `useSyncExternalStore` guarantees every
  consumer sees the same value in a given render. See
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).
- **`getServerSnapshot` returns `undefined`, not a guessed default.**
  There is no `matchMedia` on the server, and no query's result is
  knowable there — defaulting to `false` (or `true`) is a coin flip
  that mismatches the client whenever the guess is wrong, which
  React's hydration reports as an error. `undefined` makes "I don't
  know yet" explicit in the return type and pushes the "what do I
  render before I know" decision to the consumer, where it belongs.
  `getServerSnapshot` ignores `query` (the answer is always
  "unknown"), so it is a shared module-level constant rather than a
  per-call closure.
- **A bare `boolean | undefined`.** The result is a single predicate —
  "does it match" — so a scalar says everything, with `undefined`
  carrying the SSR/first-paint unknown exactly as `useTheme`'s `theme`
  does. No wrapper object to destructure.
- **`subscribe` / `getSnapshot` are `useCallback` closures keyed on
  `[query]`, not module-level constants.** This is the one real
  structural difference from the fixed-query hooks like the old
  `useTheme`: because `query` is an argument, both functions must
  close over it — and must keep a _stable identity_ across renders
  when `query` is unchanged, or `useSyncExternalStore` tears down and
  re-subscribes on every render. `useCallback([query])` gives exactly
  that: stable while `query` holds, rebuilt (and so re-subscribed)
  when it changes. Same pattern
  [`useLocalStorage`](./use-local-storage.md) uses for its
  `key`-dependent closures.
- **A fresh `MediaQueryList` per `subscribe` call.** `subscribe` calls
  `window.matchMedia(query)` itself rather than sharing a cached list,
  so each `addEventListener` / `removeEventListener` pair is symmetric
  and a changed `query` (or several components at once) subscribes and
  cleans up independently.
- **No caching `ref`.** `getSnapshot` returns a primitive `boolean`,
  already `Object.is`-stable across calls — so, unlike
  [`useWindowSize`](./use-window-size.md) and
  [`useLocalStorage`](./use-local-storage.md) (whose object / parsed
  snapshots need a cache), there is nothing to memoize.
- **`window` / `matchMedia` read unguarded.** Safe, not an oversight:
  React only calls `getServerSnapshot` on the server and `subscribe` /
  `getSnapshot` after a client mount, by `useSyncExternalStore`'s own
  contract — which holds only while those two stay private closures
  that nothing calls directly. See [use-theme.md](./use-theme.md) for
  the long form of this argument.

## Alternatives considered

### 1. `useEffect` + `useState`

The obvious first approach, and the rejected baseline for every hook
in this package: the lazy `useState` initializer reads
`window.matchMedia` and throws during SSR unless guarded, and state
set from an effect can desync from a store change under concurrent
rendering. Rejected for the reasons in
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).

### 2. A guessed server default (`false`) instead of `undefined`

```ts
const getServerSnapshot = (): boolean => false; // "assume no match on the server"
```

- Spares consumers the third state, but reintroduces the
  guessed-default hydration flash this package exists to avoid: a
  query that _does_ match on the client renders its non-matching
  branch for one commit, then snaps. `false` is not a neutral default
  — it is a specific wrong answer half the time. `undefined` is the
  honest value. (This mirrors `useOnlineStatus` refusing React's
  `true` default; see [use-online-status.md](./use-online-status.md) §
  1.)

### 3. The legacy `MediaQueryList.addListener` / `removeListener` API

Older Safari (< 14) exposed only `addListener` / `removeListener` on
`MediaQueryList`, not `addEventListener`. Hand-rolled versions of this
hook often feature-detect and fall back.

- Rejected as dead weight here: this package peers on React `>=19` and
  ships for modern ESM environments, and every engine that runs React
  19 has `addEventListener` on `MediaQueryList`. Carrying the
  deprecated fallback would add branching for browsers this package
  already doesn't target.

### 4. Accepting a structured query object instead of a string

```ts
useMediaQuery({ minWidth: 768 }); // build the string internally
```

- A small ergonomic win for the simplest cases, but `matchMedia`'s own
  string is the lingua franca — fully expressive (`and`, `not`, `,`,
  feature ranges) and already what every reference and devtools
  speaks. A structured DSL is a larger surface to design, type, and
  maintain for queries a consumer can write directly as a string.
  Rejected: pass the string through unchanged.

### 5. A shared module-level `MediaQueryList` cache, keyed by query

- Would dedupe `matchMedia` calls across components subscribing to the
  same query. Rejected for the same reason the rest of the package
  avoids module-level subscription state (see
  [use-window-size.md § 3](./use-window-size.md) and
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)):
  it couples every consumer's lifecycle to shared state that
  complicates testing and multi-request SSR, for a saving that does
  not matter at this scale.

## Relationship to `useTheme`

[`useTheme`](./use-theme.md) is this hook specialized to
`'(prefers-color-scheme: dark)'`, plus a `Theme` (`'dark'` /
`'light'`) label and the `isDarkMode` / `isLightMode` convenience
booleans. Generalizing the `matchMedia` subscription here let
`useTheme` drop its own `subscribe` / `getSnapshot` /
`getServerSnapshot` trio and become a small `useMemo` over
`useMediaQuery(QUERY)` — the external-store mechanics now live in one
place.

## Gotchas

- **`undefined` until the client commits its first snapshot.** Same
  contract as `useTheme`'s `theme` — branch on `undefined` before
  committing to a matched or unmatched layout if a wrong first paint
  would be worse than rendering nothing for a frame.
- **`query` should be stable.** Changing the string re-subscribes (by
  design). An inline query that is a _new_ string every render — e.g.
  a template literal built from a prop — will churn subscriptions;
  hoist a constant query to module scope, or memoize a dynamic one, so
  the identity only changes when the query actually does.
