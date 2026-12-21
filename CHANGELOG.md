# @goodnight-dev/react-hooks

## 0.24.3

### Patch Changes

- e402d40: `useIntersectionObserver` takes its options through a default
  parameter, as `useCopyToClipboard` does, so untyped code that passes
  `null` now gets a `TypeError`. Omit the argument, or pass `undefined`,
  for the defaults. The rest is internal: the source meets newer lint
  rules, with no change to any type or to any call the types allow.
- 03fb49a: Fix `useLocalStorage` returning the previous key's `initialValue` when
  `key` changes and neither key has anything stored, or both hold the
  same corrupted text. An updater passed to `setValue` was given that
  default too, and its result was saved under the new key. A value also
  keeps its reference now while a transition to another key is pending,
  so effects that depend on it no longer run again.

## 0.24.2

### Patch Changes

- 93e0c56: Publish from a reworked release workflow: a read-only job builds the
  tarball, and a job that checks out and installs nothing publishes it
  through npm's trusted publishing, with provenance. No hook changes.

## 0.24.1

### Patch Changes

- 6cb35f4: Fix `useRemovalFocus` dropping a removal when the row leaves while
  some other element still holds focus, such as one confirmation dialog
  shared by the whole list that is still playing its close animation.
  The hook now waits for that element: if it leaves the page and takes
  focus with it before focus moves anywhere else, focus moves to the row
  that took the removed row's place, else the row before it, else
  `fallback`. A move of focus, a later `removing` call, or unmounting
  ends the wait, so a user who has moved on keeps their place.

## 0.24.0

### Minor Changes

- 5db07ab: **Breaking:** the package now requires Node 24 or later:
  `engines.node` is `>=24`, and CI no longer tests Node 22, which
  reaches end of life on 2027-04-30. The built code is the same as in
  the previous release; only the package metadata changes.

## 0.23.0

### Minor Changes

- 439c9f6: Add `useRemovalFocus(keys, fallback)`: keeps keyboard focus in a list
  when a row the user removed leaves it. Call `removing(key)` when the
  user confirms a removal, and give each row's remove button
  `ref={target(key)}`. Once that key has left `keys`, focus moves to the
  same control on the next row still in the list, else on the row before
  it, else to `fallback`'s element, such as the list's heading, when the
  list is empty. It moves focus only if focus was lost, so a user who
  has moved on keeps their place, and it works whether the row leaves
  before or after its confirmation dialog returns focus. The returned
  object keeps one identity for the component's lifetime.

## 0.22.0

### Minor Changes

- bfc5391: Add `useDebouncedDraft(value, commit, delay)`: a draft of `value` for
  an input to edit, such as a search box bound to the URL, returned as
  `[draft, setDraft, flush]` and committed back through `commit` once it
  has stood unchanged for `delay` milliseconds. A change of `value` from
  outside replaces the draft and drops a waiting commit, while the
  hook's own commit arriving late, as a router's navigation rendered in
  a transition does, keeps the typing that went on meanwhile. A draft
  equal to `value`, or already on its way, is not committed. `flush`
  commits a waiting draft at once, and a waiting commit is dropped when
  the component unmounts. `setDraft` takes a value or an updater;
  `setDraft` and `flush` keep one identity, the newest `commit` is
  called without restarting the wait, and function values are stored as
  data.

## 0.21.0

### Minor Changes

- 416a888: Add `useControllableState({ value, defaultValue, onChange })`: state
  that a component keeps for itself until its parent passes a `value`,
  returned as `[value, setValue]` like `useState`. It is the
  controlled-or-uncontrolled pattern behind a component library's
  inputs, tabs, and disclosures. `setValue` calls `onChange` in the
  event that made the change, controlled or not, so React renders the
  parent and the component in one pass, and does not call it when the
  value is unchanged. Updaters called in one event see each other's
  results in both modes, and a change the parent declines is forgotten
  at the next render. `setValue` keeps one identity for the component's
  lifetime, and function values are stored as data.

## 0.20.1

### Patch Changes

- 10cd356: Internal only: the source now meets eslint-plugin-unicorn's
  recommended rules, with no change to any public API or behavior. The
  hooks reach browser globals through `globalThis` where an API is not
  specific to a window, and the type parameter of `DebouncedCallback`
  and `ThrottledCallback` is now named `Arguments` (was `Args`) in the
  declaration files.

