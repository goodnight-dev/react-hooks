# @goodnight-dev/react-hooks

Small, strict, modern React hooks — the ones you end up writing in
every project, packaged the right way.

[![npm](https://img.shields.io/npm/v/@goodnight-dev/react-hooks)](https://www.npmjs.com/package/@goodnight-dev/react-hooks)
[![CI](https://github.com/goodnight-dev/react-hooks/actions/workflows/ci.yml/badge.svg)](https://github.com/goodnight-dev/react-hooks/actions/workflows/ci.yml)
[![docs](https://img.shields.io/badge/docs-online-blue)](https://goodnight-dev.github.io/react-hooks/)

> **Status:** bootstrapping — the packaging, CI, docs, and release
> pipeline are in place; the hook surface is still small and growing.
> As much a showcase of hook-packaging best practices as a hooks
> library.

## Install

```sh
pnpm add @goodnight-dev/react-hooks
```

Requires React `>=19`.

## Two ways to import

```ts
// 1. Barrel — everything from one entry point.
import {
  useLocalStorage,
  useTheme,
} from '@goodnight-dev/react-hooks';

// 2. Subpath — smallest possible import, no barrel involved at all.
import { useLocalStorage } from '@goodnight-dev/react-hooks/useLocalStorage';
import { useTheme } from '@goodnight-dev/react-hooks/useTheme';
```

Both are fully typed, ESM-only, and tree-shakable.

## API

The hooks fall into three families: **subscriptions** that read state
living outside React through `useSyncExternalStore` — SSR-safe, never
guessing a client-only value — a few **pure utilities** that keep
their own timers or state and read nothing outside React, and
**interactions** that respond to what the user does, through event
handlers you spread onto your elements, a function you call from your
own, or a callback the hook calls for you.

### Subscriptions

| Hook                             | Description                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `useTheme()`                     | Reads the OS `prefers-color-scheme`, live-updating on change.                                 |
| `useMediaQuery(query)`           | Reads any CSS media query (`matchMedia`), live-updating — the primitive behind `useTheme`.    |
| `usePrefersReducedMotion()`      | Reads the OS reduce-motion setting (`prefers-reduced-motion`); treat `undefined` as `true`.   |
| `useLocalStorage(key, initial)`  | Reads and writes a JSON-serializable value in `localStorage`, syncing across tabs.            |
| `useWindowSize()`                | Reads the viewport `width` / `height`, live-updating on resize.                               |
| `useWindowScroll()`              | Reads the window scroll offset (`x` / `y`), live-updating on scroll.                          |
| `useOnlineStatus()`              | Reads whether the browser is online (`navigator.onLine`), live-updating.                      |
| `usePageVisibility()`            | Reads whether the page is visible (Page Visibility API), live-updating on tab switch.         |
| `useHash()`                      | Reads the URL fragment (`location.hash`), live-updating on `hashchange`.                      |
| `useIsHydrated()`                | Reads whether the app has hydrated: `false` on the server and while hydrating, then `true`.   |
| `useNow(interval)`               | Reads the current time, ticking on each `interval` boundary; `undefined` on the server.       |
| `useIntersectionObserver(opts?)` | Observes an element's viewport intersection (`IntersectionObserver`); returns `[ref, entry]`. |
| `useResizeObserver()`            | Observes an element's size (`ResizeObserver`); returns `[ref, { width, height }]`.            |

### Utilities

| Hook                              | Description                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| `useDebouncedCallback(fn, delay)` | Debounces a callback into one trailing call after calls stop, with `.cancel()`.     |
| `useDebouncedValue(value, delay)` | Debounces a value — returns it once it has stopped changing for `delay`.            |
| `useDebouncedDraft(v, fn, delay)` | A draft of `v` for an input, committed through `fn` once typing pauses for `delay`. |
| `useThrottledCallback(fn, delay)` | Rate-limits a callback to once per interval (leading + trailing), with `.cancel()`. |
| `useInterval(fn, delay)`          | Runs a callback on an interval; a `null` delay pauses it.                           |
| `useTimeout(fn, delay)`           | Runs a callback once after a delay; a `null` delay cancels it.                      |
| `usePrevious(value)`              | Returns the value from before its last change (`undefined` until it first changes). |
| `useControllableState(opts)`      | Like `useState`, but a parent may control it through `value` and `onChange`.        |

### Interactions

| Hook                              | Description                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| `useClickOutside(fn)`             | Calls `fn` on a press outside the elements you spread it on; portals count as inside. |
| `useCloseRequest(fn)`             | Calls `fn` on Escape or Android's back gesture; the newest enabled hook goes first.   |
| `useCopyToClipboard(opts?)`       | Copies text to the clipboard; returns `[status, copy]` for a "Copied!" label.         |
| `useHoverPrefetch(fn, delay?)`    | Prefetches once hover or focus rests on an element; returns handlers to spread.       |
| `useRemovalFocus(keys, fallback)` | Keeps focus in a list when a removed row leaves: on the next row, else the fallback.  |

```tsx
import {
  useLocalStorage,
  useTheme,
} from '@goodnight-dev/react-hooks';

// Module scope: created once when this file loads, never re-allocated on
// render, so there's nothing to memoize.
const defaultSettings = { seen: false };

function App() {
  const { theme, isDarkMode } = useTheme();
  const [settings, setSettings] = useLocalStorage(
    `users-${userId}`,
    defaultSettings,
  );

  if (theme === undefined) return null; // avoid a flash of the wrong theme
  return (
    <div data-theme={theme}>
      {isDarkMode ? '🌙' : '☀️'}
      <button
        onClick={() => setSettings((s) => ({ ...s, seen: true }))}
      >
        Dismiss
      </button>
    </div>
  );
}
```

See [`src/use-theme.md`](src/use-theme.md),
[`src/use-media-query.md`](src/use-media-query.md),
[`src/use-prefers-reduced-motion.md`](src/use-prefers-reduced-motion.md),
[`src/use-local-storage.md`](src/use-local-storage.md),
[`src/use-window-size.md`](src/use-window-size.md),
[`src/use-window-scroll.md`](src/use-window-scroll.md),
[`src/use-online-status.md`](src/use-online-status.md),
[`src/use-page-visibility.md`](src/use-page-visibility.md),
[`src/use-hash.md`](src/use-hash.md),
[`src/use-is-hydrated.md`](src/use-is-hydrated.md),
[`src/use-now.md`](src/use-now.md),
[`src/use-debounced-callback.md`](src/use-debounced-callback.md),
[`src/use-debounced-value.md`](src/use-debounced-value.md),
[`src/use-debounced-draft.md`](src/use-debounced-draft.md),
[`src/use-interval.md`](src/use-interval.md),
[`src/use-timeout.md`](src/use-timeout.md),
[`src/use-throttled-callback.md`](src/use-throttled-callback.md),
[`src/use-previous.md`](src/use-previous.md),
[`src/use-controllable-state.md`](src/use-controllable-state.md),
[`src/use-click-outside.md`](src/use-click-outside.md),
[`src/use-close-request.md`](src/use-close-request.md),
[`src/use-copy-to-clipboard.md`](src/use-copy-to-clipboard.md),
[`src/use-hover-prefetch.md`](src/use-hover-prefetch.md),
[`src/use-intersection-observer.md`](src/use-intersection-observer.md),
and [`src/use-resize-observer.md`](src/use-resize-observer.md) for the
design rationale behind each.

## Project goals

- 100% TypeScript with declaration files generated for consumers
- Modern ESM only, React `>=19` peer dependency
- SSR-safe and concurrent-safe: subscription hooks read external state
  through `useSyncExternalStore`, never guessing a client-only value
  on the server; the utilities and interactions read nothing outside
  React during render, so they are SSR-trivial
- Strictest practical linting + formatting (typescript-eslint
  `strictTypeChecked`, `eslint-plugin-react-hooks`, Prettier)
- Importable as a whole or by tree-shakable subpath, per hook
- Comprehensive generated API docs
- **Zero third-party runtime dependencies**

## Principles

This repo is opinionated about _how_ the code is written. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the full rationale; in short:

- **SSR-safe and concurrent-safe by default.** External state (browser
  APIs, storage, sockets) is read through `useSyncExternalStore`,
  never `useEffect` + `useState`, so a server render never guesses a
  client-only value. The few pure utilities (debouncing, timers,
  `usePrevious`) have no external state to read — they own their
  timers or state and are SSR-trivial. The interaction hooks
  (`useClickOutside`, `useCloseRequest`, `useCopyToClipboard`,
  `useHoverPrefetch`) respond to events rather than read external
  state, and do nothing during render, so they are SSR-trivial too.
- **Zero third-party runtime dependencies.** Installing this package
  adds nothing to your `node_modules` but our own code — React itself
  is a peer dependency.
- **Per-hook notes.** Hooks carry a sibling `*.md` (repo-only,
  academic) explaining alternative implementations and why we chose
  ours — e.g. [`use-theme.md`](src/use-theme.md).

## Development

This is a [pnpm](https://pnpm.io) project. Requires Node `>=24`.

```sh
pnpm install        # install dependencies
pnpm build          # build the package (tsdown)
pnpm test           # run the test suite (vitest)
pnpm test:coverage  # the test suite, held to the coverage thresholds
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint
pnpm knip           # unused files, exports, and dependencies, and cycles
pnpm format         # prettier --check
pnpm check          # format, lint, knip, build, typecheck, docs, coverage, exports
pnpm docs:build     # generate the API docs site (TypeDoc)
pnpm docs:check     # TypeDoc's validation, every warning an error
```

## Documentation

- **[API reference](https://goodnight-dev.github.io/react-hooks/)** —
  generated from TSDoc comments.
- **[Roadmap](docs/roadmap.md)** — the road to 1.0.0 and what it will
  promise.
- **[`docs/`](docs/README.md)** — recipes (adding a hook, cutting a
  release) and architecture decision records.

## License

[MIT](LICENSE) © Ian Goodnight
