import { useSyncExternalStore } from 'react';

// `window.location.hash` is the URL's fragment — everything from `#` on, or `''`
// when there is none. The browser fires `hashchange` on `window` whenever it
// changes: following an in-page `#anchor`, a `location.hash = …` assignment, or
// back/forward between fragments. No per-call arguments, so — like
// `useOnlineStatus` and `usePageVisibility` — these closures live at module
// scope and are shared across every hook instance rather than recreated per
// render.
const subscribe = (onStoreChange: () => void): (() => void) => {
  globalThis.addEventListener('hashchange', onStoreChange);
  return () => {
    globalThis.removeEventListener('hashchange', onStoreChange);
  };
};

// A primitive `string` is already reference-stable across calls, so — like the
// other fixed hooks, and unlike `useWindowSize` / `useWindowScroll` (whose
// object snapshots need a cache) — there is nothing to memoize. Returned raw:
// the leading `#` is kept, and it is `''` when the URL has no fragment.
const getSnapshot = (): string => globalThis.location.hash;

// The fragment is never sent to the server — the browser strips everything from
// `#` on before issuing the request — so the server cannot know it, even in
// principle. `undefined` makes that "unknown, and unknowable here" explicit
// rather than guessing `''` (which is a real value meaning "no fragment"),
// keeping this package's "never guess a client-only value on the server"
// contract; see use-hash.md.
const getServerSnapshot = (): undefined => undefined;

/**
 * Read the URL's fragment identifier (`window.location.hash`), staying in sync
 * as it changes via the `hashchange` event.
 *
 * Backed by `useSyncExternalStore`, so it is safe under concurrent rendering
 * and does not tear. The value is `undefined` on the server — and on the client
 * until the first read commits — the same "unknown until proven otherwise"
 * contract the other hooks use. For the fragment this is not just caution: it is
 * never transmitted to the server (the browser drops it before the request), so
 * there is no server-side value to have.
 *
 * Returned raw from `location.hash`: the leading `#` is included (`'#section'`),
 * and it is the empty string `''` when the URL has no fragment — distinct from
 * `undefined`, which means "not known yet." Read-only by design; set the
 * fragment with a native `<a href="#…">` or `location.hash = …` (see
 * use-hash.md for why there is no setter).
 *
 * @returns the fragment including its leading `#`, `''` when there is none, or
 * `undefined` until the client has read the real value (always during SSR).
 *
 * @example
 * ```tsx
 * const hash = useHash(); // '#pricing', '' (no fragment), or undefined (SSR)
 * const section = hash?.slice(1) || 'home'; // '#pricing' -> 'pricing'
 * return <main data-section={section} />;
 * ```
 */
export function useHash(): string | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
