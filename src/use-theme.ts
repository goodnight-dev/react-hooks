import { useMemo } from 'react';

import { useMediaQuery } from './use-media-query.js';

const QUERY = '(prefers-color-scheme: dark)';

/** The color scheme {@link useTheme} reads from `prefers-color-scheme`. */
export type Theme = 'dark' | 'light';

/** The color scheme preference {@link useTheme} returns. */
export interface ThemePreference {
  /** Whether `theme` is `'dark'`; `false` while it is `undefined`. */
  readonly isDarkMode: boolean;
  /** Whether `theme` is `'light'`; `false` while it is `undefined`. */
  readonly isLightMode: boolean;

  /**
   * `'dark'` or `'light'`, or `undefined` before the client has reported its
   * actual preference (always the case during SSR).
   */
  readonly theme: Theme | undefined;
}

/**
 * Read the user's OS-level color scheme preference
 * (`prefers-color-scheme`), and stay in sync as they change it.
 *
 * A thin specialization of {@link useMediaQuery} over
 * `'(prefers-color-scheme: dark)'`, so it inherits that hook's
 * `useSyncExternalStore` backing — safe under concurrent rendering, does not
 * tear. `theme` is `undefined` on the server — and on the client until the
 * first `matchMedia` read commits — render a neutral state for that case
 * rather than branching on `isDarkMode` / `isLightMode`, which are both `false`
 * until `theme` resolves (there are only two real themes, so "both false" is
 * unambiguous evidence that the preference isn't known yet).
 *
 * @returns `theme` plus `isDarkMode` / `isLightMode` convenience booleans.
 * The returned object is memoized, so its identity only changes when `theme`
 * does.
 *
 * @example
 * ```tsx
 * const { theme, isDarkMode } = useTheme();
 * if (theme === undefined) return null; // avoid a flash of the wrong theme
 * return <div data-theme={theme}>{isDarkMode ? '🌙' : '☀️'}</div>;
 * ```
 */
export function useTheme(): Readonly<ThemePreference> {
  const isDark = useMediaQuery(QUERY);

  // `isDark` is already the reference-stable primitive snapshot
  // (`useMediaQuery` returns `boolean | undefined`); this object is *derived*
  // from it, so it needs its own memoization — building it inline would hand
  // back a new identity every render regardless of whether `isDark` changed,
  // defeating consumers that depend on referential equality (a `useEffect`
  // dependency, `React.memo`). Keyed on the primitive, it rebuilds only when
  // the preference actually flips.
  return useMemo((): ThemePreference => {
    if (isDark === undefined) {
      return { isDarkMode: false, isLightMode: false, theme: undefined };
    }
    return {
      isDarkMode: isDark,
      isLightMode: !isDark,
      theme: isDark ? 'dark' : 'light',
    };
  }, [isDark]);
}
