# `usePageVisibility`

> Read whether the page is currently visible (its tab foregrounded and
> its window not minimized), staying in sync as the user switches tabs
> or minimizes.

## Chosen implementation

```ts
const subscribe = (onStoreChange: () => void): (() => void) => {
  document.addEventListener('visibilitychange', onStoreChange);
  return () => {
    document.removeEventListener('visibilitychange', onStoreChange);
  };
};

const getSnapshot = (): boolean =>
  document.visibilityState === 'visible';
const getServerSnapshot = (): undefined => undefined;

export function usePageVisibility(): boolean | undefined {
  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

This is the same shape as [`useOnlineStatus`](./use-online-status.md):
one piece of ambient browser state, one event, a primitive snapshot.
The two are near twins — connectivity and visibility are both single
facts the browser maintains and announces with a dedicated event.

Why this one:

- **`useSyncExternalStore`, and nothing more.** Page visibility is a
  textbook external store: the browser owns `document.visibilityState`
  and fires a single `visibilitychange` event on `document` when it
  flips. There is nothing to poll and no promise to await, so
  `subscribe` is one listener and `getSnapshot` is a one-line read. It
  is also the only shape safe under concurrent rendering — a
  `useEffect` + `useState` version can tear or desync (see
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)).
- **`getServerSnapshot` returns `undefined`, not a guessed `true`.** A
  page can be restored straight into a background tab (session
  restore, a middle-click "open in new tab", a deep link opened behind
  the current tab), so "assume visible on the server" is a guess that
  is wrong exactly when a consumer is trying to _avoid_ starting work
  in a hidden tab. `undefined` says "not known yet" in the return
  type, the same contract `useOnlineStatus`, `useTheme`, and
  `useWindowSize` keep. See alternative #2.
- **A bare `boolean`, not the raw `VisibilityState` string.** The
  spec's `visibilityState` is an enum (`'visible'` / `'hidden'`), but
  the question consumers actually ask is binary — "is the page visible
  right now" — so a `boolean` answers it directly and destructures to
  nothing, while `undefined` carries the SSR/first-paint unknown
  exactly as `useOnlineStatus` does. Returning the string would push a
  `=== 'visible'` comparison onto every call site for no added
  expressiveness, since the enum has only two inhabitants. See
  alternative #1.
- **Read through `visibilityState`, not `document.hidden`.** The two
  are equivalent (`hidden === (visibilityState !== 'visible')`), but
  `visibilityState` is the primary, enumerated source of truth in the
  Page Visibility spec — `hidden` is the older boolean convenience
  layered over it. Reading the enum and collapsing it here keeps the
  decision ("which bit do we expose") in one visible place.
- **No caching `ref`, and module-scope closures.** `getSnapshot`
  returns a primitive `boolean`, already `Object.is`-stable across
  calls, so — unlike [`useWindowSize`](./use-window-size.md) and
  [`useLocalStorage`](./use-local-storage.md), whose object / parsed
  snapshots need a cache — there is nothing to memoize. And because
  `subscribe` / `getSnapshot` close over no per-call arguments, they
  are module-level constants shared across every hook instance rather
  than closures rebuilt per render (contrast
  [`useMediaQuery`](./use-media-query.md), whose `query` argument
  forces `useCallback`). `document` is read unguarded for the same
  reason `useTheme` reads `window` unguarded — React guarantees
  `getSnapshot` / `subscribe` run only in the browser, a guarantee
  that holds while they stay private, non-exported closures (see
  [use-theme.md](./use-theme.md)).

## Alternatives considered

### 1. Returning the raw `VisibilityState` string

```ts
export function usePageVisibility():
  DocumentVisibilityState | undefined {
  // getSnapshot = () => document.visibilityState
}
```

- Marginally more "faithful" to the API, and future-proof if the enum
  ever grew a third member. Rejected because it does not today: the
  spec has pared the live states down to `'visible'` and `'hidden'`
  (the old `'prerender'` is gone from the visibility model), so the
  string is a two-value enum dressed up as an open one. A `boolean`
  carries the identical information, reads as the yes/no question
  consumers are actually asking, and matches `useOnlineStatus`'s
  scalar shape. If a `'prerender'`-like state ever returns as a real
  concern, a separate richer hook is the honest place for it, not an
  overloaded return here.

### 2. A guessed server default (`true`) instead of `undefined`

```ts
const getServerSnapshot = (): boolean => true; // "assume visible on the server"
```

- Spares consumers the third state, but reintroduces the
  guessed-default hydration flash this package exists to avoid: a page
  restored into a background tab renders its "visible" branch — and,
  worse, _starts the very work the hook exists to defer_ (a poll, a
  video, an animation loop) — for one commit before `visibilitychange`
  corrects it. `true` is not neutral; it is the specific wrong answer
  in precisely the case a caller reached for this hook to handle. This
  mirrors `useOnlineStatus` refusing React's `true` default and
  `useMediaQuery` refusing a `false` default (see
  [use-online-status.md § 1](./use-online-status.md) and
  [use-media-query.md § 2](./use-media-query.md)).

### 3. `useEffect` + `useState`

```ts
const [visible, setVisible] = useState(() => !document.hidden);
useEffect(() => {
  const update = () =>
    setVisible(document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', update);
  return () =>
    document.removeEventListener('visibilitychange', update);
}, []);
```

- The obvious first approach, and the rejected baseline for every hook
  in this package: the lazy `useState` initializer touches `document`
  and throws during SSR unless guarded, and state set from an effect
  can desync from a store change under concurrent rendering. Rejected
  for the reasons in
  [ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).

### 4. Listening to `window` `focus` / `blur` instead

Window focus and page visibility look similar but answer different
questions. `focus` / `blur` track whether the window (or tab) holds
_input focus_; `visibilitychange` tracks whether the page is _rendered
to the user at all_.

- They diverge constantly: clicking into the devtools pane, a
  different app window, or another monitor blurs the window while the
  page stays fully visible; a background tab is both blurred _and_
  hidden. Most callers want "should I keep doing off-screen work" —
  that is visibility, not focus, so a blur from an alt-tab to a
  side-by-side window should _not_ pause a visible video. Rejected as
  the hook's signal; a consumer that genuinely needs input focus can
  layer `focus` / `blur` (or a `useWindowFocus`) on top.

### 5. A vendor-prefixed fallback (`webkitvisibilitychange` / `document.webkitHidden`)

Very old WebKit/Blink exposed the API only under a `webkit` prefix,
and hand-rolled versions of this hook often feature-detect and fall
back.

- Rejected as dead weight, the same call
  [`useMediaQuery` makes on the legacy `addListener` API](./use-media-query.md):
  this package peers on React `>=19` and ships modern ESM, and every
  engine that runs React 19 has the unprefixed Page Visibility API.
  Carrying the prefix would add branching for browsers this package
  already does not target.

## Gotchas

- **`undefined` until the client commits its first snapshot.** Same
  contract as `useOnlineStatus` and `useTheme`'s `theme` — branch on
  `undefined` before acting if starting (or failing to start) work on
  a wrong first guess would be worse than waiting a frame. In an
  effect, an early `return` on `undefined` is usually all it takes.
- **"Visible" is not "being looked at."**
  `visibilityState === 'visible'` only rules out a backgrounded tab or
  minimized window. A visible tab that is fully occluded by another
  window, parked on a second monitor the user isn't facing, or showing
  only a sliver still reads `true`. It is foreground-tab resolution,
  not an attention signal — don't use it to infer the user is engaged.
- **The `hidden` transition is your most reliable teardown point.** On
  mobile in particular, a page can be frozen or discarded after it
  goes hidden without ever firing `pagehide`/`beforeunload`, so
  `visibilitychange` → hidden is often the last moment you are
  guaranteed to run. Persist state and release resources when this
  hook flips to `false`, not in an unload handler.
