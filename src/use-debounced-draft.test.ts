import { act, renderHook } from '@testing-library/react';
import type { ReactElement, SetStateAction } from 'react';
import { createElement, StrictMode, useLayoutEffect, useState } from 'react';
import type { Root } from 'react-dom/client';
import { hydrateRoot } from 'react-dom/client';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';

import { renderServerMarkup } from '../test/render-server-markup.js';

import { useDebouncedDraft } from './use-debounced-draft.js';

// How long a draft must stand before the hook commits it, in milliseconds.
const DELAY = 300;
// A pause shorter than DELAY, so a draft has not stood long enough yet.
const SHORT_PAUSE = 100;
// A longer delay, for the test that changes it.
const LONG_DELAY = 500;

// The hook's tuple with names, so the tests read `result.current.flush()`.
function useNamedDraft<T>(
  value: T,
  commit: (draft: NoInfer<T>) => void,
  delay: number,
) {
  const [draft, setDraft, flush] = useDebouncedDraft(value, commit, delay);
  return { draft, flush, setDraft };
}

// What the server test's Field commits to: nothing.
const ignoreCommit = vi.fn<(draft: string) => void>();

// Renders the draft as text, for the server test.
function Field({ value }: { readonly value: string }) {
  const [draft] = useDebouncedDraft(value, ignoreCommit, DELAY);
  return createElement('output', null, draft);
}

// Server-renders `element`, then hydrates that markup in a real container, the
// way a server-rendered app boots in the browser.
function hydrate(element: ReactElement) {
  const container = renderServerMarkup(element);

  const onRecoverableError = vi.fn<(error: unknown) => void>();
  let root: Root | undefined;
  act(() => {
    root = hydrateRoot(container, element, { onRecoverableError });
  });

  return { container, onRecoverableError, root };
}

function wait(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
}

