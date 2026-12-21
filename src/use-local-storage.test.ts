import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLocalStorage } from './use-local-storage.js';

const KEY = 'use-local-storage-test';

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe('useLocalStorage', () => {
  it('returns the initial value when nothing is stored', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toEqual({ count: 0 });
  });

  it('reads an already-stored value instead of the initial value', () => {
    globalThis.localStorage.setItem(KEY, JSON.stringify({ count: 5 }));

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toEqual({ count: 5 });
  });

  it('falls back to the initial value when the stored JSON is corrupted', () => {
    globalThis.localStorage.setItem(KEY, 'not valid json');

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toEqual({ count: 0 });
  });

  it('returns the initial value when a stubbed getItem returns undefined', () => {
    vi.stubGlobal('localStorage', { getItem: vi.fn() });

    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    expect(result.current[0]).toEqual({ count: 0 });
  });

  it('persists to localStorage and updates the returned value', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    act(() => {
      result.current[1]({ count: 1 });
    });

    expect(result.current[0]).toEqual({ count: 1 });
    expect(globalThis.localStorage.getItem(KEY)).toBe('{"count":1}');
  });

  it('supports functional updates against the latest stored value', () => {
    const { result } = renderHook(() => useLocalStorage(KEY, { count: 0 }));

    act(() => {
      result.current[1]((previous) => ({ count: previous.count + 1 }));
      result.current[1]((previous) => ({ count: previous.count + 1 }));
    });

    expect(result.current[0]).toEqual({ count: 2 });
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

    expect(result.current[0]).toEqual({ count: 9 });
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
      ({ key }: { key: string }) => useLocalStorage(key, { count: 0 }),
      { initialProps: { key: 'key-a' } },
    );
    expect(result.current[0]).toEqual({ count: 1 });

    rerender({ key: 'key-b' });

    expect(result.current[0]).toEqual({ count: 2 });
  });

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
