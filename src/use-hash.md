# `useHash`

> Read the URL's fragment identifier (`location.hash`), staying in
> sync as it changes.

## Chosen implementation

```ts
const subscribe = (onStoreChange: () => void): (() => void) => {
  globalThis.addEventListener('hashchange', onStoreChange);
  return () => {
    globalThis.removeEventListener('hashchange', onStoreChange);
  };
};

const getSnapshot = (): string => globalThis.location.hash;
const getServerSnapshot = (): undefined => undefined;

export function useHash(): string | undefined {
  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

The same shape as [`useOnlineStatus`](./use-online-status.md) and
[`usePageVisibility`](./use-page-visibility.md): one fixed piece of
browser state, one event, a primitive snapshot, module-scope closures,
no cache.

Why this one:

- **`useSyncExternalStore` over `hashchange`.** The fragment is state
  the browser owns and announces with a single event — nothing to
  poll. This is also the only shape safe under concurrent rendering
  (see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)).
- **`getServerSnapshot` returns `undefined`, not `''`.** This is a
  stronger case than the other hooks' "unknown on the server": the
  fragment is _never sent to the server_ — the browser strips
  everything from `#` on before issuing the request — so the server
  cannot know it even in principle. `''` is not a safe default here
  because `''` is a real, distinct value meaning "there is no
  fragment"; returning it on the server would claim knowledge the
  server does not have, and flip to a real `'#…'` on the client's
  first commit. `undefined` keeps "unknown" and "known-empty"
  separate. See alternative #3.
- **Returns the raw `location.hash` — leading `#` included, `''` when
  absent.** The platform value is `'#section'`, not `'section'`; this
  hook passes it through unchanged rather than baking in a
  strip-the-`#`-and-maybe-decode opinion a consumer can apply in one
  `.slice(1)` if they want it. Same faithful-to-the-API stance as
  `useWindowSize` returning `innerWidth` directly. See alternative #2.
- **Read-only — no `setHash`.** The clearest contrast in the package
  is with [`useLocalStorage`](./use-local-storage.md), which _does_
  return a setter. The difference is that storage has no ergonomic
  native writer, so the hook owns one; the fragment already has two
  (`<a href="#…">` and `location.hash = …`), and the reactive need is
  _reading_ it. A built-in setter would also force a policy this hook
  has no business choosing — `location.hash = x` pushes a history
  entry, `history.replaceState` does not — which belongs to the
  consumer (or their router). So this stays a pure subscription. See
  alternative #1.
- **A primitive `string`, so no caching `ref` and module-scope
  closures.** Strings are `Object.is`-stable by value, so unlike
  `useWindowSize` / `useWindowScroll` there is nothing to memoize, and
  because nothing closes over a per-call argument, `subscribe` /
  `getSnapshot` are shared module constants (contrast
  [`useLocalStorage`](./use-local-storage.md), whose `subscribe`
  closes over `key`). `window.location` is read unguarded for the same
  reason the other hooks read `window` unguarded — React only calls
  these in the browser, which holds while they stay private closures
  (see [use-theme.md](./use-theme.md)).

## Alternatives considered

### 1. Return `[hash, setHash]` (the `useLocalStorage` shape)

```ts
const [hash, setHash] = useHash(); // setHash('#section') updates location.hash
```

- The read-write tuple is the right call for `useLocalStorage` because
  storage has no ergonomic native writer. The fragment is different:
  `<a href="#…">` and a one-line `location.hash = x` already set it,
  and a hook-provided setter would have to pick between
  `location.hash = x` (adds a history entry, so Back returns to the
  previous fragment) and `history.replaceState` (no history entry) — a
  routing decision that is the consumer's, not this hook's. Rejected
  to keep the hook a pure, unopinionated subscription; a consumer who
  wants a setter can wrap one in three lines with the history
  semantics _they_ want.

### 2. Strip the leading `#` (and/or `decodeURIComponent` the value)

```ts
const getSnapshot = (): string => window.location.hash.slice(1); // 'section'
```

- Marginally friendlier for the common "read the id" case, but lossy
  and opinionated: `location.hash` is `'#section'` in every reference
  and devtools, decoding can throw on a malformed `%`, and a consumer
  who wants the bare id writes `.slice(1)` themselves. Returning the
  platform value unchanged keeps the hook a faithful mirror and pushes
  formatting to the call site, the same stance `useWindowSize` takes
  with `innerWidth`.

### 3. A guessed server default (`''`) instead of `undefined`

```ts
const getServerSnapshot = (): string => ''; // "assume no fragment on the server"
```

- Spares consumers the third state, but `''` is a specific claim —
  "there is no fragment" — that the server is in no position to make,
  because the fragment never reached it. A page served to
  `…/docs#install` renders its no-fragment branch for one commit, then
  snaps to `'#install'` on hydration: the guessed-default flash this
  package refuses, and here the guess is wrong for _every_ deep-linked
  fragment, not just some. `undefined` is the honest "unknowable
  here." Mirrors `useOnlineStatus` refusing `true` and `useMediaQuery`
  refusing `false`.

### 4. `useEffect` + `useState`

Same rejected baseline as every hook here: a lazy `useState`
initializer reading `window.location` throws during SSR unless
guarded, and a `hashchange` handler that `setState`s from an effect
can desync under concurrent rendering. See
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).

### 5. Also track the History API (`popstate`, patched `pushState`)

- `hashchange` catches fragment changes only. Full client routing —
  path changes via `history.pushState`, which fire no `hashchange` —
  needs `popstate` plus monkey-patching `pushState` / `replaceState`,
  which is exactly the surface a router owns. Rejected as scope creep:
  this hook is the fragment primitive, not a `useLocation`. A consumer
  doing History-based routing should reach for a router (or a
  separate, heavier `useLocation` hook) rather than ask this one to
  grow into one.

### 6. Parse the fragment into params (`#a=1&b=2` → `{ a: '1', b: '2' }`)

- A convenience for hash-as-querystring patterns, but there are
  several incompatible conventions (`#a=1&b=2`, `#/path?a=1`, bare
  `#id`), so baking one in would guess wrong for the others. Return
  the string; a consumer parses it with `URLSearchParams` or their own
  scheme.

## Gotchas

- **`undefined` until the client commits its first snapshot — and
  never a server value.** The fragment is not sent to the server, so
  during SSR there is nothing to render it from; branch on `undefined`
  before using the hash if a deep-linked first paint matters.
- **Includes the leading `#`, and is `''` when absent.** `'#section'`,
  not `'section'`; `.slice(1)` to drop the `#`, and remember `''` (no
  fragment) is distinct from `undefined` (not known yet).
- **Only `hashchange` fires it.** A `history.pushState` that changes
  the _path_ (not the fragment) will not update this hook — that is
  not a hash change. Use a router for History-based navigation
  (alternative #5).
- **Setting the fragment to its current value fires nothing.** The
  browser only emits `hashchange` on an actual change, so re-assigning
  the same `location.hash` is a no-op — expected, not a missed update.
