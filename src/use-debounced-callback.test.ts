import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedCallback } from './use-debounced-callback.js';

// The debounce delay under test, in milliseconds.
const DELAY = 200;
// A pause shorter than the delay, so the next call restarts the wait.
const SHORT_PAUSE = 100;
// Long enough for any pending call to have run.
const LONG_WAIT = 500;

describe('useDebouncedCallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not invoke the callback until the delay elapses', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useDebouncedCallback(fn, DELAY));

    act(() => {
      result.current('a');
    });
    expect(fn).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(DELAY - 1);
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
    const { result } = renderHook(() => useDebouncedCallback(fn, DELAY));

    act(() => {
      result.current('a');
      vi.advanceTimersByTime(SHORT_PAUSE);
      result.current('b');
      vi.advanceTimersByTime(SHORT_PAUSE);
      result.current('c');
      vi.advanceTimersByTime(DELAY);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('c');
  });

  it('cancel() drops a pending call', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result } = renderHook(() => useDebouncedCallback(fn, DELAY));

    act(() => {
      result.current('a');
      result.current.cancel();
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(fn).not.toHaveBeenCalled();
  });

  it('invokes the latest callback, not a stale one', () => {
    const first = vi.fn<(arg: string) => void>();
    const second = vi.fn<(arg: string) => void>();
    const { rerender, result } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, DELAY),
      { initialProps: { cb: first } },
    );

    rerender({ cb: second });

    act(() => {
      result.current('x');
      vi.advanceTimersByTime(DELAY);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('x');
  });

  it('keeps a stable function identity across renders', () => {
    const { rerender, result } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, DELAY),
      { initialProps: { cb: vi.fn<(arg: string) => void>() } },
    );
    const first = result.current;

    rerender({ cb: vi.fn<(arg: string) => void>() });

    expect(result.current).toBe(first);
  });

  it('does not invoke the callback after unmount', () => {
    const fn = vi.fn<(arg: string) => void>();
    const { result, unmount } = renderHook(() =>
      useDebouncedCallback(fn, DELAY),
    );

    act(() => {
      result.current('a');
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(fn).not.toHaveBeenCalled();
  });
});
