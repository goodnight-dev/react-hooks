# `useTheme`

> Read the user's OS-level `prefers-color-scheme`, and stay in sync as
> they change it in their system settings.

## Chosen implementation

```ts
const QUERY = '(prefers-color-scheme: dark)';

export function useTheme(): Readonly<ThemePreference> {
  const isDark = useMediaQuery(QUERY);

  return useMemo((): ThemePreference => {
    if (isDark === undefined) {
      return {
        theme: undefined,
        isDarkMode: false,
        isLightMode: false,
      };
    }
    return {
      theme: isDark ? 'dark' : 'light',
      isDarkMode: isDark,
      isLightMode: !isDark,
    };
  }, [isDark]);
}
```

`useTheme` is a thin specialization of
[`useMediaQuery`](./use-media-query.md) over
`'(prefers-color-scheme: dark)'`. The `useSyncExternalStore` machinery
— the SSR-safe `undefined` snapshot, the unguarded `window` access,
one `MediaQueryList` per subscription — lives in that hook now;
everything below is what `useTheme` adds on top of it.

Why this one:

- **Built on `useMediaQuery`, not its own `useSyncExternalStore`
  subscription.** Reading `prefers-color-scheme` _is_ a media-query
  subscription, so once that was generalized there was no reason for
  `useTheme` to keep a duplicate `subscribe` / `getSnapshot` /
  `getServerSnapshot` trio. It now reads a single
  `boolean | undefined` and shapes it. The rationale for the
  subscription mechanics — why `useSyncExternalStore` over
  `useEffect`, why `undefined` on the server — moved with the code;
  see [use-media-query.md](./use-media-query.md).
- **`isDarkMode` / `isLightMode` as convenience booleans, not a third
  `resolved` flag.** There are only two real themes, so both booleans
  being `false` at once is already unambiguous evidence that `theme`
  hasn't resolved yet — a consumer that only cares about the common
  case never has to touch `undefined` at all, while `theme` stays
  available for anyone who wants the tri-state value directly (e.g.
  `data-theme={theme}`).
- **A `Theme` label, not the raw `boolean`.** `useMediaQuery` answers
  "does the dark query match"; `useTheme` promotes that to the domain
  vocabulary (`'dark'` / `'light'`) a consumer renders against,
  mapping `undefined` straight through rather than collapsing the
  unknown state to a guess.
- **The returned object is built with `useMemo`, keyed on `isDark`.**
  `isDark` is already the reference-stable primitive snapshot from
  `useMediaQuery`; the derived `{ theme, isDarkMode, isLightMode }`
  object is _not_ stable on its own, so building it inline would hand
  back a new identity every render and defeat consumers that depend on
  referential equality (a `useEffect` dependency, `React.memo`).
  Keying the memo on the primitive rebuilds it only when the
  preference actually flips. (Same reason `useMediaQuery` keeps a
  primitive snapshot — see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).)

## Alternatives considered

### 1. Keep a dedicated `useSyncExternalStore` subscription in `useTheme`

The previous implementation, before `useMediaQuery` existed:
`useTheme` owned its own `subscribe` / `getSnapshot` /
`getServerSnapshot` for `'(prefers-color-scheme: dark)'`.

- Perfectly correct, and the right shape when it was the only hook
  reading a media query. Rejected once a second media-query need
  appeared (breakpoints, reduced-motion): two hooks hand-rolling the
  same `matchMedia` + `useSyncExternalStore` plumbing is exactly the
  duplication `useMediaQuery` removes — and would mean two places to
  keep the SSR contract right instead of one.

### 2. `useEffect` + `useState`, or polling `matchMedia`

Both were rejected for `useTheme` for reasons that are now
`useMediaQuery`'s to carry (concurrent-safety, SSR, and listening for
the query's own `change` event rather than `resize`). See
[use-media-query.md § 1](./use-media-query.md) and
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).

### 3. Returning the derived object without `useMemo`

```ts
const isDark = useMediaQuery(QUERY);
return {
  theme: isDark === undefined ? undefined : isDark ? 'dark' : 'light',
  isDarkMode: isDark === true,
  isLightMode: isDark === false,
};
```

- Simpler to read, but allocates a new object every render, so
  `Object.is(prev, next)` is never `true` even when the preference
  hasn't changed — breaking consumers that compare the return by
  reference (a `useEffect` dep array, `React.memo`). The `useMemo`
  keyed on `isDark` is what keeps the object identity stable between
  genuine changes.

### 4. Dropping `useTheme` for a bare `useMediaQuery` call

- Callers could write `useMediaQuery('(prefers-color-scheme: dark)')`
  directly and derive their own booleans. Kept as its own hook because
  the domain vocabulary earns its place: `theme` / `isDarkMode` /
  `isLightMode` is what UI code reads, `data-theme={theme}` wants the
  string label, and the name documents intent at the call site better
  than a raw query string. The generalization removed the
  _duplication_, not the _API_.

## Gotchas

- **`theme` is `undefined` until the client commits its first
  snapshot.** This is intentional (inherited from `useMediaQuery`),
  not a bug — `isDarkMode` and `isLightMode` are both `false` in that
  window, so most consumers never need to check `theme` directly.
- **Does not persist or default a user override.** This hook reports
  the OS preference only; layering a manual light/dark toggle with
  `localStorage` (and falling back to this hook) is a separate concern
  for the consumer.