describe('useDebouncedDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('starts with value as the draft and commits nothing', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    wait(DELAY);

    expect(result.current.draft).toBe('a');
    expect(commit.mock.calls).toStrictEqual([]);
  });

  it('takes the draft type from value alone', () => {
    const setQuery = vi.fn<(query: string) => void>();
    const { result } = renderHook(() => useDebouncedDraft('', setQuery, DELAY));

    // A named `commit` takes no part in inferring the type, so the literal ''
    // widens to `string`, as in `useState('')`, and any string can be set.
    expectTypeOf(result.current[1])
      .parameter(0)
      .toEqualTypeOf<SetStateAction<string>>();
    act(() => {
      result.current[1]('a');
    });
    expect(result.current[0]).toBe('a');
  });

  it('shows a new draft at once and commits it once the delay has passed', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft('ab');
    });
    expect(result.current.draft).toBe('ab');

    wait(DELAY - 1);
    expect(commit.mock.calls).toStrictEqual([]);

    wait(1);
    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('waits for the typing to pause before it commits', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft('ab');
    });
    wait(SHORT_PAUSE);
    act(() => {
      result.current.setDraft('abc');
    });
    wait(DELAY - 1);
    expect(commit.mock.calls).toStrictEqual([]);

    wait(1);
    expect(commit.mock.calls).toStrictEqual([['abc']]);
  });

  it('skips a render when setDraft leaves the draft unchanged', () => {
    const commit = vi.fn<(draft: string) => void>();
    const renders: string[] = [];
    const { result } = renderHook(() => {
      const named = useNamedDraft('a', commit, DELAY);
      renders.push(named.draft);
      return named;
    });

    act(() => {
      result.current.setDraft('a');
      result.current.setDraft((draft) => draft);
    });

    expect(renders).toStrictEqual(['a']);
  });

  it('commits nothing when the draft goes back to value', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft('ab');
    });
    act(() => {
      result.current.setDraft('a');
    });
    wait(DELAY);

    expect(commit.mock.calls).toStrictEqual([]);
  });

  it('replaces the draft when value changes from outside, dropping the waiting commit', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { rerender, result } = renderHook(
      ({ value }) => useNamedDraft(value, commit, DELAY),
      { initialProps: { value: 'a' } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    rerender({ value: 'z' });
    expect(result.current.draft).toBe('z');

    wait(DELAY);
    expect(commit.mock.calls).toStrictEqual([]);
  });

  it('keeps typing that goes on while its commit is on the way', () => {
    const commit = vi.fn<(draft: string) => void>();
    // The parent's value catches up only when the test says so, the way a
    // router renders a navigation in a transition, after its loaders.
    const { rerender, result } = renderHook(
      ({ value }) => useNamedDraft(value, commit, DELAY),
      { initialProps: { value: 'a' } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    expect(commit.mock.calls).toStrictEqual([['ab']]);

    act(() => {
      result.current.setDraft('abc');
    });
    rerender({ value: 'ab' });
    expect(result.current.draft).toBe('abc');

    wait(DELAY);
    expect(commit.mock.calls).toStrictEqual([['ab'], ['abc']]);
  });

  it('takes any other value as an outside change, even with a commit on its way', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { rerender, result } = renderHook(
      ({ value }) => useNamedDraft(value, commit, DELAY),
      { initialProps: { value: 'a' } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    rerender({ value: 'z' });
    expect(result.current.draft).toBe('z');

    // The commit that was on its way is forgotten, so the same draft
    // commits again.
    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    expect(commit.mock.calls).toStrictEqual([['ab'], ['ab']]);
  });

  it('commits each draft once to a parent that follows it', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => {
      const [value, setValue] = useState('a');
      return useNamedDraft(
        value,
        (draft) => {
          commit(draft);
          setValue(draft);
        },
        DELAY,
      );
    });

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    wait(DELAY);

    expect(result.current.draft).toBe('ab');
    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('does not commit again a draft whose commit is still on its way', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    act(() => {
      result.current.setDraft('abc');
    });
    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);

    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('commits a waiting draft at once on flush, and only once', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft('ab');
    });
    // The flush commits at once. The second flush, and the timer falling due
    // before React renders again, find nothing left to commit.
    act(() => {
      result.current.flush();
      expect(commit.mock.calls).toStrictEqual([['ab']]);
      result.current.flush();
      vi.advanceTimersByTime(DELAY);
    });

    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('does nothing on flush with no commit waiting', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.flush();
    });
    expect(commit.mock.calls).toStrictEqual([]);

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);
    act(() => {
      result.current.flush();
    });
    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('keeps setDraft and flush stable', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { rerender, result } = renderHook(() =>
      useNamedDraft('a', commit, DELAY),
    );
    const { flush, setDraft } = result.current;

    act(() => {
      result.current.setDraft('ab');
    });
    rerender();

    expect(result.current.setDraft).toBe(setDraft);
    expect(result.current.flush).toBe(flush);
  });

  it('calls the newest commit without restarting the wait', () => {
    const first = vi.fn<(draft: string) => void>();
    const newest = vi.fn<(draft: string) => void>();
    const { rerender, result } = renderHook(
      ({ commit }) => useNamedDraft('a', commit, DELAY),
      { initialProps: { commit: first } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    wait(SHORT_PAUSE);
    rerender({ commit: newest });
    wait(DELAY - SHORT_PAUSE);

    expect(first.mock.calls).toStrictEqual([]);
    expect(newest.mock.calls).toStrictEqual([['ab']]);
  });

  it('restarts a waiting commit when the delay changes', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { rerender, result } = renderHook(
      ({ delay }) => useNamedDraft('a', commit, delay),
      { initialProps: { delay: DELAY } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    wait(SHORT_PAUSE);
    rerender({ delay: LONG_DELAY });
    wait(LONG_DELAY - 1);
    expect(commit.mock.calls).toStrictEqual([]);

    wait(1);
    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('drops a waiting commit when it unmounts', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result, unmount } = renderHook(() =>
      useNamedDraft('a', commit, DELAY),
    );

    act(() => {
      result.current.setDraft('ab');
    });
    unmount();
    wait(DELAY);

    expect(commit.mock.calls).toStrictEqual([]);
  });

  it('clears the waiting timer in the same commit that replaces the draft', () => {
    const commit = vi.fn<(draft: string) => void>();
    // The second layout effect lets the clock run on after the commit, before
    // any passive effect: a timer that only a passive cleanup clears would
    // fire there with the stale draft.
    const { rerender, result } = renderHook(
      ({ shouldTick, value }) => {
        const named = useNamedDraft(value, commit, DELAY);
        useLayoutEffect(() => {
          if (shouldTick) {
            vi.advanceTimersByTime(DELAY);
          }
        }, [shouldTick]);
        return named;
      },
      { initialProps: { shouldTick: false, value: 'a' } },
    );

    act(() => {
      result.current.setDraft('ab');
    });
    rerender({ shouldTick: true, value: 'z' });

    expect(result.current.draft).toBe('z');
    expect(commit.mock.calls).toStrictEqual([]);
  });

  it('chains updaters within one event', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY));

    act(() => {
      result.current.setDraft((draft) => `${draft}b`);
      result.current.setDraft((draft) => `${draft}c`);
    });
    expect(result.current.draft).toBe('abc');

    wait(DELAY);
    expect(commit.mock.calls).toStrictEqual([['abc']]);
  });

  it('stores function values as data, never calling them', () => {
    const first = vi.fn<() => string>();
    const second = vi.fn<() => string>();
    const commit = vi.fn<(draft: () => string) => void>();
    const { result } = renderHook(() => useNamedDraft(first, commit, DELAY));
    expect(result.current.draft).toBe(first);

    act(() => {
      result.current.setDraft(() => second);
    });
    wait(DELAY);

    expect(result.current.draft).toBe(second);
    expect(commit.mock.calls).toStrictEqual([[second]]);
    expect(first.mock.calls).toStrictEqual([]);
    expect(second.mock.calls).toStrictEqual([]);
  });

  it('commits once per draft under Strict Mode', () => {
    const commit = vi.fn<(draft: string) => void>();
    const { result } = renderHook(() => useNamedDraft('a', commit, DELAY), {
      wrapper: StrictMode,
    });

    act(() => {
      result.current.setDraft('ab');
    });
    wait(DELAY);

    expect(commit.mock.calls).toStrictEqual([['ab']]);
  });

  it('renders value on the server and hydrates without a mismatch', () => {
    const { container, onRecoverableError, root } = hydrate(
      createElement(Field, { value: 'a' }),
    );
    wait(DELAY);

    expect(container.textContent).toBe('a');
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(ignoreCommit.mock.calls).toStrictEqual([]);

    act(() => {
      root?.unmount();
    });
  });
});
