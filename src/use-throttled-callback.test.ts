import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useThrottledCallback } from './use-throttled-callback.js';

// The throttle delay under test: one call per window this many milliseconds
// long.
const DELAY = 1_000;
// The time between calls inside one window.
const GAP = 200;
// Long enough for any pending trailing call to have run.
const LONG_WAIT = 2_000;

describe('useThrottledCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('invokes on the leading edge immediately', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, DELAY));

    act(() => {
      result.current('a');
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('throttles calls within the window, then runs a trailing call with the latest args', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, DELAY));

    act(() => {
      result.current('a'); // leading — fires now
      vi.advanceTimersByTime(GAP);
      result.current('b'); // within window — schedules trailing
      vi.advanceTimersByTime(GAP);
      result.current('c'); // within window — updates the trailing args
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith('a');

    act(() => {
      vi.advanceTimersByTime(DELAY - GAP - GAP); // reach the end of the window
    });
    expect(fn.mock.calls).toStrictEqual([['a'], ['c']]);
  });

  it('allows another leading call once the window elapses', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, DELAY));

    act(() => {
      result.current('a');
    });
    act(() => {
      vi.advanceTimersByTime(DELAY);
    });
    act(() => {
      result.current('b');
    });

    expect(fn.mock.calls).toStrictEqual([['a'], ['b']]);
  });

  it('cancel() drops a pending trailing call', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, DELAY));

    act(() => {
      result.current('a'); // leading
      vi.advanceTimersByTime(GAP);
      result.current('b'); // schedules trailing
      result.current.cancel();
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('invokes the latest callback on the trailing call', () => {
    const first = vi.fn<(arg: string) => void>();
    const second = vi.fn<(arg: string) => void>();
    const { rerender, result } = renderHook(
      ({ cb }) => useThrottledCallback(cb, DELAY),
      { initialProps: { cb: first } },
    );

    act(() => {
      result.current('a'); // leading — first('a')
      vi.advanceTimersByTime(GAP);
      result.current('b'); // schedules trailing
    });

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(DELAY); // trailing fires
    });

    expect(first).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith('a');
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('b');
  });

  it('keeps a stable function identity across renders', () => {
    const { rerender, result } = renderHook(
      ({ cb }) => useThrottledCallback(cb, DELAY),
      { initialProps: { cb: vi.fn<(arg: string) => void>() } },
    );
    const first = result.current;

    rerender({ cb: vi.fn<(arg: string) => void>() });

    expect(result.current).toBe(first);
  });

  it('clears a pending trailing call on unmount', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result, unmount } = renderHook(() =>
      useThrottledCallback(fn, DELAY),
    );

    act(() => {
      result.current('a'); // leading
      vi.advanceTimersByTime(GAP);
      result.current('b'); // schedules trailing
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(fn).toHaveBeenCalledTimes(1);
  });
});
