import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedCallback } from './use-debounced-callback.js';

describe('useDebouncedCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not invoke the callback until the delay elapses', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useDebouncedCallback(fn, 200));

    act(() => {
      result.current('a');
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('a');
  });

  it('collapses a burst of calls into one trailing call with the latest args', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useDebouncedCallback(fn, 200));

    act(() => {
      result.current('a');
      vi.advanceTimersByTime(100);
      result.current('b');
      vi.advanceTimersByTime(100);
      result.current('c');
      vi.advanceTimersByTime(200);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('c');
  });

  it('cancel() drops a pending call', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useDebouncedCallback(fn, 200));

    act(() => {
      result.current('a');
      result.current.cancel();
      vi.advanceTimersByTime(500);
    });

    expect(fn).not.toHaveBeenCalled();
  });

  it('invokes the latest callback, not a stale one', () => {
    const first = vi.fn<(arg: string) => void>();
    const second = vi.fn<(arg: string) => void>();
    const { rerender, result } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, 200),
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });

    act(() => {
      result.current('x');
      vi.advanceTimersByTime(200);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('x');
  });

  it('keeps a stable function identity across renders', () => {
    const { rerender, result } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, 200),
      { initialProps: { cb: vi.fn<(arg: string) => void>() } },
    );
    const first = result.current;

    rerender({ cb: vi.fn<(arg: string) => void>() });

    expect(result.current).toBe(first);
  });

  it('does not invoke the callback after unmount', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 200));

    act(() => {
      result.current('a');
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(fn).not.toHaveBeenCalled();
  });
});
