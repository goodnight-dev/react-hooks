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
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useTimeout(fn, DELAY);
    });

    act(() => {
      vi.advanceTimersByTime(DELAY - 1);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not run when the delay is null', () => {
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useTimeout(fn, null);
    });

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it('restarts the countdown when the delay changes', () => {
    // Part of the first delay passes before it changes to a longer one.
    const elapsed = 800;
    const longerDelay = 2_000;
    const fn = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useTimeout(fn, delay);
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
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(elapsed); // longerDelay after the restart
    });
    expect(fn).toHaveBeenCalledTimes(1);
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
    const fn = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useTimeout(fn, DELAY);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
