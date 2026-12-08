import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLatestRef } from './use-latest-ref.js';

describe('useLatestRef', () => {
  it('exposes the initial value immediately', () => {
    const { result } = renderHook(() => useLatestRef('a'));

    expect(result.current.current).toBe('a');
  });

  it('updates current to the latest value after a re-render', () => {
    const { rerender, result } = renderHook(
      ({ value }) => useLatestRef(value),
      { initialProps: { value: 'a' } },
    );
    expect(result.current.current).toBe('a');

    rerender({ value: 'b' });

    expect(result.current.current).toBe('b');
  });

  it('keeps a stable ref identity across renders', () => {
    const { rerender, result } = renderHook(
      ({ value }) => useLatestRef(value),
      { initialProps: { value: 'a' } },
    );
    const first = result.current;

    rerender({ value: 'b' });

    expect(result.current).toBe(first);
  });
});
