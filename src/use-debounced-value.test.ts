import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedValue } from './use-debounced-value.js';

// The debounce delay under test, in milliseconds.
const DELAY = 200;
// A pause shorter than the delay, so the value has not settled yet.
const SHORT_PAUSE = 100;

describe('useDebouncedValue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the initial value immediately', () => {
    const { result } = renderHook(() => useDebouncedValue('a', DELAY));

    expect(result.current).toBe('a');
  });

  it('does not update until the value settles for the delay', () => {
    const { rerender, result } = renderHook(
      ({ value }) => useDebouncedValue(value, DELAY),
      { initialProps: { value: 'a' } },
    );
    expect(result.current).toBe('a');

    rerender({ value: 'b' });
    expect(result.current).toBe('a');

    act(() => {
      vi.advanceTimersByTime(DELAY);
    });
    expect(result.current).toBe('b');
  });

  it('reflects only the latest value for rapid changes', () => {
    const { rerender, result } = renderHook(
      ({ value }) => useDebouncedValue(value, DELAY),
      { initialProps: { value: 'a' } },
    );

    rerender({ value: 'b' });
    act(() => {
      vi.advanceTimersByTime(SHORT_PAUSE);
    });
    rerender({ value: 'c' });
    act(() => {
      vi.advanceTimersByTime(DELAY);
    });

    expect(result.current).toBe('c');
  });

  it('returns a function value as-is, never calling it', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender, result } = renderHook(
      ({ value }) => useDebouncedValue(value, DELAY),
      { initialProps: { value: first } },
    );
    expect(result.current).toBe(first);

    rerender({ value: second });
    act(() => {
      vi.advanceTimersByTime(DELAY);
    });

    // React calls a bare function passed to `useState` as a lazy initializer,
    // and one passed to a state setter as an updater. Neither may happen here.
    expect(result.current).toBe(second);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('does not re-render when the settled value is already current', () => {
    const onRender = vi.fn<() => void>();
    renderHook(() => {
      onRender();
      return useDebouncedValue('a', DELAY);
    });

    // The mount effect schedules a set to the same value; React skips it.
    act(() => {
      vi.advanceTimersByTime(DELAY);
    });

    expect(onRender).toHaveBeenCalledTimes(1);
  });
});
