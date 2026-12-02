import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInterval } from './use-interval.js';

describe('useInterval', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls the callback on each interval', () => {
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useInterval(fn, 1000);
    });

    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not run when the delay is null', () => {
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useInterval(fn, null);
    });

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it('restarts with the new period when the delay changes', () => {
    const fn = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useInterval(fn, delay);
      },
      { initialProps: { delay: 1000 } },
    );

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(fn).toHaveBeenCalledTimes(1);

    rerender({ delay: 500 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(fn).toHaveBeenCalledTimes(3); // one 1000ms tick, then two 500ms ticks
  });

  it('calls the latest callback without restarting the interval', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ cb }) => {
        useInterval(cb, 1000);
      },
      { initialProps: { cb: first } },
    );

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(first).toHaveBeenCalledTimes(1);

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('stops the interval on unmount', () => {
    const fn = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useInterval(fn, 1000);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
