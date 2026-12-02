import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useThrottledCallback } from './use-throttled-callback.js';

describe('useThrottledCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('invokes on the leading edge immediately', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, 1000));

    act(() => {
      result.current('a');
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('throttles calls within the window, then runs a trailing call with the latest args', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, 1000));

    act(() => {
      result.current('a'); // leading — fires now
      vi.advanceTimersByTime(200);
      result.current('b'); // within window — schedules trailing
      vi.advanceTimersByTime(200);
      result.current('c'); // within window — updates the trailing args
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith('a');

    act(() => {
      vi.advanceTimersByTime(600); // reach the end of the 1000ms window
    });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith('c');
  });

  it('allows another leading call once the window elapses', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, 1000));

    act(() => {
      result.current('a');
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      result.current('b');
    });

    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, 'a');
    expect(fn).toHaveBeenNthCalledWith(2, 'b');
  });

  it('cancel() drops a pending trailing call', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useThrottledCallback(fn, 1000));

    act(() => {
      result.current('a'); // leading
      vi.advanceTimersByTime(200);
      result.current('b'); // schedules trailing
      result.current.cancel();
      vi.advanceTimersByTime(2000);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('invokes the latest callback on the trailing call', () => {
    const first = vi.fn<(arg: string) => void>();
    const second = vi.fn<(arg: string) => void>();
    const { result, rerender } = renderHook(
      ({ cb }) => useThrottledCallback(cb, 1000),
      { initialProps: { cb: first } },
    );

    act(() => {
      result.current('a'); // leading — first('a')
      vi.advanceTimersByTime(200);
      result.current('b'); // schedules trailing
    });

    rerender({ cb: second });
    act(() => {
      vi.advanceTimersByTime(1000); // trailing fires
    });

    expect(first).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledWith('a');
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('b');
  });

  it('keeps a stable function identity across renders', () => {
    const { result, rerender } = renderHook(
      ({ cb }) => useThrottledCallback(cb, 1000),
      { initialProps: { cb: vi.fn<(arg: string) => void>() } },
    );
    const first = result.current;

    rerender({ cb: vi.fn<(arg: string) => void>() });

    expect(result.current).toBe(first);
  });

  it('clears a pending trailing call on unmount', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result, unmount } = renderHook(() =>
      useThrottledCallback(fn, 1000),
    );

    act(() => {
      result.current('a'); // leading
      vi.advanceTimersByTime(200);
      result.current('b'); // schedules trailing
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(fn).toHaveBeenCalledTimes(1);
  });
});
