# `useIsHydrated`

> Read whether the app has hydrated — whether it is safe to render
> output that only the client can produce, without a hydration
> mismatch.

## Chosen implementation

```ts
const unsubscribe = (): void => {};
const subscribe = (): (() => void) => unsubscribe;
const getSnapshot = (): boolean => true;
const getServerSnapshot = (): boolean => false;

export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
}
```

The smallest hook in the package, and the purest statement of
[ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md).
There is no browser API behind it and no event to listen to — the
"store" never changes. The entire behavior is the gap between the two
snapshots, and how React treats that gap:

- **On the server,** React calls `getServerSnapshot`: `false`.
- **During hydration,** React also uses `getServerSnapshot`, so the
  hydrated markup reproduces the server's exactly. Once hydrated, it
  notices that `getSnapshot` disagrees and re-renders the component
  once, now `true`.
- **Any render that is not hydrating** — a client-only (`createRoot`)
  app, or a component that mounts after hydration, such as on a
  client-side navigation — reads `getSnapshot` directly: `true` on the
  very first render.

Why this one:

- **The switch happens only where it must, at hydration.** The point
  of a hydration gate is that server and client must agree on the
  first render. That constraint applies to the hydration pass and
  nothing else. A component that mounts later has no server markup to
  match, so making it start at `false` anyway buys nothing and costs a
  fallback render. `useSyncExternalStore` is the one primitive that
  knows the difference — it uses the server snapshot only when
  hydrating — so it pays for the switch exactly once per hydrated
  component, and never after. See alternative #1, the version almost
  everyone writes.
- **A known server answer, not a guessed one.** Every other
  subscription hook in this package returns `undefined` from
  `getServerSnapshot`, because the value it reads (a media query, the
  window size, the URL fragment) is unknowable on the server, and
  guessing risks a mismatch. This hook asks a different question — "is
  the client rendering on its own terms yet?" — and on the server the
  answer is _known_: no. So `false` honors the package rule ("never
  guess a client-only value on the server") rather than breaking it,
  and the return type stays a plain `boolean`. See alternative #3.
- **Module-scope, argument-free closures.** `subscribe`,
  `getSnapshot`, and `getServerSnapshot` take no per-call arguments,
  so they are defined once and shared by every instance — stable
  identities, so React never re-subscribes, the same shape as
  [`useOnlineStatus`](./use-online-status.md).
- **Named for what it answers.** See alternative #5.

## Alternatives considered

### 1. `useEffect` + `useState` (the `useHasMounted` / `useIsClient` pattern)

```ts
const [mounted, setMounted] = useState(false);
useEffect(() => {
  setMounted(true);
}, []);
return mounted;
```

- The version in most codebases and many hook libraries, and it _is_
  correct at hydration: it renders `false` to match the server, then
  `true`. The cost is everywhere else. State starts at `false` on
  **every** mount, so every component that mounts after hydration —
  every client-side navigation, every conditionally shown panel —
  renders the fallback first, commits it, and usually paints it
  (passive effects run after paint) before swapping in the real
  content. That is a visible flash and a wasted render on each mount,
  for the life of the app, to solve a problem that only existed during
  the first page load. It is exactly the `useEffect` + `useState`
  shape ADR 0003 argues against, in its smallest form. The tests pin
  the difference: a component mounted after hydration renders exactly
  once, already `true`.

### 2. Checking `typeof window !== 'undefined'` during render

```ts
const isClient = typeof window !== 'undefined';
return isClient ? <LocalTime /> : <Placeholder />;
```

- The bug this hook exists to prevent. The check is `false` on the
  server and `true` during hydration, so the hydration render
  disagrees with the server markup: a hydration mismatch, which React
  reports and recovers from by throwing away the server HTML up to the
  nearest `<Suspense>` boundary (or the whole root) and rendering that
  part from scratch on the client. It is the right question asked at
  the wrong time — the hydration render must still give the server's
  answer.

### 3. Returning `undefined` on the server, like the rest of the family

- Uniform with the other subscription hooks, but wrong for this one.
  Their `undefined` means "unknown"; here nothing is unknown, and a
  third state would force every consumer to branch on `undefined`
  _and_ `false` for what is a two-state fact. The family's real rule
  is "don't guess," not "return `undefined`"; `false` is the honest
  server answer.

### 4. A module-level flag, or a context provider

- Some libraries track hydration in a module-level
  `let hydrated = false` flipped by an effect after the first commit,
  or in a context value set by an app-level provider. The flag lives
  outside React, so flipping it re-renders nothing, and it is shared
  module state that leaks across roots and tests (see
  [use-window-size.md § 3](./use-window-size.md) for why this package
  avoids shared module state). A provider works, but makes every
  consumer depend on a wrapper being mounted. `useSyncExternalStore`
  gets the same answer from React itself, which already knows whether
  it is hydrating, with no setup.

### 5. Naming: `useIsClient`, `useHasMounted`, `useMounted`, `useHydrated`

- **`useIsClient`** is the most common name, but it is wrong at the
  one moment the hook matters: during the hydration render the code
  _is_ running on the client, yet the hook must return `false`.
  **`useHasMounted` / `useMounted`** describe the effect-based
  implementation rather than the question, and collide with the old
  `isMounted` anti-pattern ("is this component still mounted?", used
  to guard async `setState`), which is a different thing entirely.
- **`useHydrated`**, the name `remix-utils` uses and this hook's first
  name, names the state without saying the answer is yes or no.
  **`useIsHydrated`** puts it as a question, with an `is` prefix, the
  way React names its own booleans (`isPending` from `useTransition`).

## Gotchas

- **It is a blunt gate; prefer a value's own hook.** If the
  client-only thing is one browser value, use that value's hook
  (`useMediaQuery`, `useWindowSize`, `useHash`, …): they return
  `undefined` until the client knows, which is the same protection,
  scoped to the value. Reach for `useIsHydrated` when the difference
  has no hook of its own — locale and time-zone formatting,
  `Math.random()`-seeded output, a browser-only widget.
- **Hydrated components render twice; nothing else does.** The `false`
  → `true` switch is one extra render per hydrated component that
  calls the hook, by design: the hydration render must match the
  server. Components mounted later render once.
- **Render the same fallback on server and client.** The `false`
  branch is what both the server and the hydration pass render, so it
  must not itself depend on the environment — it is the neutral state,
  like `useTheme`'s `undefined` case.
- **It does not mean "effects have run" or "the DOM is ready."** It
  says only that this render is not reproducing server output. For DOM
  measurement, use an effect, a ref, or one of the observer hooks.
