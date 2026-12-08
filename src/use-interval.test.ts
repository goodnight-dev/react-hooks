import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInterval } from './use-interval.js';

// The interval's period under test, in milliseconds.
const PERIOD = 1_000;
// Long enough for several periods to pass.
const LONG_WAIT = 5_000;

describe('useInterval', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls the callback on each interval', () => {
    const callback = vi.fn<() => void>();
    renderHook(() => {
      useInterval(callback, PERIOD);
    });

    expect(callback).not.toHaveBeenCalled();

    const ticks = 3;
    act(() => {
      vi.advanceTimersByTime(PERIOD * ticks);
    });
    expect(callback).toHaveBeenCalledTimes(ticks);
  });

  it('does not run when the delay is null', () => {
    const callback = vi.fn<() => void>();
    renderHook(() => {
      useInterval(callback, null);
    });

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(callback).not.toHaveBeenCalled();
  });

  it('restarts with the new period when the delay changes', () => {
    const shorterPeriod = 500;
    const callback = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useInterval(callback, delay);
      },
      { initialProps: { delay: PERIOD } },
    );

    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    expect(callback).toHaveBeenCalledTimes(1);

    rerender({ delay: shorterPeriod });
    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    // One tick at the first period, then a period's worth at the shorter one.
    expect(callback).toHaveBeenCalledTimes(1 + PERIOD / shorterPeriod);
  });

  it('calls the latest callback without restarting the interval', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ cb }) => {
        useInterval(cb, PERIOD);
      },
      { initialProps: { cb: first } },
    );

    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    expect(first).toHaveBeenCalledTimes(1);

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('stops the interval on unmount', () => {
    const callback = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useInterval(callback, PERIOD);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(callback).not.toHaveBeenCalled();
  });
});
