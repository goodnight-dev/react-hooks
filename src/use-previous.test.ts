import { act, cleanup, render, renderHook } from '@testing-library/react';
import {
  createElement,
  startTransition,
  StrictMode,
  Suspense,
  use,
  useLayoutEffect,
  useState,
} from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePrevious } from './use-previous.js';

type Report = (value: number, previous: number | undefined) => void;

// The values a test renders `Probe` with, in order.
const FIRST = 1;
const SECOND = 2;
const THIRD = 3;

// Reports what the hook returned on every render (`onRender`) and what each
// commit actually put on screen (`onCommit`), so a test can tell a discarded
// render pass from a committed one.
function Probe({
  onCommit,
  onRender,
  value,
}: {
  readonly onCommit: Report;
  readonly onRender: Report;
  readonly value: number;
}) {
  const previous = usePrevious(value);
  onRender(value, previous);
  useLayoutEffect(() => {
    onCommit(value, previous);
  }, undefined);
  return null;
}

describe('usePrevious', () => {
  afterEach(() => {
    cleanup();
  });

  it('is undefined on the first render', () => {
    const { result } = renderHook(() => usePrevious('a'));

    expect(result.current).toBeUndefined();
  });

  it('returns the value from before the most recent change', () => {
    const { rerender, result } = renderHook(({ value }) => usePrevious(value), {
      initialProps: { value: 'a' },
    });

    rerender({ value: 'b' });
    expect(result.current).toBe('a');

    rerender({ value: 'c' });
    expect(result.current).toBe('b');
  });

  it('keeps its answer across re-renders that leave the value unchanged', () => {
    const { rerender, result } = renderHook(({ value }) => usePrevious(value), {
      initialProps: { value: 'a' },
    });

    rerender({ value: 'b' });
    rerender({ value: 'b' });
    rerender({ value: 'b' });

    // A ref synced after every render would answer 'b' by now: the value from
    // the previous *render*, not the previous *value*.
    expect(result.current).toBe('a');
  });

  it('counts a return to an earlier value as a change', () => {
    const { rerender, result } = renderHook(({ value }) => usePrevious(value), {
      initialProps: { value: 'a' },
    });

    rerender({ value: 'b' });
    rerender({ value: 'a' });

    expect(result.current).toBe('b');
  });

  it('compares with Object.is, so NaN is not a change', () => {
    const { rerender, result } = renderHook(({ value }) => usePrevious(value), {
      initialProps: { value: 1 },
    });

    // With `!==`, NaN would differ from itself on every pass and loop.
    rerender({ value: NaN });
    rerender({ value: NaN });

    expect(result.current).toBe(1);
  });

  it('stores a function value as data, never calling it', () => {
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const { rerender, result } = renderHook(({ value }) => usePrevious(value), {
      initialProps: { value: first },
    });

    rerender({ value: second });

    expect(result.current).toBe(first);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('never commits a new value alongside a stale previous one', () => {
    const onCommit = vi.fn<Report>();
    const { rerender } = render(
      createElement(Probe, {
        onCommit,
        onRender: vi.fn<Report>(),
        value: FIRST,
      }),
    );

    rerender(
      createElement(Probe, {
        onCommit,
        onRender: vi.fn<Report>(),
        value: SECOND,
      }),
    );

    // An effect-based version would commit [2, undefined] first, then
    // re-render: a frame showing the new value without its previous one.
    expect(onCommit.mock.calls).toStrictEqual([
      [FIRST, undefined],
      [SECOND, FIRST],
    ]);
  });

  it('costs one discarded pass per change, and nothing when unchanged', () => {
    const onRender = vi.fn<Report>();
    const { rerender } = render(
      createElement(Probe, {
        onCommit: vi.fn<Report>(),
        onRender,
        value: FIRST,
      }),
    );

    rerender(
      createElement(Probe, {
        onCommit: vi.fn<Report>(),
        onRender,
        value: SECOND,
      }),
    );
    rerender(
      createElement(Probe, {
        onCommit: vi.fn<Report>(),
        onRender,
        value: SECOND,
      }),
    );

    expect(onRender.mock.calls).toStrictEqual([
      [FIRST, undefined],
      // The change: a pass React discards (already giving the right answer),
      // then the re-run it commits.
      [SECOND, FIRST],
      [SECOND, FIRST],
      // The unchanged re-render: a single pass.
      [SECOND, FIRST],
    ]);
  });

  it('gives the same answers under StrictMode double rendering', () => {
    const onCommit = vi.fn<Report>();
    const onRender = vi.fn<Report>();
    const { rerender } = render(
      createElement(
        StrictMode,
        null,
        createElement(Probe, { onCommit, onRender, value: FIRST }),
      ),
    );

    rerender(
      createElement(
        StrictMode,
        null,
        createElement(Probe, { onCommit, onRender, value: SECOND }),
      ),
    );

    // StrictMode calls every component twice per render (and re-runs effects
    // on mount) to expose impure renders. A ref written during render would
    // have answered with the current value by the second call.
    expect(onCommit.mock.calls).toStrictEqual([
      [FIRST, undefined],
      [FIRST, undefined],
      [SECOND, FIRST],
    ]);
  });

  it('ignores a render that never commits', async () => {
    const onCommit = vi.fn<Report>();
    const onRender = vi.fn<Report>();
    let unblock = (): void => undefined;
    /* eslint-disable-next-line unicorn/prefer-promise-with-resolvers --
     * Promise.withResolvers is ES2024, newer than the ES2023 lib that this
     * repository compiles against. */
    const blocked = new Promise<void>((resolve) => {
      unblock = resolve;
    });

    // Suspends while `value` is 2, so a transition to 2 renders `Probe` with
    // 2 and is then abandoned: React keeps showing 1 and never commits it.
    function Gate({ value }: { readonly value: number }) {
      if (value === SECOND) {
        use(blocked);
      }
      return null;
    }
    function App() {
      const [value, setValue] = useState(FIRST);
      return createElement(
        'div',
        null,
        createElement(Probe, { onCommit, onRender, value }),
        createElement(Gate, { value }),
        createElement(
          'button',
          {
            onClick: () => {
              startTransition(() => {
                setValue(SECOND);
              });
            },
          },
          'transition to 2',
        ),
        createElement(
          'button',
          {
            onClick: () => {
              setValue(THIRD);
            },
          },
          'set 3',
        ),
      );
    }
    const { getByText } = render(
      createElement(Suspense, { fallback: null }, createElement(App)),
    );

    // Each callback is async so `act` runs in its async mode, which React asks
    // for whenever a component suspends inside it. A click needs no waiting:
    // the `await Promise.resolve()` is only there because an async function
    // must await something (`require-await`).
    await act(async () => {
      getByText('transition to 2').click();
      await Promise.resolve();
    });
    await act(async () => {
      getByText('set 3').click();
      await Promise.resolve();
    });
    unblock();
    await act(async () => {
      await blocked;
    });

    // `Probe` did render with 2 ...
    expect(onRender).toHaveBeenCalledWith(SECOND, FIRST);
    // ... but that render was thrown away, and its state update with it, so
    // 3's previous value is 1: the value that was actually on screen. A ref
    // written during render would keep the 2 and commit [3, 2].
    expect(onCommit.mock.calls).toStrictEqual([
      [FIRST, undefined],
      [THIRD, FIRST],
    ]);
  });

  it('throws when the value gets a new identity on every render', () => {
    // React reports the render error to the console as well as throwing it.
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { rerender } = renderHook(() => usePrevious({ fresh: true }));

    // A literal built during render differs on every pass, so each re-run
    // records another change. React stops the loop instead of hanging.
    expect(() => {
      rerender();
    }).toThrow(/Too many re-renders/v);
  });
});
