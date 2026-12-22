import { act, renderHook } from '@testing-library/react';
import { startTransition, use } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLocalStorage } from './use-local-storage.js';

interface KeyedProps {
  readonly initialValue: string;
  readonly key: string;
}

const KEY = 'use-local-storage-test';

// Two keys, each with a default of its own.
const A: KeyedProps = { initialValue: 'default a', key: 'key-a' };
const B: KeyedProps = { initialValue: 'default b', key: 'key-b' };

// A component that reads this promise suspends for good.
const NEVER = new Promise<void>(() => {
  // Nothing settles it.
});

beforeEach(() => {
  globalThis.localStorage.clear();
});

// Renders the hook with key A and its default, which `rerender` can change,
// and reports the value of every render, not just the last: a render that
// shows the old key's default before the right one is wrong too.
function renderWithKeyA() {
  const onRender = vi.fn<(value: string) => void>();
  const rendered = renderHook(
    ({ initialValue, key }: KeyedProps) => {
      const state = useLocalStorage(key, initialValue);
      onRender(state[0]);
      return state;
    },
    { initialProps: A },
  );
  return { ...rendered, onRender };
}

describe('useLocalStorage', () => {
  it('returns the initial value when nothing is stored', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toStrictEqual({ count: 0 });
  });

  it('reads an already-stored value instead of the initial value', () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify({ count: 5 }));

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toStrictEqual({ count: 5 });
  });

  it('falls back to the initial value when the stored JSON is corrupted', () => {
    globalThis.localStorage.setItem(KEY, 'not valid json');

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toStrictEqual({ count: 0 });
  });

  it('returns the initial value when a stubbed getItem returns undefined', () => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn<(key: string) => undefined>(),
    });

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toStrictEqual({ count: 0 });
  });

  it('persists to localStorage and updates the returned value', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    act(() => {
      result.current[1]({ count: 1 });
    });

    expect(result.current[0]).toStrictEqual({ count: 1 });
    expect(globalThis.localStorage.getItem(KEY)).toBe('{"count":1}');
  });

  it('supports functional updates against the latest stored value', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    act(() => {
      result.current[1]((previous) => ({ count: previous.count + 1 }));
      result.current[1]((previous) => ({ count: previous.count + 1 }));
    });

    expect(result.current[0]).toStrictEqual({ count: 2 });
  });

  it('keeps the same value reference across re-renders when nothing changed', () => {
    const { rerender, result } = renderHook(() =>
      useLocalStorage(KEY, { count: 0 }),
    );
    const first = result.current[0];

    rerender();

    expect(result.current[0]).toBe(first);
  });

  it('reacts to a storage event from another tab for the same key', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    act(() => {
      globalThis.localStorage.setItem(KEY, JSON.stringify({ count: 9 }));
      globalThis.dispatchEvent(
        new StorageEvent('storage', {
          key: KEY,
          newValue: JSON.stringify({ count: 9 }),
        }),
      );
    });

    expect(result.current[0]).toStrictEqual({ count: 9 });
  });

  it('ignores a storage event for a different key', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));
    const first = result.current[0];

    act(() => {
      globalThis.dispatchEvent(
        new StorageEvent('storage', {
          key: 'some-other-key',
          newValue: '{"count":9}',
        }),
      );
    });

    expect(result.current[0]).toBe(first);
  });

  it('reads independently when the key changes', () => {
    globalThis.localStorage.setItem('key-a', JSON.stringify({ count: 1 }));
    globalThis.localStorage.setItem('key-b', JSON.stringify({ count: 2 }));

    const { rerender, result } = renderHook(
      ({ key }: { readonly key: string }) => useLocalStorage(key, { count: 0 }),
      { initialProps: { key: 'key-a' } },
    );
    expect(result.current[0]).toStrictEqual({ count: 1 });

    rerender({ key: 'key-b' });

    expect(result.current[0]).toStrictEqual({ count: 2 });
  });

  it('takes the new initial value when neither key has anything stored', () => {
    const { onRender, rerender } = renderWithKeyA();

    rerender(B);

    expect(onRender.mock.calls).toStrictEqual([['default a'], ['default b']]);
  });

  it('takes the new initial value when both keys hold the same corrupted text', () => {
    globalThis.localStorage.setItem(A.key, 'not valid json');
    globalThis.localStorage.setItem(B.key, 'not valid json');
    const { onRender, rerender } = renderWithKeyA();

    rerender(B);

    expect(onRender.mock.calls).toStrictEqual([['default a'], ['default b']]);
  });

  it('takes the initial value passed on the way back to an earlier key', () => {
    const { onRender, rerender } = renderWithKeyA();

    rerender(B);
    rerender({ ...A, initialValue: 'another default a' });

    expect(onRender.mock.calls).toStrictEqual([
      ['default a'],
      ['default b'],
      ['another default a'],
    ]);
  });

  it('passes an updater the new initial value after the key changes', () => {
    const { rerender, result } = renderWithKeyA();
    rerender(B);

    act(() => {
      result.current[1]((previous) => `${previous}, edited`);
    });

    expect(globalThis.localStorage.getItem(B.key)).toBe('"default b, edited"');
  });

  it.each([
    { stored: 'a value', storedKey: A.key },
    { stored: 'nothing', storedKey: 'some-other-key' },
  ])(
    'keeps the same value reference when a render with another key never commits, with $stored stored',
    async ({ storedKey }) => {
      globalThis.localStorage.setItem(storedKey, '{"count":1}');
      const onRender = vi.fn<(key: string) => void>();
      const { rerender, result } = renderHook(
        ({ key }: { readonly key: string }) => {
          const [value] = useLocalStorage(key, { count: 0 });
          onRender(key);
          if (key === B.key) {
            use(NEVER);
          }
          return value;
        },
        { initialProps: { key: A.key } },
      );
      const first = result.current;

      // The callback is async because React asks for that when a component
      // suspends inside `act`, and it awaits only because `require-await` says
      // an async function must.
      await act(async () => {
        startTransition(() => {
          rerender({ key: B.key });
        });
        await Promise.resolve();
      });
      rerender({ key: A.key });

      expect(onRender).toHaveBeenCalledWith(B.key);
      expect(result.current).toBe(first);
    },
  );

  it('stops listening after unmount', () => {
    const removeEventListenerSpy = vi.spyOn(globalThis, 'removeEventListener');

    const { unmount } = renderHook(() => useLocalStorage(KEY, { count: 0 }));
    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'storage',
      expect.any(Function),
    );
  });
});
