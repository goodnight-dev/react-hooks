import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTimeout } from './use-timeout.js';

// The timeout's delay under test, in milliseconds.
const DELAY = 1_000;
// Long enough for any pending timeout to have fired.
const LONG_WAIT = 5_000;

describe('useTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls the callback once after the delay', () => {
    const callback = vi.fn<() => void>();
    renderHook(() => {
      useTimeout(callback, DELAY);
    });

    act(() => {
      vi.advanceTimersByTime(DELAY - 1);
    });
    expect(callback).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not run when the delay is null', () => {
    const callback = vi.fn<() => void>();
    renderHook(() => {
      useTimeout(callback, null);
    });

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(callback).not.toHaveBeenCalled();
  });

  it('restarts the countdown when the delay changes', () => {
    // Part of the first delay passes before it changes to a longer one.
    const elapsed = 800;
    const longerDelay = 2_000;
    const callback = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useTimeout(callback, delay);
      },
      { initialProps: { delay: DELAY } },
    );

    act(() => {
      vi.advanceTimersByTime(elapsed);
    });
    // Clears the original timeout and counts fresh from here.
    rerender({ delay: longerDelay });

    // The original timeout would have fired by now.
    act(() => {
      vi.advanceTimersByTime(longerDelay - elapsed);
    });
    expect(callback).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(elapsed); // longerDelay after the restart
    });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls the latest callback', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ cb }) => {
        useTimeout(cb, DELAY);
      },
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(DELAY);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('clears the timeout on unmount', () => {
    const callback = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useTimeout(callback, DELAY);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(callback).not.toHaveBeenCalled();
  });
});
