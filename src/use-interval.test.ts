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
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useInterval(fn, PERIOD);
    });

    expect(fn).not.toHaveBeenCalled();

    const ticks = 3;
    act(() => {
      vi.advanceTimersByTime(PERIOD * ticks);
    });
    expect(fn).toHaveBeenCalledTimes(ticks);
  });

  it('does not run when the delay is null', () => {
    const fn = vi.fn<() => void>();
    renderHook(() => {
      useInterval(fn, null);
    });

    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it('restarts with the new period when the delay changes', () => {
    const shorterPeriod = 500;
    const fn = vi.fn<() => void>();
    const { rerender } = renderHook(
      ({ delay }) => {
        useInterval(fn, delay);
      },
      { initialProps: { delay: PERIOD } },
    );

    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    expect(fn).toHaveBeenCalledTimes(1);

    rerender({ delay: shorterPeriod });
    act(() => {
      vi.advanceTimersByTime(PERIOD);
    });
    // One tick at the first period, then a period's worth at the shorter one.
    expect(fn).toHaveBeenCalledTimes(1 + PERIOD / shorterPeriod);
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
    const fn = vi.fn<() => void>();
    const { unmount } = renderHook(() => {
      useInterval(fn, PERIOD);
    });

    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
