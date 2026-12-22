import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useResizeObserver } from './use-resize-observer.js';

// jsdom does not implement ResizeObserver, so stub a controllable one that
// records observe/disconnect and lets a test fire a size for the element it
// observes.
class MockResizeObserver implements ResizeObserver {
  static instances: MockResizeObserver[] = [];
  readonly disconnect = vi.fn<ResizeObserver['disconnect']>();
  readonly observe = vi.fn<ResizeObserver['observe']>();
  readonly unobserve = vi.fn<ResizeObserver['unobserve']>();
  readonly #callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.#callback = callback;
    MockResizeObserver.instances.push(this);
  }
  trigger(contentRect: {
    readonly height: number;
    readonly width: number;
  }): void {
    const target = this.observe.mock.lastCall?.[0];
    if (target === undefined) {
      throw new Error('expected the observer to be observing an element');
    }
    const entry: ResizeObserverEntry = {
      borderBoxSize: [],
      contentBoxSize: [],
      contentRect: DOMRectReadOnly.fromRect(contentRect),
      devicePixelContentBoxSize: [],
      target,
    };
    this.#callback([entry], this);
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
      lastObserver().trigger({ height: 40, width: 100 });
    });

    expect(result.current[1]).toStrictEqual({ height: 40, width: 100 });
  });

  it('updates when the element resizes', () => {
    const { result } = renderHook(() => useResizeObserver<HTMLDivElement>());
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    act(() => {
      lastObserver().trigger({ height: 40, width: 100 });
    });
    expect(result.current[1]).toStrictEqual({ height: 40, width: 100 });

    act(() => {
      lastObserver().trigger({ height: 80, width: 200 });
    });
    expect(result.current[1]).toStrictEqual({ height: 80, width: 200 });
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

    expect(observer.disconnect).toHaveBeenCalledWith();
  });
});
