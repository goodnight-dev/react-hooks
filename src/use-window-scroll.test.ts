import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWindowScroll } from './use-window-scroll.js';

interface Position {
  readonly x: number;
  readonly y: number;
}

// jsdom exposes `window.scrollX` / `scrollY` as read-only getters pinned to 0,
// so this installs configurable own-property getters over them that the test
// controls, and fires the real `scroll` event the hook subscribes to.
// `afterEach` deletes the overrides, revealing jsdom's getters again.
function mockScroll(initial: Position) {
  let position = initial;
  Object.defineProperties(globalThis, {
    scrollX: {
      configurable: true,
      get: () => position.x,
    },
    scrollY: {
      configurable: true,
      get: () => position.y,
    },
  });
  return {
    scrollTo: (next: Position): void => {
      position = next;
      globalThis.dispatchEvent(new Event('scroll'));
    },
  };
}

describe('useWindowScroll', () => {
  afterEach(() => {
    delete (globalThis as { scrollX?: number }).scrollX;
    delete (globalThis as { scrollY?: number }).scrollY;
  });

  it('reflects the initial scroll position', () => {
    mockScroll({ x: 40, y: 120 });

    const { result } = renderHook(() => useWindowScroll());

    expect(result.current).toStrictEqual({ x: 40, y: 120 });
  });

  it('updates when the window is scrolled', () => {
    const { scrollTo } = mockScroll({ x: 40, y: 120 });

    const { result } = renderHook(() => useWindowScroll());

    act(() => {
      scrollTo({ x: 0, y: 500 });
    });

    expect(result.current).toStrictEqual({ x: 0, y: 500 });
  });

  it('updates when only one offset changes', () => {
    const { scrollTo } = mockScroll({ x: 40, y: 120 });

    const { result } = renderHook(() => useWindowScroll());

    act(() => {
      scrollTo({ x: 40, y: 500 });
    });
    expect(result.current).toStrictEqual({ x: 40, y: 500 });

    act(() => {
      scrollTo({ x: 0, y: 500 });
    });
    expect(result.current).toStrictEqual({ x: 0, y: 500 });
  });

  it('keeps the same object reference across re-renders when the position has not changed', () => {
    mockScroll({ x: 40, y: 120 });

    const { rerender, result } = renderHook(() => useWindowScroll());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('stops listening after unmount', () => {
    mockScroll({ x: 0, y: 0 });
    const removeEventListenerSpy = vi.spyOn(globalThis, 'removeEventListener');

    const { unmount } = renderHook(() => useWindowScroll());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'scroll',
      expect.any(Function),
    );
  });
});
