import { useSyncExternalStore } from 'react';

// `document.visibilityState` is a flag the browser maintains; it flips as the
// page moves between the foreground and a background tab or minimized window,
// and the browser fires a single `visibilitychange` event on `document` when it
// does — nothing to poll and no promise to await. No per-call arguments means
// these closures never need rebuilding, so — like `useOnlineStatus` and
// `useTheme` — they live at module scope and are shared across every hook
// instance rather than recreated per render.
const subscribe = (onStoreChange: () => void): (() => void) => {
  document.addEventListener('visibilitychange', onStoreChange);
  return () => {
    document.removeEventListener('visibilitychange', onStoreChange);
  };
};

// A primitive `boolean` is already reference-stable across calls, so — like
// `useOnlineStatus` and `useTheme`, and unlike `useWindowSize` /
// `useLocalStorage` (whose object / parsed snapshots need a cache) — there is
// nothing to memoize here. Read through `visibilityState` rather than
// `document.hidden` so the source of truth is the spec's own enumerated state;
// `=== 'visible'` collapses it to the one bit a consumer usually wants.
const getSnapshot = (): boolean => document.visibilityState === 'visible';

// There is no `document` on the server, and whether the tab will be foregrounded
// when the HTML hydrates is unknowable at server-render time. Returning
// `undefined` rather than a guessed `true` keeps this package's "never guess a
// client-only value on the server" contract, the same one `useOnlineStatus`,
// `useTheme`, and `useWindowSize` follow; see use-page-visibility.md for why an
// optimistic `true` is a guess worth refusing.
const getServerSnapshot = (): undefined => undefined;

/**
 * Read whether the page is currently visible — its tab foregrounded and its
 * window not minimized — staying in sync via the Page Visibility API's
 * `visibilitychange` event.
 *
 * Backed by `useSyncExternalStore`, so it is safe under concurrent rendering
 * and does not tear. The value is `undefined` on the server — and on the client
 * until the first read commits — the same "unknown until proven otherwise"
 * contract `useOnlineStatus` and `useTheme` use: there is no honest value to
 * render for a tab whose focus the server cannot know, so treat `undefined` as
 * a neutral "not yet known" rather than assuming visible.
 *
 * `visibilityState` is the browser's own coarse signal: it reports foreground
 * vs. background/minimized, *not* whether the user is actually looking, whether
 * the window is occluded by another, or whether a visible tab holds input
 * focus. Use it to pause work that is wasteful off-screen — polling, video,
 * animation loops — and resume it on return; reach for the `focus` / `blur`
 * events if you need true input focus instead.
 *
 * @returns `true` when the page is visible, `false` when it is hidden
 * (backgrounded tab or minimized window), and `undefined` until the client has
 * read the real value (always the case during SSR).
 *
 * @example
 * ```tsx
 * const isVisible = usePageVisibility();
 *
 * useEffect(() => {
 *   if (isVisible === undefined) return; // don't start or stop before we know
 *   if (isVisible) resumePolling();
 *   else pausePolling();
 * }, [isVisible]);
 * ```
 */
export function usePageVisibility(): boolean | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
