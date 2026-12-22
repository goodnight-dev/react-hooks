import { useCallback, useRef, useSyncExternalStore } from 'react';

/** The window's scroll offset, as {@link useWindowScroll} returns it. */
export interface WindowScroll {
  /**
   * The horizontal scroll offset in CSS pixels (`window.scrollX`), or
   * `undefined` before the client has reported its real position (always the
   * case during SSR).
   */
  readonly x: number | undefined;

  /**
   * The vertical scroll offset in CSS pixels (`window.scrollY`), or `undefined`
   * before the client has reported its real position (always the case during
   * SSR).
   */
  readonly y: number | undefined;
}

// There is no scroll position on the server, and no correct guess for one — a
// default risks a mismatch the moment the client's real offset differs. A
// single constant is enough (rather than allocating `{ x: undefined, y:
// undefined }` per call): the value never changes, so there's nothing to cache
// against. Mirrors useWindowSize's SERVER_SNAPSHOT.
const SERVER_SNAPSHOT: WindowScroll = { x: undefined, y: undefined };

const getServerSnapshot = (): WindowScroll => SERVER_SNAPSHOT;

const subscribe = (onStoreChange: () => void): (() => void) => {
  // `{ passive: true }` promises the handler never calls `preventDefault`, so
  // the browser can scroll without waiting on it — the recommended default for
  // scroll listeners and what keeps a busy subscriber from introducing jank.
  // `removeEventListener` matches on type + listener + capture only (not the
  // passive flag), so the cleanup stays symmetric without repeating the option.
  window.addEventListener('scroll', onStoreChange, { passive: true });
  return () => {
    window.removeEventListener('scroll', onStoreChange);
  };
};

/**
 * Read the window's scroll offset — `x` (`window.scrollX`) and `y`
 * (`window.scrollY`), in CSS pixels — staying in sync as the document is
 * scrolled.
 *
 * Backed by `useSyncExternalStore`, so it is safe under concurrent rendering
 * and does not tear. `x` and `y` are `undefined` on the server — and on the
 * client until the first scroll-store read commits — the same "unknown until
 * proven otherwise" contract `useTheme` uses for `theme`, applied to both
 * fields here since neither has a safe default to guess.
 *
 * The scroll sibling of [`useWindowSize`](./use-window-size.ts): both read one
 * global, compound piece of window state, so both memoize the returned object
 * with a per-instance cache — its identity only changes when the position
 * actually moves.
 *
 * @returns `x` and `y` scroll offsets in CSS pixels, each `undefined` until the
 * client has reported the real position. The returned object is memoized, so
 * its identity only changes when an offset does.
 *
 * @example
 * ```tsx
 * const { y } = useWindowScroll();
 * const showBackToTop = y !== undefined && y > 400;
 * return showBackToTop ? <BackToTopButton /> : null;
 * ```
 */
export function useWindowScroll(): Readonly<WindowScroll> {
  // getSnapshot must return a reference-stable value across calls when nothing
  // changed (see ADR 0003) — `window.scrollX` / `scrollY` are cheap to read,
  // but a fresh `{ x, y }` object literal would allocate a "new" snapshot every
  // call, which `useSyncExternalStore` reads as a change and re-renders on (or
  // loops). Same technique as useWindowSize and useLocalStorage's caches: hold
  // the last snapshot and only replace it when an offset actually changed.
  // Scoped to this hook instance via `useRef`, not module state — see
  // use-window-scroll.md for why a value this small isn't worth sharing.
  const cacheRef = useRef<null | WindowScroll>(null);

  const getSnapshot = useCallback((): WindowScroll => {
    const x = window.scrollX;
    const y = window.scrollY;
    const cache = cacheRef.current;
    if (cache?.x === x && cache.y === y) {
      return cache;
    }
    const next: WindowScroll = { x, y };
    cacheRef.current = next;
    return next;
  }, []);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
