import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTheme } from './use-theme.js';

// jsdom does not implement matchMedia. This stands in a minimal
// MediaQueryList: a single `change` listener slot and a `matches` flag the
// test can flip to simulate the OS preference changing.
function mockMatchMedia(isInitiallyMatching: boolean) {
  type ChangeListener = (event: MediaQueryListEvent) => void;
  let isMatching = isInitiallyMatching;
  let listener: ChangeListener | undefined;

  const addEventListener = vi.fn(
    (_type: 'change', handler: ChangeListener): void => {
      listener = handler;
    },
  );
  const removeEventListener = vi.fn(
    (_type: 'change', handler: ChangeListener): void => {
      if (listener === handler) {
        listener = undefined;
      }
    },
  );

  const mediaQueryList = {
    addEventListener,
    get matches() {
      return isMatching;
    },
    removeEventListener,
  } as unknown as MediaQueryList;

  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mediaQueryList));

  return {
    addEventListener,
    fireChange: (doesMatch: boolean): void => {
      isMatching = doesMatch;
      listener?.({ matches: doesMatch } as MediaQueryListEvent);
    },
    removeEventListener,
  };
}

describe('useTheme', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reflects the initial prefers-color-scheme value', () => {
    mockMatchMedia(true);

    const { result } = renderHook(() => useTheme());

    expect(result.current).toEqual({
      isDarkMode: true,
      isLightMode: false,
      theme: 'dark',
    });
  });

  it('updates when the OS preference changes', () => {
    const { fireChange } = mockMatchMedia(false);

    const { result } = renderHook(() => useTheme());
    expect(result.current).toEqual({
      isDarkMode: false,
      isLightMode: true,
      theme: 'light',
    });

    act(() => {
      fireChange(true);
    });

    expect(result.current).toEqual({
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