## 0.20.0

### Minor Changes

- c586e8c: **Breaking:** `useHydrated` is renamed `useIsHydrated`, and its
  subpath export `@goodnight-dev/react-hooks/useHydrated` is now
  `@goodnight-dev/react-hooks/useIsHydrated`. Its behavior is unchanged;
  update the import and the call. The new name puts the hook's boolean
  as a question, with an `is` prefix, the way React names its own
  (`isPending`).

### Patch Changes

- 3f01701: Internal only: the source now meets stricter lint and TypeScript
  settings, with no change to any public API, type, or behavior. The
  declaration files list union members and interface properties in
  sorted order (`CopyStatus` reads `'copied' | 'error' | 'idle'`), and
  they are now generated with isolated declarations.

## 0.19.0

### Minor Changes

- e8b31af: Add `useCloseRequest(onCloseRequest)`: calls `onCloseRequest` when the user asks
  to close whatever is on top, with Escape on a keyboard or the back gesture on
  Android. It uses the browser's `CloseWatcher` where there is one, sharing the
  browser's order with native modal dialogs and popovers, and listens for Escape
  itself elsewhere. Each request goes to the most recently enabled hook, so one
  Escape closes a menu inside a dialog and leaves the dialog open. An Escape that
  another handler canceled is not a request, and without `CloseWatcher`, neither
  is one that belongs to an IME composition. `undefined` disables it. Pairs with
  `useClickOutside`.
- 26d32c5: Add `useNow(interval)`: reads the current time through `useSyncExternalStore`,
  floored to a multiple of `interval` and updated on each boundary (on the second
  for `1000`, on the minute for `60_000`). It is `undefined` on the server and
  during hydration, so a server-rendered time can never mismatch the client's.
  Every reader of an interval shares one timer and updates in the same render, the
  clock ticks at once when a hidden page is shown again, and an `interval` that is
  not a positive, finite number throws a `RangeError`.

## 0.18.0

### Minor Changes

- bf56422: Add `useCopyToClipboard(options?)`: returns `[status, copy]`. `copy(text)`
  writes `text` with the async Clipboard API and resolves to whether it worked,
  without ever rejecting. `status` is `'idle'`, `'copied'`, or `'error'` for the
  latest copy, so a slow failure from an earlier copy cannot overwrite a later
  success. `resetAfter` returns the status to `'idle'` that many milliseconds
  after each copy. There is no `execCommand` fallback: on a page that is not a
  secure context, every copy reports `'error'`. Also exports the `CopyStatus` and
  `CopyToClipboardOptions` types.

## 0.17.0

### Minor Changes

- d124fe1: Add `useClickOutside(onClickOutside)`: calls `onClickOutside` when the user
  presses anywhere outside the elements you spread its returned handler on,
  usually a menu's trigger and panel. Inside means the React tree, so a press in a
  portal rendered from the panel counts as inside. It listens for `pointerdown`,
  and a touch waits for its tap, so scrolling the page never dismisses. It starts
  listening one tick after it is enabled, so the press that opens a panel cannot
  close it, and passing `undefined` disables it. Also exports the
  `ClickOutsideHandlers` type.

## 0.16.0

### Minor Changes

- 8c0cfd0: Add `usePrefersReducedMotion()`: whether the user has asked for less motion
  (`prefers-reduced-motion`), live-updating as they change the setting. A thin
  specialization of `useMediaQuery`, so it is `undefined` on the server and during
  hydration, and known on the first render of anything that is not hydrating.
  Treat `undefined` like `true`: start motion only on an explicit `false`
  (`prefersReducedMotion === false`), so nobody who asked for less motion gets it
  while the setting is still unknown.

## 0.15.0

### Minor Changes

- 94f4da3: Add `usePrevious(value)`: the value from before its most recent change, or
  `undefined` until it first changes. Unrelated re-renders leave the answer alone,
  so it reports the previous _value_, not the previous render's. It stores the
  history in React state and records changes during render, the pattern the React
  docs give for this. Unlike the common version that reads a ref during render, it
  passes the React Compiler's lint rules and ignores renders that React abandons.
  Values are compared with `Object.is`.

