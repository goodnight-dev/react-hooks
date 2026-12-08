import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useHash } from './use-hash.js';

// jsdom implements `window.location`, so these tests drive the real
// `location.hash` (a same-document fragment change) and fire the `hashchange`
// event the hook subscribes to. Each test sets the fragment it needs before
// rendering, so there is no between-tests reset that could update a still-mounted
// hook outside `act`.
function setHash(hash: string): void {
  globalThis.location.hash = hash;
  globalThis.dispatchEvent(new Event('hashchange'));
}

describe('useHash', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reflects the initial fragment', () => {
    globalThis.location.hash = '#intro';

    const { result } = renderHook(() => useHash());

    expect(result.current).toBe('#intro');
  });

  it('is an empty string when the URL has no fragment', () => {
    globalThis.location.hash = '';

    const { result } = renderHook(() => useHash());

    expect(result.current).toBe('');
  });

  it('updates when the fragment changes', () => {
    globalThis.location.hash = '#intro';

    const { result } = renderHook(() => useHash());
    expect(result.current).toBe('#intro');

    act(() => {
      setHash('#section-2');
    });

    expect(result.current).toBe('#section-2');
  });

  it('stops listening after unmount', () => {
    const removeEventListenerSpy = vi.spyOn(globalThis, 'removeEventListener');

    const { unmount } = renderHook(() => useHash());
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'hashchange',
      expect.any(Function),
    );
  });
});
