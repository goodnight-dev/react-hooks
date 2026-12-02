import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useTimeout } from './use-timeout.js';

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
      useTimeout(fn, 1000);
    });

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not run when the delay is null', () => {
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useTimeout(fn, null);
    });

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it('restarts the countdown when the delay changes', () => {
    const fn = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useTimeout(fn, delay);
      },
      { initialProps: { delay: 1000 } },
    );

    act(() => {
      vi.advanceTimersByTime(800);
    });
    rerender({ delay: 2000 }); // clears the original, counts fresh from here

    act(() => {
      vi.advanceTimersByTime(1200); // the original would have fired by now
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(800); // 800 + 2000 after the restart
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('calls the latest callback', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ cb }) => {
        useTimeout(cb, 1000);
      },
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('clears the timeout on unmount', () => {
    const fn = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useTimeout(fn, 1000);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
