import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePageVisibility } from './use-page-visibility.js';

// jsdom implements `document.visibilityState` as a read-only getter on
// `Document.prototype` with no way to flip it, so this installs a configurable
// own-property getter over it that the test controls, and fires the real
// `visibilitychange` event the hook subscribes to. `afterEach` deletes the
// override, revealing jsdom's prototype getter again.
function mockVisibility(isInitiallyVisible: boolean) {
  let isVisible = isInitiallyVisible;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: (): DocumentVisibilityState => (isVisible ? 'visible' : 'hidden'),
  });
  return {
    hide: (): void => {
      isVisible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show: (): void => {
      isVisible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('usePageVisibility', () => {
  afterEach(() => {
    delete (document as { visibilityState?: DocumentVisibilityState })
      .visibilityState;
    vi.restoreAllMocks();
  });

  it('reflects an initially visible page', () => {
    mockVisibility(true);

    const { result } = renderHook(() => usePageVisibility());

    expect(result.current).toBe(true);
  });

  it('reflects an initially hidden page', () => {
    mockVisibility(false);

    const { result } = renderHook(() => usePageVisibility());

    expect(result.current).toBe(false);
  });

  it('updates when the page is hidden and shown again', () => {
    const { hide, show } = mockVisibility(true);

    const { result } = renderHook(() => usePageVisibility());
    expect(result.current).toBe(true);

    act(() => {
      hide();
    });
    expect(result.current).toBe(false);

    act(() => {
      show();
    });
    expect(result.current).toBe(true);
  });

  it('stops listening after unmount', () => {
    mockVisibility(true);
    const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');

    const { unmount } = renderHook(() => usePageVisibility());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function),
    );
  });
});
