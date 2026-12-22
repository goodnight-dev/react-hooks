import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useIntersectionObserver } from './use-intersection-observer.js';

// jsdom does not implement IntersectionObserver, so stub a controllable one
// that records its options and lets a test fire an intersection entry for the
// element it observes.
class MockIntersectionObserver implements IntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  readonly disconnect = vi.fn<IntersectionObserver['disconnect']>();
  readonly observe = vi.fn<IntersectionObserver['observe']>();
  readonly options: IntersectionObserverInit | undefined;
  readonly root = null;
  readonly rootMargin = '';
  readonly scrollMargin = '';
  readonly takeRecords = vi.fn<IntersectionObserver['takeRecords']>();
  readonly thresholds: readonly number[] = [];
  readonly unobserve = vi.fn<IntersectionObserver['unobserve']>();
  readonly #callback: IntersectionObserverCallback;
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.#callback = callback;
    this.options = options;
    MockIntersectionObserver.instances.push(this);
  }
  trigger(isIntersecting: boolean): void {
    const target = this.observe.mock.lastCall?.[0];
    if (target === undefined) {
      throw new Error('expected the observer to be observing an element');
    }
    const rect = new DOMRectReadOnly();
    const entry: IntersectionObserverEntry = {
      boundingClientRect: rect,
      intersectionRatio: isIntersecting ? 1 : 0,
      intersectionRect: rect,
      isIntersecting,
      rootBounds: null,
      target,
      time: 0,
    };
    this.#callback([entry], this);
  }
}

function lastObserver(): MockIntersectionObserver {
  const observer = MockIntersectionObserver.instances.at(-1);
  if (observer === undefined) {
    throw new Error('expected an IntersectionObserver to have been created');
  }
  return observer;
}

describe('useIntersectionObserver', () => {
  beforeEach(() => {
    MockIntersectionObserver.instances = [];
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  });

  it('is undefined before an element is attached', () => {
    const { result } = renderHook(() => useIntersectionObserver());

    expect(result.current[1]).toBeUndefined();
  });

  it('reports the entry once the element is attached and observed', () => {
    const { result } = renderHook(() =>
      useIntersectionObserver<HTMLDivElement>(),
    );
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    expect(lastObserver().observe).toHaveBeenCalledWith(node);

    act(() => {
      lastObserver().trigger(true);
    });

    expect(result.current[1]?.isIntersecting).toBe(true);
  });

  it('updates as the intersection changes', () => {
    const { result } = renderHook(() =>
      useIntersectionObserver<HTMLDivElement>(),
    );
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });
    act(() => {
      lastObserver().trigger(true);
    });
    expect(result.current[1]?.isIntersecting).toBe(true);

    act(() => {
      lastObserver().trigger(false);
    });
    expect(result.current[1]?.isIntersecting).toBe(false);
  });

  it('passes options through to the observer', () => {
    const { result } = renderHook(() =>
      useIntersectionObserver<HTMLDivElement>({
        rootMargin: '10px',
        threshold: 0.5,
      }),
    );
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });

    expect(lastObserver().options).toStrictEqual({
      root: null,
      rootMargin: '10px',
      threshold: 0.5,
    });
  });

  it('observes with the default options when given none', () => {
    const { result } = renderHook(() =>
      useIntersectionObserver<HTMLDivElement>(),
    );
    const node = document.createElement('div');

    act(() => {
      result.current[0](node);
    });

    expect(lastObserver().options).toStrictEqual({
      root: null,
      rootMargin: '0px',
      threshold: 0,
    });
  });

  it('disconnects the observer on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useIntersectionObserver<HTMLDivElement>(),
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
