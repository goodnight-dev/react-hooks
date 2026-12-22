import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useTheme } from './use-theme.js';

// jsdom does not implement matchMedia. This stands in a minimal
// MediaQueryList, typed as the part of one that `useMediaQuery` uses: a single
// `change` listener slot and a `matches` flag the test can flip to simulate the
// OS preference changing.
function mockMatchMedia(isInitiallyMatching: boolean) {
  type ListenerMethod = (type: 'change', handler: EventListener) => void;
  type MediaQueryListPart = Pick<
    MediaQueryList,
    'addEventListener' | 'matches' | 'removeEventListener'
  >;
  let isMatching = isInitiallyMatching;
  let listener: EventListener | undefined;

  const addEventListener = vi.fn<ListenerMethod>(
    (_type: 'change', handler: EventListener): void => {
      listener = handler;
    },
  );
  const removeEventListener = vi.fn<ListenerMethod>(
    (_type: 'change', handler: EventListener): void => {
      if (listener === handler) {
        listener = undefined;
      }
    },
  );

  const mediaQueryList: MediaQueryListPart = {
    addEventListener,
    get matches() {
      return isMatching;
    },
    removeEventListener,
  };

  vi.stubGlobal(
    'matchMedia',
    vi
      .fn<(query: string) => MediaQueryListPart>()
      .mockReturnValue(mediaQueryList),
  );

  return {
    addEventListener,
    fireChange: (doesMatch: boolean): void => {
      isMatching = doesMatch;
      listener?.(new Event('change'));
    },
    removeEventListener,
  };
}

describe('useTheme', () => {
  it('reflects the initial prefers-color-scheme value', () => {
    mockMatchMedia(true);

    const { result } = renderHook(() => useTheme());

    expect(result.current).toStrictEqual({
      isDarkMode: true,
      isLightMode: false,
      theme: 'dark',
    });
  });

  it('updates when the OS preference changes', () => {
    const { fireChange } = mockMatchMedia(false);

    const { result } = renderHook(() => useTheme());
    expect(result.current).toStrictEqual({
      isDarkMode: false,
      isLightMode: true,
      theme: 'light',
    });

    act(() => {
      fireChange(true);
    });

    expect(result.current).toStrictEqual({
      isDarkMode: true,
      isLightMode: false,
      theme: 'dark',
    });
  });

  it('keeps the same object reference across re-renders when the theme has not changed', () => {
    mockMatchMedia(false);

    const { rerender, result } = renderHook(() => useTheme());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('stops listening after unmount', () => {
    const { removeEventListener } = mockMatchMedia(false);

    const { unmount } = renderHook(() => useTheme());
    unmount();

    expect(removeEventListener).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    );
  });
});
