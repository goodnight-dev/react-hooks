import { useSyncExternalStore } from 'react';

// The "store" here is a fact about the render, not data that changes: is this
// the client rendering on its own terms, or the server (or a hydration pass
// that must reproduce the server's output)? Nothing ever changes after that,
// so there is nothing to listen to. A no-op `subscribe` at module scope keeps
// one stable identity, so React never re-subscribes.
const unsubscribe = (): void => {
  // Nothing was subscribed, so there is nothing to release.
};
const subscribe = (): (() => void) => unsubscribe;

// The whole hook is the gap between these two snapshots. React renders with
// `getServerSnapshot` on the server and for the hydration render — so the
// hydrated markup matches the server's exactly — then sees that
// `getSnapshot` disagrees and re-renders once with it. Any render that is not
// hydrating (a client-only app, or a component mounting after hydration) reads
// `getSnapshot` straight away.
const getSnapshot = (): boolean => true;

// Unlike every other subscription hook in this package, the server value is
// `false`, not `undefined`: "has the client hydrated?" has a known answer
// during server rendering (no), so `false` is a fact, not a guessed default.
const getServerSnapshot = (): boolean => false;

/**
 * Read whether the app has hydrated — whether it is safe to render output that
 * only the client can produce, without a hydration mismatch.
 *
 * `false` on the server and during the hydration render; `true` once React has
 * hydrated, after which the component re-renders once with it. Anything that
 * renders without hydrating — a client-only (`createRoot`) app, or a component
 * that mounts after hydration, such as on a client-side navigation — gets
 * `true` on its very first render, with no fallback pass.
 *
 * That last point is why it is backed by `useSyncExternalStore` (with a store
 * that never changes) rather than the common
 * `useEffect(() => setMounted(true), [])`: the effect version starts at
 * `false` on _every_ mount, so it renders — and usually paints — the fallback
 * each time a component mounts, long after hydration is over. This version
 * only pays for the switch where it is unavoidable, at hydration.
 *
 * Reach for it to gate output that differs between server and client and has
 * no hook of its own: a date formatted in the reader's locale and time zone, a
 * browser-only widget. For a single browser value, prefer that value's hook
 * (`useMediaQuery`, `useWindowSize`, …) — they already return `undefined` until
 * the client knows.
 *
 * @returns `true` once the client is rendering on its own terms; `false` on the
 * server and during hydration.
 *
 * @example
 * ```tsx
 * function LocalTime({ iso }: { iso: string }) {
 *   const isHydrated = useIsHydrated();
 *   // The server's locale and time zone are not the reader's: render the
 *   // neutral ISO string until the client takes over.
 *   return (
 *     <time dateTime={iso}>
 *       {isHydrated ? new Date(iso).toLocaleString() : iso}
 *     </time>
 *   );
 * }
 * ```
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
