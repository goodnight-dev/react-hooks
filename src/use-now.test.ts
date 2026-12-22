import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import type { Root } from 'react-dom/client';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderServerMarkup } from '../test/render-server-markup.js';

import { useNow } from './use-now.js';

// A time of day on 2026-01-01, UTC, in epoch milliseconds, so the tests read
// like a clock face: `at('12:00:00.400')` is 400 ms past noon.
function at(time: string): number {
  return Date.parse(`2026-01-01T${time}Z`);
}

// Noon is a whole hour, so it falls on the boundary of every interval here.
const NOON = at('12:00:00');
// Each test starts 400 ms into a second, so its first tick is 600 ms away.
const START = at('12:00:00.400');
const TO_NEXT_SECOND = at('12:00:01') - START;
const SECOND = 1_000;
const MINUTE = 60_000;

// jsdom implements `document.visibilityState` as a read-only getter on
// `Document.prototype`, so this installs an own getter the test controls and
// fires the real `visibilitychange` event. `afterEach` deletes the override.
function mockVisibility() {
  let isVisible = true;
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: (): DocumentVisibilityState => (isVisible ? 'visible' : 'hidden'),
  });
  return {
    hide: (): void => {
      isVisible = false;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show: (): void => {
      isVisible = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

// Reports the hook's value on every render, so a test can assert the exact
// sequence of renders.
function Probe({
  onRender,
}: {
  readonly onRender: (now: number | undefined) => void;
}) {
  const now = useNow(SECOND);
  onRender(now);
  return createElement(
    'time',
    null,
    now === undefined ? 'unknown' : String(now),
  );
}

describe('useNow', () => {
  const roots: Root[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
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
    delete (document as { visibilityState?: DocumentVisibilityState })
      .visibilityState;
    document.body.replaceChildren();
  });

  it('returns the current time, floored to the interval', () => {
    const { result } = renderHook(() => useNow(SECOND));

    expect(result.current).toBe(NOON);
  });

  it('floors to the minute for a minute-long interval', () => {
    vi.setSystemTime(at('12:00:42.400'));

    const { result } = renderHook(() => useNow(MINUTE));

    expect(result.current).toBe(NOON);
  });

  it('ticks on each boundary, not a whole interval after mounting', () => {
    const { result } = renderHook(() => useNow(SECOND));

    act(() => {
      vi.advanceTimersByTime(TO_NEXT_SECOND - 1);
    });
    expect(result.current).toBe(NOON);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(at('12:00:01'));

    act(() => {
      vi.advanceTimersByTime(SECOND);
    });
    expect(result.current).toBe(at('12:00:02'));
  });

  it('shares one timer among the readers of an interval', () => {
    const first = renderHook(() => useNow(SECOND));
    const second = renderHook(() => useNow(SECOND));
    expect(vi.getTimerCount()).toBe(1);

    renderHook(() => useNow(MINUTE));
    // One timer for each interval in use: a second and a minute.
    const intervalsInUse = 2;
    expect(vi.getTimerCount()).toBe(intervalsInUse);

    act(() => {
      vi.advanceTimersByTime(TO_NEXT_SECOND);
    });
    expect(first.result.current).toBe(at('12:00:01'));
    expect(second.result.current).toBe(at('12:00:01'));
  });

  it('keeps ticking for the readers that remain, and stops after the last', () => {
    const first = renderHook(() => useNow(SECOND));
    const second = renderHook(() => useNow(SECOND));

    first.unmount();
    act(() => {
      vi.advanceTimersByTime(TO_NEXT_SECOND);
    });
    expect(second.result.current).toBe(at('12:00:01'));
    expect(vi.getTimerCount()).toBe(1);

    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads the current time when it mounts while no clock is running', () => {
    renderHook(() => useNow(SECOND)).unmount();

    // Ten seconds pass with no reader mounted, so no clock runs to track them.
    vi.setSystemTime(at('12:00:10.400'));
    const { result } = renderHook(() => useNow(SECOND));

    expect(result.current).toBe(at('12:00:10'));
  });

  it("moves to the new interval's clock when the interval changes", () => {
    vi.setSystemTime(at('12:00:30.400'));
    const { rerender, result } = renderHook(
      ({ interval }) => useNow(interval),
      { initialProps: { interval: SECOND } },
    );
    expect(result.current).toBe(at('12:00:30'));

    rerender({ interval: MINUTE });
    expect(result.current).toBe(NOON);
    expect(vi.getTimerCount()).toBe(1);

    // The next tick is the minute's boundary, not the next second's.
    act(() => {
      vi.advanceTimersToNextTimer();
    });
    expect(Date.now()).toBe(at('12:01:00'));
    expect(result.current).toBe(at('12:01:00'));
  });

  it('ticks at once when the page is shown again', () => {
    const { hide, show } = mockVisibility();
    const { result } = renderHook(() => useNow(SECOND));

    act(() => {
      hide();
    });
    // While the page is hidden, its throttled timer lags: the wall clock moves
    // on and no tick arrives.
    vi.setSystemTime(at('12:00:05.400'));
    expect(result.current).toBe(NOON);

    act(() => {
      show();
    });
    expect(result.current).toBe(at('12:00:05'));
    // The tick re-aims the timer at the next boundary rather than adding one.
    expect(vi.getTimerCount()).toBe(1);
  });

  it('stops listening for visibility changes after the last reader unmounts', () => {
    const { show } = mockVisibility();
    renderHook(() => useNow(SECOND)).unmount();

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
    const container = renderServerMarkup(
      createElement(Probe, {
        onRender: vi.fn<(now: number | undefined) => void>(),
      }),
    );
    const onRender = vi.fn<(now: number | undefined) => void>();
    const onRecoverableError = vi.fn<(error: unknown) => void>();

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
      vi.advanceTimersByTime(TO_NEXT_SECOND);
    });

    expect(onRender).toHaveBeenLastCalledWith(at('12:00:01'));
  });

  it.each([0, -SECOND, NaN, Infinity])(
    'throws a RangeError for an interval of %s',
    (interval) => {
      // React reports the error from the failed render as well as throwing it.
      vi.spyOn(console, 'error').mockReturnValue(undefined);

      expect(() => renderHook(() => useNow(interval))).toThrow(RangeError);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
