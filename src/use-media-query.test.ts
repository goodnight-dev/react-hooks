import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useMediaQuery } from './use-media-query.js';

// jsdom does not implement matchMedia. This stands in a minimal, per-query
// `MediaQueryList`, typed as the part of one that `useMediaQuery` uses: each
// distinct query string gets its own `matches` flag and its own listener set,
// so a test can both flip a query's match state and assert that switching the
// `query` argument unsubscribes the old one and subscribes the new.
function mockMatchMedia(initialMatches: Readonly<Record<string, boolean>>) {
  type MediaQueryListPart = Pick<
    MediaQueryList,
    'addEventListener' | 'matches' | 'removeEventListener'
  >;
  const matches: Record<string, boolean> = { ...initialMatches };
  const listeners = new Map<string, Set<EventListener>>();

  vi.stubGlobal(
    'matchMedia',
    vi.fn<(query: string) => MediaQueryListPart>(
      (query: string): MediaQueryListPart => {
        return {
          addEventListener: (_type: 'change', handler: EventListener): void => {
            const set = listeners.get(query) ?? new Set<EventListener>();
            set.add(handler);
            listeners.set(query, set);
          },
          get matches() {
            return matches[query] ?? false;
          },
          removeEventListener: (
            _type: 'change',
            handler: EventListener,
          ): void => {
            listeners.get(query)?.delete(handler);
          },
        };
      },
    ),
  );

  return {
    activeListenerCount: (query: string): number =>
      listeners.get(query)?.size ?? 0,
    fireChange: (query: string, doesMatch: boolean): void => {
      matches[query] = doesMatch;
      const handlers = listeners.get(query) ?? [];
      for (const handler of handlers) {
        handler(new Event('change'));
      }
    },
  };
}

describe('useMediaQuery', () => {
  it('reflects a matching query', () => {
    mockMatchMedia({ '(min-width: 768px)': true });

    const { result } = renderHook(() => useMediaQuery('(min-width: 768px)'));

    expect(result.current).toBe(true);
  });

  it('reflects a non-matching query', () => {
    mockMatchMedia({ '(min-width: 768px)': false });

    const { result } = renderHook(() => useMediaQuery('(min-width: 768px)'));

    expect(result.current).toBe(false);
  });

  it('updates when the query starts or stops matching', () => {
    const query = '(min-width: 768px)';
    const { fireChange } = mockMatchMedia({ [query]: false });

    const { result } = renderHook(() => useMediaQuery(query));
    expect(result.current).toBe(false);

    act(() => {
      fireChange(query, true);
    });

    expect(result.current).toBe(true);
  });

  it('re-subscribes to the new query when the argument changes', () => {
    const wide = '(min-width: 768px)';
    const reduced = '(prefers-reduced-motion: reduce)';
    const media = mockMatchMedia({ [reduced]: false, [wide]: true });

    const { rerender, result } = renderHook(({ q }) => useMediaQuery(q), {
      initialProps: { q: wide },
    });
    expect(result.current).toBe(true);
    expect(media.activeListenerCount(wide)).toBe(1);

    rerender({ q: reduced });

    expect(result.current).toBe(false);
    expect(media.activeListenerCount(wide)).toBe(0);
    expect(media.activeListenerCount(reduced)).toBe(1);
  });

  it('stops listening after unmount', () => {
    const query = '(min-width: 768px)';
    const media = mockMatchMedia({ [query]: true });

    const { unmount } = renderHook(() => useMediaQuery(query));
    expect(media.activeListenerCount(query)).toBe(1);

    unmount();

    expect(media.activeListenerCount(query)).toBe(0);
  });
});
