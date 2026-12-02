import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useResizeObserver } from './use-resize-observer.js';

// jsdom does not implement ResizeObserver, so stub a controllable one that
// records observe/disconnect and lets a test fire a size.
class MockResizeObserver {
  static instances: MockResizeObserver[] = [];
  readonly observe = vi.fn();
  readonly disconnect = vi.fn();
  readonly unobserve = vi.fn();
  constructor(private readonly callback: ResizeObserverCallback) {
    MockResizeObserver.instances.push(this);
  }
  trigger(width: number, height: number): void {
    const entry = {
      contentRect: { width, height },
    } as unknown as ResizeObserverEntry;
    this.callback([entry], this);
  }
}

function lastObserver(): MockResizeObserver {
  const observer = MockResizeObserver.instances.at(-1);
  if (observer === undefined) {
    throw new Error('expected a ResizeObserver to have been created');
  }
  return observer;
}

describe('useResizeObserver', () => {
  beforeEach(() => {
    MockResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is undefined before an element is attached', () => {
    const { result } = renderHook(() => useResizeObserver());

    expect(result.current[1]).toBeUndefined();
  });

  it('reports the size once the element is attached and measured', () => {
    const { result } = renderHook(() => useResizeObserver<HTMLDivElement>());
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    expect(lastObserver().observe).toHaveBeenCalledWith(node);

    act(() => {
      lastObserver().trigger(100, 40);
    });

    expect(result.current[1]).toEqual({ width: 100, height: 40 });
  });

  it('updates when the element resizes', () => {
    const { result } = renderHook(() => useResizeObserver<HTMLDivElement>());
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    act(() => {
      lastObserver().trigger(100, 40);
    });
    expect(result.current[1]).toEqual({ width: 100, height: 40 });

    act(() => {
      lastObserver().trigger(200, 80);
    });
    expect(result.current[1]).toEqual({ width: 200, height: 80 });
  });

  it('disconnects the observer on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useResizeObserver<HTMLDivElement>(),
    );
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    const observer = lastObserver();
    unmount();

    expect(observer.disconnect).toHaveBeenCalled();
  });
});