### Patch Changes

- c1f006e: Fix `useDebouncedValue` for function values. A function passed as `value` was
  called as `useState`'s lazy initializer on the first render, and the next one
  was called as a state updater when the debounce settled, so the hook returned
  the function's result instead of the function. Both writes now wrap the value,
  so a function is returned as-is and never called.

## 0.14.0

### Minor Changes

- ebb6475: Add `useHydrated()` — whether the app has hydrated, for gating output only the
  client can produce (such as dates in the reader's locale and time zone) without
  a hydration mismatch. Returns `false` on the server and during the hydration
  render, then `true`. Backed by `useSyncExternalStore`, so a client-only render,
  or a component that mounts after hydration, gets `true` on its first render
  instead of rendering a fallback first, as the common `useEffect` + `useState`
  version does on every mount.

## 0.13.0

### Minor Changes

- b243bfe: Add `useHoverPrefetch(prefetch, delay?)` — warm a destination before the user
  commits to it. Returns stable `onMouseEnter` / `onMouseLeave` / `onFocus` /
  `onBlur` handlers to spread onto a link or card: once hover or keyboard focus
  has rested for `delay` ms (default `100`), `prefetch` runs; leaving or blurring
  first cancels it. Built on `useDebouncedCallback`. Skips the prefetch when the
  browser reports `Save-Data`, treats an `undefined` prefetch as disabled, and
  fires on every settled intent (deduplication is left to the caller's cache).
  Also exports the `HoverPrefetchHandlers` type.

## 0.12.0

### Minor Changes

- 7ceaa8d: Add `useIntersectionObserver` and `useResizeObserver` — the package's first
  element-scoped subscription hooks. Each returns `[ref, value]`: a callback ref
  to attach to an element (`<div ref={ref}>`) plus the observed value — an
  `IntersectionObserverEntry | undefined` for intersection, or an `ElementSize`
  (`{ width, height }`, content box) `| undefined` for size. Both are backed by
  `useSyncExternalStore` with the attached element tracked in state (so they
  re-observe when it changes), and the value is `undefined` on the server and
  until the first observation. Also exports the `ElementSize` type.

## 0.11.1

### Patch Changes

- 793b108: Refactor the timing utilities (`useDebouncedCallback`, `useThrottledCallback`,
  `useInterval`, `useTimeout`) onto a shared internal `useLatestRef` primitive,
  collapsing the `useRef` + sync-effect pair each one hand-rolled. Internal only —
  no change to any public API, type, or behavior, and the existing hook tests pass
  unchanged. `useLatestRef` is intentionally **not** exported; see
  use-latest-ref.md for why a public latest-ref (or `useEventCallback`) was
  declined.

## 0.11.0

### Minor Changes

- d4abc58: Add `useThrottledCallback`, the rate-limiting sibling of `useDebouncedCallback`:
  a stable throttled function (with `cancel()`) that runs `callback` at most once
  per `delay` ms — immediately on the leading edge, then once more at the window's
  end with the latest arguments (leading + trailing). The `callback` is read
  through a ref synced in an effect (concurrent-safe, no stale closures), and a
  non-null timer doubles as the "cooldown open" flag, so the hook needs no
  timestamps. Pure utility: no external store, SSR-safe.

## 0.10.0

### Minor Changes

- c9c5c69: Add `useInterval` and `useTimeout` — declarative `setInterval` / `setTimeout`
  timing utilities. Each takes a callback and a `delay`, where
  `delay: number | null` pauses the interval or cancels the timeout when `null`.
  The callback is read through a ref synced in an effect, so a changing callback
  never restarts the timer or goes stale, and only a `delay` change restarts it —
  the same concurrent-safe latest-ref discipline as `useDebouncedCallback`. Pure
  utilities: no external store, SSR-safe.

## 0.9.0

### Minor Changes

- 46f286a: Add `useDebouncedCallback` and `useDebouncedValue` — the package's first pure
  utility hooks, alongside the existing `useSyncExternalStore` subscriptions.
  
  `useDebouncedCallback(fn, delay)` returns a stable debounced function with a
  `cancel()` method: it collapses a burst of calls into one trailing invocation
  with the latest arguments, reads the newest `fn`/`delay` through refs synced in
  an effect (concurrent-safe, no stale closures), and clears any pending call on
  unmount. `useDebouncedValue(value, delay)` is a thin derivation over it —
  immediate initial value, debounced updates. The README now groups the API into
  subscription and utility families.

## 0.8.0

### Minor Changes

- 39d2e5c: Add `useHash`, a `useSyncExternalStore`-backed hook that reads the URL's
  fragment identifier (`window.location.hash`) and stays in sync on the
  `hashchange` event. Returns `string | undefined` — the raw fragment with its
  leading `#` (or `''` when absent), and `undefined` on the server, where the
  fragment is never sent so it is genuinely unknowable. Read-only by design (set
  the fragment with a native `<a href="#…">` or `location.hash = …`); the fixed,
  primitive-snapshot sibling of `useOnlineStatus` and `usePageVisibility`.

## 0.7.0

### Minor Changes

- fb34bd0: Add `useWindowScroll`, a `useSyncExternalStore`-backed hook that reads the
  window's scroll offset (`window.scrollX` / `scrollY`) as `{ x, y }` and stays in
  sync on a passive `scroll` listener. Each field is `number | undefined` —
  `undefined` on the server and until the client's first read — so a server render
  never guesses an offset. The scroll sibling of `useWindowSize`, and the second
  hook to memoize its compound snapshot with a per-instance cache so the returned
  object's identity only changes when the position does.

## 0.6.0

### Minor Changes

- c7c95fd: Add `usePageVisibility`, a `useSyncExternalStore`-backed hook that reads whether
  the page is currently visible (`document.visibilityState === 'visible'`) and
  stays in sync on the Page Visibility API's `visibilitychange` event. Returns
  `boolean | undefined` — `undefined` on the server and until the client's first
  read — so a server render never guesses the focus of a tab it cannot see. Use it
  to pause off-screen work (polling, video, animation loops) and resume it on
  return. A near-twin of `useOnlineStatus`: one piece of ambient browser state,
  one event, a primitive snapshot.

## 0.5.0

### Minor Changes

- 3267bb2: Add `useMediaQuery`, a `useSyncExternalStore`-backed hook that reads whether a
  CSS media query matches (`window.matchMedia(query).matches`) and stays in sync
  on the query's `change` event. Returns `boolean | undefined` — `undefined` on
  the server and until the client's first read — so a server render never guesses
  a match. It is the general form of a `matchMedia` subscription (breakpoints,
  `prefers-reduced-motion`, pointer/hover capability, `print`, …).
  
  Internally, `useTheme` is now a thin specialization of `useMediaQuery` over
  `'(prefers-color-scheme: dark)'`, dropping its own
  `subscribe`/`getSnapshot`/`getServerSnapshot`. No change to `useTheme`'s public
  API or behavior.

## 0.4.0

### Minor Changes

- 8a629d8: Add `useOnlineStatus`, a `useSyncExternalStore`-backed hook that reads the
  browser's connectivity (`navigator.onLine`) and stays in sync on the `online` /
  `offline` events. Returns `boolean | undefined` — `undefined` on the server and
  until the client's first read — so a server render never guesses a client-only
  value (a deliberate departure from React's own example, which defaults to
  `true`; see `src/use-online-status.md`).

## 0.3.0

### Minor Changes

- 1e2c3c7: Add `useWindowSize`, a `useSyncExternalStore`-backed hook that reads
  the viewport's `width` and `height` and stays in sync on resize. Each
  dimension is `number | undefined` — `undefined` on the server and until the
  client's first measurement — so consumers can destructure immediately and only
  branch on the unknown state where it matters.

### Patch Changes

- 7b85d35: `ThemePreference`'s members are now `readonly`, and `useTheme`
  returns `Readonly<ThemePreference>`. The returned object was never meant to be
  mutated in place; the types now say so. No runtime behavior changes.

## 0.2.0

### Minor Changes

- 9851577: Add `useLocalStorage`, a `useSyncExternalStore`-backed hook for
  reading and writing a JSON-serializable value in `localStorage`, staying in
  sync across tabs.

## 0.1.0

### Minor Changes

- be1960a: Initial bootstrapping and publishing flow, with `useTheme`.
