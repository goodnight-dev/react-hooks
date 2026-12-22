import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useWindowSize } from './use-window-size.js';

interface Size {
  readonly height: number;
  readonly width: number;
}

// The viewport each test starts with.
const VIEWPORT: Size = { height: 720, width: 1_280 };

function resize(size: Size): void {
  setViewport(size);
  globalThis.dispatchEvent(new Event('resize'));
}

// jsdom's window has a fixed size, so this stubs the two dimensions the hook
// reads. `afterEach` puts jsdom's own values back.
function setViewport({ height, width }: Size): void {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
}

describe('useWindowSize', () => {
  it('reflects the initial viewport size', () => {
    setViewport(VIEWPORT);

    const { result } = renderHook(() => useWindowSize());

    expect(result.current).toStrictEqual(VIEWPORT);
  });

  it('updates when the window is resized', () => {
    setViewport(VIEWPORT);

    const { result } = renderHook(() => useWindowSize());

    act(() => {
      resize({ height: 600, width: 800 });
    });

    expect(result.current).toStrictEqual({ height: 600, width: 800 });
  });

  it('updates when only one dimension changes', () => {
    setViewport(VIEWPORT);

    const { result } = renderHook(() => useWindowSize());

    act(() => {
      resize({ height: 600, width: 1_280 });
    });
    expect(result.current).toStrictEqual({ height: 600, width: 1_280 });

    act(() => {
      resize({ height: 600, width: 800 });
    });
    expect(result.current).toStrictEqual({ height: 600, width: 800 });
  });

  it('keeps the same object reference across re-renders when the size has not changed', () => {
    setViewport(VIEWPORT);

    const { rerender, result } = renderHook(() => useWindowSize());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('stops listening after unmount', () => {
    const removeEventListenerSpy = vi.spyOn(globalThis, 'removeEventListener');

    const { unmount } = renderHook(() => useWindowSize());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'resize',
      expect.any(Function),
    );
  });
});
