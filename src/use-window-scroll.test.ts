import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWindowScroll } from './use-window-scroll.js';

// jsdom exposes `window.scrollX` / `scrollY` as read-only getters pinned to 0,
// so this installs configurable own-property getters over them that the test
// controls, and fires the real `scroll` event the hook subscribes to.
// `afterEach` deletes the overrides, revealing jsdom's getters again.
function mockScroll(initialX: number, initialY: number) {
  let x = initialX;
  let y = initialY;
  Object.defineProperty(window, 'scrollX', {
    configurable: true,
    get: () => x,
  });
  Object.defineProperty(window, 'scrollY', {
    configurable: true,
    get: () => y,
  });
  return {
    scrollTo: (nextX: number, nextY: number): void => {
      x = nextX;
      y = nextY;
      window.dispatchEvent(new Event('scroll'));
    },
  };
}

describe('useWindowScroll', () => {
  afterEach(() => {
    delete (window as { scrollX?: number }).scrollX;
    delete (window as { scrollY?: number }).scrollY;
    vi.restoreAllMocks();
  });

  it('reflects the initial scroll position', () => {
    mockScroll(40, 120);

    const { result } = renderHook(() => useWindowScroll());

    expect(result.current).toEqual({ x: 40, y: 120 });
  });

  it('updates when the window is scrolled', () => {
    const { scrollTo } = mockScroll(40, 120);

    const { result } = renderHook(() => useWindowScroll());

    act(() => {
      scrollTo(0, 500);
    });

    expect(result.current).toEqual({ x: 0, y: 500 });
  });

  it('keeps the same object reference across re-renders when the position has not changed', () => {
    mockScroll(40, 120);

    const { result, rerender } = renderHook(() => useWindowScroll());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('stops listening after unmount', () => {
    mockScroll(0, 0);
    const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = renderHook(() => useWindowScroll());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'scroll',
      expect.any(Function),
    );
  });
});
