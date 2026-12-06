import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNow } from './use-now.js';

// Noon UTC on 2026-01-01, a whole hour, so the offsets below read as times on a
// clock face: `NOON + 400` is 12:00:00.400.
const NOON = Date.UTC(2026, 0, 1, 12);

// Reports the hook's value on every render, so a test can assert the exact
// sequence of renders.
function Probe({
  onRender,
}: {
  readonly onRender: (now: number | undefined) => void;
}) {
  const now = useNow(1000);
  onRender(now);
  return createElement(
    'time',
    null,
    now === undefined ? 'unknown' : String(now),
  );
}

// jsdom implements `document.visibilityState` as a read-only getter on
// `Document.prototype`, so this installs an own getter the test controls and
// fires the real `visibilitychange` event. `afterEach` deletes the override.
function mockVisibility() {
  let visible = true;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: (): DocumentVisibilityState => (visible ? 'visible' : 'hidden'),
  });
  return {
    hide: (): void => {
      visible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show: (): void => {
      visible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('useNow', () => {
  const roots: Root[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOON + 400);
  });

  afterEach(() => {
    // Unmount while the fake timers are still installed, so every clock clears
    // its own timer and the next test starts with none running.
    act(() => {
      for (const root of roots.splice(0)) {
        root.unmount();
      }
    });
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (document as { visibilityState?: DocumentVisibilityState })
      .visibilityState;
    document.body.innerHTML = '';
  });

  it('returns the current time, floored to the interval', () => {
    const { result } = renderHook(() => useNow(1000));

    expect(result.current).toBe(NOON);
  });

  it('floors to the minute for a minute-long interval', () => {
    vi.setSystemTime(NOON + 42_400);

    const { result } = renderHook(() => useNow(60_000));

    expect(result.current).toBe(NOON);
  });

  it('ticks on each boundary, not a whole interval after mounting', () => {
    const { result } = renderHook(() => useNow(1000));

    act(() => {
      vi.advanceTimersByTime(599);
    });
    expect(result.current).toBe(NOON);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(NOON + 1000);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(NOON + 2000);
  });

  it('shares one timer among the readers of an interval', () => {
    const first = renderHook(() => useNow(1000));
    const second = renderHook(() => useNow(1000));
    expect(vi.getTimerCount()).toBe(1);

    renderHook(() => useNow(60_000));
    expect(vi.getTimerCount()).toBe(2);

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(first.result.current).toBe(NOON + 1000);
    expect(second.result.current).toBe(NOON + 1000);
  });

  it('keeps ticking for the readers that remain, and stops after the last', () => {
    const first = renderHook(() => useNow(1000));
    const second = renderHook(() => useNow(1000));

    first.unmount();
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(second.result.current).toBe(NOON + 1000);
    expect(vi.getTimerCount()).toBe(1);

    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads the current time when it mounts while no clock is running', () => {
    renderHook(() => useNow(1000)).unmount();

    // Ten seconds pass with no reader mounted, so no clock runs to track them.
    vi.setSystemTime(NOON + 10_400);
    const { result } = renderHook(() => useNow(1000));

    expect(result.current).toBe(NOON + 10_000);
  });

  it("moves to the new interval's clock when the interval changes", () => {
    vi.setSystemTime(NOON + 30_400);
    const { result, rerender } = renderHook(
      ({ interval }) => useNow(interval),
      { initialProps: { interval: 1000 } },
    );
    expect(result.current).toBe(NOON + 30_000);

    rerender({ interval: 60_000 });
    expect(result.current).toBe(NOON);
    expect(vi.getTimerCount()).toBe(1);

    // The next tick is the minute's boundary, not the next second's.
    act(() => {
      vi.advanceTimersToNextTimer();
    });
    expect(Date.now()).toBe(NOON + 60_000);
    expect(result.current).toBe(NOON + 60_000);
  });

  it('ticks at once when the page is shown again', () => {
    const { hide, show } = mockVisibility();
    const { result } = renderHook(() => useNow(1000));

    act(() => {
      hide();
    });
    // While the page is hidden, its throttled timer lags: the wall clock moves
    // on and no tick arrives.
    vi.setSystemTime(NOON + 5_400);
    expect(result.current).toBe(NOON);

    act(() => {
      show();
    });
    expect(result.current).toBe(NOON + 5_000);
    // The tick re-aims the timer at the next boundary rather than adding one.
    expect(vi.getTimerCount()).toBe(1);
  });

  it('stops listening for visibility changes after the last reader unmounts', () => {
    const { show } = mockVisibility();
    renderHook(() => useNow(1000)).unmount();

    act(() => {
      show();
    });

    // A clock still listening would tick, and schedule its next tick.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is undefined during server rendering', () => {
    const onRender = vi.fn<(now: number | undefined) => void>();

    const html = renderToString(createElement(Probe, { onRender }));

    expect(onRender.mock.calls).toStrictEqual([[undefined]]);
    expect(html).toContain('unknown');
  });

  it('hydrates as undefined, then renders the time, without a mismatch', () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(
      createElement(Probe, { onRender: vi.fn() }),
    );
    document.body.appendChild(container);
    const onRender = vi.fn<(now: number | undefined) => void>();
    const onRecoverableError = vi.fn();

    act(() => {
      roots.push(
        hydrateRoot(container, createElement(Probe, { onRender }), {
          onRecoverableError,
        }),
      );
    });

    expect(onRender.mock.calls).toStrictEqual([[undefined], [NOON]]);
    expect(container.textContent).toBe(String(NOON));
    expect(onRecoverableError).not.toHaveBeenCalled();
  });

  it('renders the time on the first render when nothing is hydrating', () => {
    const onRender = vi.fn<(now: number | undefined) => void>();

    render(createElement(Probe, { onRender }));

    expect(onRender.mock.calls).toStrictEqual([[NOON]]);
  });

  it('runs one clock under StrictMode', () => {
    const onRender = vi.fn<(now: number | undefined) => void>();
    render(createElement(StrictMode, null, createElement(Probe, { onRender })));
    expect(vi.getTimerCount()).toBe(1);

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onRender).toHaveBeenLastCalledWith(NOON + 1000);
  });

  it.each([0, -1000, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws a RangeError for an interval of %s',
    (interval) => {
      // React reports the error from the failed render as well as throwing it.
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(() => renderHook(() => useNow(interval))).toThrow(RangeError);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
