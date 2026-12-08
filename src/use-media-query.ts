import { useCallback, useSyncExternalStore } from 'react';

// There is no `matchMedia` on the server, and no query's result can be known
// there — returning a default (`true` or `false`) is a coin flip that risks a
// hydration mismatch the moment the client's real match differs. `undefined`
// lets a consumer render a neutral first paint and commit only once the client
// has mounted and read the real value. `getServerSnapshot` takes no `query`,
// so — unlike `subscribe` / `getSnapshot` below — it is a shared module-level
// constant rather than a per-call closure.
const getServerSnapshot = (): undefined => undefined;

/**
 * Read whether a CSS media query currently matches
 * (`window.matchMedia(query).matches`), staying in sync as it starts and stops
 * matching.
 *
 * The general form of a `matchMedia` subscription — breakpoints
 * (`'(min-width: 768px)'`), `'(prefers-reduced-motion: reduce)'`, pointer /
 * hover capability, `'print'`, and so on. `useTheme` is this hook specialized
 * to `'(prefers-color-scheme: dark)'`.
 *
 * Backed by `useSyncExternalStore`, so it is safe under concurrent rendering
 * and does not tear. The result is `undefined` on the server — and on the
 * client until the first `matchMedia` read commits — the same "unknown until
 * proven otherwise" contract `useTheme` uses for `theme`: there is no honest
 * value to render for a query the server cannot evaluate, so render a neutral
 * state for `undefined` rather than guessing a match.
 *
 * `query` should be a stable string; changing it re-subscribes to the new
 * query (and re-reads), the same way passing a new `key` to `useLocalStorage`
 * switches keys.
 *
 * @param query - A media query string, exactly as `window.matchMedia` takes it.
 *
 * @returns `true` when the query matches, `false` when it does not, and
 * `undefined` until the client has read the real value (always the case during
 * SSR).
 *
 * @example
 * ```tsx
 * const isWide = useMediaQuery('(min-width: 768px)');
 * if (isWide === undefined) return null; // don't guess a breakpoint before we know
 * return isWide ? <Sidebar /> : <Drawer />;
 * ```
 */
export function useMediaQuery(query: string): boolean | undefined {
  // `subscribe` and `getSnapshot` close over `query`, so they are rebuilt only
  // when it changes — a stable identity across renders is what keeps
  // `useSyncExternalStore` from tearing down and re-subscribing every render
  // (same reason `useLocalStorage` memoizes its `key`-dependent closures). A
  // fresh `MediaQueryList` per `subscribe` call keeps each
  // `addEventListener` / `removeEventListener` pair symmetric, so multiple
  // components (or a changed `query`) subscribe and clean up independently.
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

  // A primitive `boolean` is already reference-stable across calls, so — unlike
  // `useWindowSize` / `useLocalStorage`, whose object/parsed snapshots need a
  // cache — there is nothing to memoize here.
  const getSnapshot = useCallback(
    (): boolean => globalThis.matchMedia(query).matches,
    [query],
  );

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
