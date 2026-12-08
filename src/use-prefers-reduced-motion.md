# `usePrefersReducedMotion`

> Read whether the user has asked for less motion
> (`prefers-reduced-motion`), and stay in sync as they change it.

## Chosen implementation

```ts
const QUERY = '(prefers-reduced-motion: reduce)';

export function usePrefersReducedMotion(): boolean | undefined {
  return useMediaQuery(QUERY);
}
```

The thinnest specialization of [`useMediaQuery`](./use-media-query.md)
in the package. [`useTheme`](./use-theme.md) at least reshapes its
boolean into a `Theme` label; here there is nothing to derive, so the
hook returns `useMediaQuery`'s `boolean | undefined` untouched. The
subscription mechanics (`useSyncExternalStore`, one `MediaQueryList`
per subscription, `undefined` on the server) live in that hook and its
notes.

The interesting decisions are all about the `undefined`: what the hook
returns before the client has read the setting, and what a consumer
should do with it.

Why this one:

- **The hook reports; the consumer decides.** Like every subscription
  in this package, it returns `undefined` until the client has read
  the real setting, which means on the server and during the hydration
  render
  ([ADR 0003](../docs/adr/0003-ssr-safe-external-store-subscriptions.md)).
  Returning `true` there would state a preference the user may not
  have. The policy for the unknown case is one comparison at the call
  site, `prefersReducedMotion === false`, and the TSDoc prescribes it.
  See alternative #1.
- **The prescribed reading is the opposite of `useTheme`'s.** For a
  theme, "not known yet" calls for a neutral render, because neither
  theme is safe to guess and both are harmless. Motion is asymmetric.
  Holding back an animation from someone who is fine with motion costs
  them a flourish. Animating for someone who asked for less can bring
  on nausea, dizziness, or a migraine; the setting exists largely for
  people with vestibular disorders. So the TSDoc says to treat
  `undefined` like `true`: start motion only on an explicit `false`.
  The tests render exactly that. The server and the hydration render
  show the still version, and motion starts only once the client reads
  `false`, with no hydration mismatch.
- **A client-only render never sees `undefined`.**
  `useSyncExternalStore` uses the server snapshot only on the server
  and while hydrating. A client-only (`createRoot`) app, or a
  component that mounts after hydration, reads the real setting on its
  first render. A test pins this: one render, already `false`. So the
  safe default costs nothing outside the first page load. See
  alternative #1 for the effect-based version, which pays it on every
  mount.
- **The `reduce` query, read directly.**
  `'(prefers-reduced-motion: reduce)'` says what it asks. The negated
  form is fail-safe in browsers that lack the feature, but every
  current engine supports it. See alternative #3.
- **A named hook for a fixed query.** The query string is easy to get
  subtly wrong, and a wrong one fails silently:
  `(prefers-reduced-motion: reduced)` never matches, so it reads as
  "animate" for everyone. A named hook fixes the string once and
  carries the `=== false` reading in its docs, where an inline
  `useMediaQuery` call cannot. See alternative #4.

## Alternatives considered

### 1. Defaulting to `true` in the hook

```ts
const QUERY = '(prefers-reduced-motion: no-preference)';

const [prefersReducedMotion, setPrefersReducedMotion] =
  useState(true);
useEffect(() => {
  const mediaQueryList = window.matchMedia(QUERY);
  setPrefersReducedMotion(!mediaQueryList.matches);
  // ...then subscribe to `change`
}, []);
return prefersReducedMotion;
```

