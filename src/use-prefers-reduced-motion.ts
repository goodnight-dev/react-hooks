import { useMediaQuery } from './use-media-query.js';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Read whether the user has asked for less motion — the OS-level "reduce
 * motion" setting, exposed as `prefers-reduced-motion` — and stay in sync as
 * they change it.
 *
 * A thin specialization of {@link useMediaQuery} over
 * `'(prefers-reduced-motion: reduce)'`, like `useTheme`, so it inherits that
 * hook's `useSyncExternalStore` backing: safe under concurrent rendering, and
 * `undefined` on the server and during hydration, until the client has read
 * the real setting.
 *
 * **Treat `undefined` like `true`.** For most values "not known yet" calls for
 * a neutral render (see `useTheme`). Motion is different, because the two
 * possible mistakes are not equal: holding back an animation from someone who
 * is fine with motion costs them a flourish, while animating for someone who
 * asked for less can make them ill (vestibular disorders, migraines). So start
 * motion only once the answer is `false`: `prefersReducedMotion === false`,
 * never `!prefersReducedMotion`, which lets `undefined` through.
 *
 * Reach for it to gate motion that JavaScript drives: an autoplaying carousel,
 * a JS animation library, `scrollIntoView({ behavior: 'smooth' })`. For CSS
 * animations and transitions, use `@media (prefers-reduced-motion: reduce)` in
 * the stylesheet instead — the browser applies it from the first paint, with
 * no hook and no unknown state.
 *
 * @returns `true` when the user prefers reduced motion, `false` when they have
 * not asked for it, and `undefined` until the client has read the setting
 * (always the case on the server and during hydration).
 *
 * @example
 * ```tsx
 * function Hero({ slides }: { slides: readonly Slide[] }) {
 *   const prefersReducedMotion = usePrefersReducedMotion();
 *   // Autoplay only once the client has said motion is fine. `undefined`
 *   // (not known yet) gets the same still carousel as `true`.
 *   return (
 *     <Carousel slides={slides} autoplay={prefersReducedMotion === false} />
 *   );
 * }
 * ```
 */
export function usePrefersReducedMotion(): boolean | undefined {
  return useMediaQuery(QUERY);
}
