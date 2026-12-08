import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useHoverPrefetch } from './use-hover-prefetch.js';

// The hook's default delay, in milliseconds.
const DEFAULT_DELAY = 100;
// Less than the delay: the pointer or focus leaves before it fires.
const EARLY = 50;
// Long enough for any pending prefetch to have fired.
const LONG_WAIT = 500;

// jsdom has no Network Information API (`navigator.connection` is
// Chromium-only), so the Save-Data tests install a minimal stand-in.
const setSaveData = (isOn: boolean): void => {
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    value: { saveData: isOn },
  });
};

// A link that spreads the hook's handlers, as a consumer would.
function PrefetchLink({ prefetch }: { readonly prefetch: () => void }) {
  const handlers = useHoverPrefetch(prefetch);
  return createElement('a', { href: '/next', ...handlers }, 'Next');
}

describe('useHoverPrefetch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Vitest globals are off, so Testing Library cannot register its own
    // auto-cleanup; unmount the rendered trees explicitly.
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'connection');
  });

  it('prefetches once the pointer has rested for the default 100 ms', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY - 1);
    });
    expect(prefetch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('prefetches on keyboard focus, not only on hover', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onFocus();
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending prefetch when the pointer leaves early', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(EARLY);
      result.current.onMouseLeave();
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(prefetch).not.toHaveBeenCalled();
  });

  it('cancels a pending prefetch on blur', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onFocus();
      vi.advanceTimersByTime(EARLY);
      result.current.onBlur();
      vi.advanceTimersByTime(LONG_WAIT);
    });

    expect(prefetch).not.toHaveBeenCalled();
  });

  it('collapses overlapping intent into a single prefetch', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      result.current.onFocus();
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('honors a custom delay', () => {
    const customDelay = 300;
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() =>
      useHoverPrefetch(prefetch, customDelay),
    );

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(customDelay - 1);
    });
    expect(prefetch).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('prefetches again on a later hover, leaving deduplication to the caller', () => {
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY);
      result.current.onMouseLeave();
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    // One prefetch for each hover.
    expect(prefetch.mock.calls).toStrictEqual([[], []]);
  });

  it('calls the latest prefetch, not a stale one', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender, result } = renderHook(
      ({ prefetch }) => useHoverPrefetch(prefetch),
      { initialProps: { prefetch: first } },
    );

    act(() => {
      result.current.onMouseEnter();
    });
    rerender({ prefetch: second });
    act(() => {
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing when prefetch is undefined', () => {
    const { result } = renderHook(() => useHoverPrefetch(undefined));

    expect(() => {
      act(() => {
        result.current.onMouseEnter();
        result.current.onFocus();
        vi.advanceTimersByTime(DEFAULT_DELAY);
      });
    }).not.toThrow();
  });

  it('drops a pending prefetch that is disabled before it fires', () => {
    const prefetch = vi.fn<() => void>();
    const initialProps: { fn: (() => void) | undefined } = { fn: prefetch };
    const { rerender, result } = renderHook(({ fn }) => useHoverPrefetch(fn), {
      initialProps,
    });

    act(() => {
      result.current.onMouseEnter();
    });
    rerender({ fn: undefined });
    act(() => {
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).not.toHaveBeenCalled();
  });

  it('skips the prefetch when the user has turned on Save-Data', () => {
    setSaveData(true);
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).not.toHaveBeenCalled();
  });

  it('prefetches when the Network Information API reports Save-Data off', () => {
    setSaveData(false);
    const prefetch = vi.fn<() => void>();
    const { result } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).toHaveBeenCalledTimes(1);
  });

  it('returns the same handlers object across renders', () => {
    const { rerender, result } = renderHook(
      ({ prefetch }) => useHoverPrefetch(prefetch),
      { initialProps: { prefetch: vi.fn<() => void>() } },
    );
    const first = result.current;

    rerender({ prefetch: vi.fn<() => void>() });

    expect(result.current).toBe(first);
  });

  it('does not prefetch after unmounting mid-hover', () => {
    const prefetch = vi.fn<() => void>();
    const { result, unmount } = renderHook(() => useHoverPrefetch(prefetch));

    act(() => {
      result.current.onMouseEnter();
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(DEFAULT_DELAY);
    });

    expect(prefetch).not.toHaveBeenCalled();
  });

  describe('spread onto an element', () => {
    it('responds to real hover and focus events', () => {
      const prefetch = vi.fn<() => void>();
      render(createElement(PrefetchLink, { prefetch }));
      const link = screen.getByRole('link', { name: 'Next' });

      fireEvent.mouseEnter(link);
      act(() => {
        vi.advanceTimersByTime(DEFAULT_DELAY);
      });
      expect(prefetch).toHaveBeenCalledTimes(1);

      fireEvent.mouseLeave(link);
      fireEvent.focus(link);
      act(() => {
        vi.advanceTimersByTime(DEFAULT_DELAY);
      });
      // One more for the focus.
      expect(prefetch.mock.calls).toStrictEqual([[], []]);
    });

    it('cancels on real leave and blur events', () => {
      const prefetch = vi.fn<() => void>();
      render(createElement(PrefetchLink, { prefetch }));
      const link = screen.getByRole('link', { name: 'Next' });

      fireEvent.mouseEnter(link);
      fireEvent.mouseLeave(link);
      fireEvent.focus(link);
      fireEvent.blur(link);
      act(() => {
        vi.advanceTimersByTime(LONG_WAIT);
      });

      expect(prefetch).not.toHaveBeenCalled();
    });
  });
});