- The best-known version of this hook, from Josh W. Comeau's
  [Accessible Animations in React](https://www.joshwcomeau.com/react/prefers-reduced-motion/),
  takes this route for server rendering. It starts at `true`, meaning
  no animation, because the server cannot know the preference, and
  corrects itself in an effect. The safety instinct is the same as
  this hook's. The differences are where the policy lives and when it
  is paid.
- **It reports a guess as a fact.** `true` means "the user prefers
  reduced motion." On the server that is unknown, so the value is only
  right for consumers that use it to gate motion. A settings screen
  that shows the OS preference, or analytics that record it, would
  record a preference nobody expressed. It also hides the moment the
  real answer arrives. A consumer that wants to hold an animated
  component back entirely until it knows cannot tell "unknown" from
  "reduce."
- **It pays on every mount.** This is the `useEffect` + `useState`
  shape that [use-is-hydrated.md § 1](./use-is-hydrated.md) describes.
  State starts at `true` on every mount, so every component that
  mounts long after hydration renders its still version first, commits
  it, and only then switches to the animated one. An entry animation
  starts a frame late on every client-side navigation.
  `useSyncExternalStore` limits the unknown state to the hydration
  render.
- Defaulting to `true` through `useSyncExternalStore` instead
  (`getServerSnapshot` returning `true`) would fix the second problem
  but not the first. The one subscription in this package whose server
  snapshot is not `undefined` is
  [`useIsHydrated`](./use-is-hydrated.md), and its `false` is a known
  fact about the server, not a guess about the user.

### 2. Returning a policy alongside the preference

```ts
return {
  prefersReducedMotion,
  shouldAnimate: prefersReducedMotion === false,
};
```

- Encodes the policy without misreporting the preference, in the
  spirit of `useTheme`'s `isDarkMode` / `isLightMode`. Rejected as a
  second name for one comparison. It would double the surface, need
  `useMemo` to keep the object stable, and hide the rule (`=== false`)
  behind a name a reader has to look up. The comparison is short
  enough to read in place.

### 3. Negating `(prefers-reduced-motion: no-preference)`

```ts
const noPreference = useMediaQuery(
  '(prefers-reduced-motion: no-preference)',
);
return noPreference === undefined ? undefined : !noPreference;
```

- The two queries differ only in a browser that does not support the
  media feature. There, every query on the unknown feature fails to
  match, so the `reduce` query reports `false` (animate) while the
  negated form reports `true` (reduce). That fail-safe is why Comeau's
  version negates `no-preference`. Chrome, Firefox, and Safari have
  all supported `prefers-reduced-motion` since 2019, so today the
  advantage is theoretical, and it costs a double negative at the core
  of the hook. The direct query wins on readability. The tests use a
  `matchMedia` mock that answers only the `reduce` query, so a switch
  to the negated form shows up as failures.

### 4. No hook: `useMediaQuery('(prefers-reduced-motion: reduce)')` inline

- Perfectly correct, and what this hook compiles down to. A library
  hook earns its place by fixing the query string (see the silent
  `reduced` typo above) and by putting the `=== false` reading in the
  TSDoc at the point of use, the same argument that keeps `useTheme`
  as a named specialization.

## Gotchas

- **`!prefersReducedMotion` is the bug.** It is `true` for
  `undefined`, so a server render would animate. Use `=== false` to
  allow motion, or `!== false` to suppress it.
- **Prefer CSS for CSS.** `@media (prefers-reduced-motion: reduce)` in
  a stylesheet applies from the first paint, server-rendered HTML
  included, with no hook and no unknown state. Use the hook for motion
  that JavaScript drives: an autoplaying carousel, a JS animation
  library, `scrollIntoView({ behavior: 'smooth' })`.
- **Reduce, don't necessarily remove.** "Reduced motion" is not "no
  motion." Large movement, parallax, zooms, and autoplay are the
  problem; a short fade usually is not. WCAG 2.3.3 (Animation from
  Interactions) asks that motion triggered by interaction can be
  turned off unless it is essential.
- **It is live.** Users can change the setting while the page is open,
  and the hook re-renders when they do. Derive motion from the current
  value (`autoplay={prefersReducedMotion === false}`) rather than
  reading it once at mount, so a running carousel stops when the
  setting turns on.
