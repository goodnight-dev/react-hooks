import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import type { Root } from 'react-dom/client';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderServerMarkup } from '../test/render-server-markup.js';

import { usePrefersReducedMotion } from './use-prefers-reduced-motion.js';

const REDUCE = '(prefers-reduced-motion: reduce)';

// jsdom does not implement matchMedia. This stands in a minimal
// `MediaQueryList` that matches only the reduce query (any other query string,
// such as `(prefers-reduced-motion: no-preference)`, never matches), plus a
// `fireChange` that simulates the user flipping the OS setting.
function mockMatchMedia(shouldReduceMotion: boolean) {
  type ChangeListener = (event: Pick<MediaQueryListEvent, 'matches'>) => void;
  let isMatching = shouldReduceMotion;
  const listeners = new Set<ChangeListener>();

  const matchMedia = vi.fn<typeof globalThis.matchMedia>(
    (query: string): MediaQueryList =>
      ({
        addEventListener: (_type: 'change', handler: ChangeListener): void => {
          listeners.add(handler);
        },
        get matches() {
          return query === REDUCE && isMatching;
        },
        removeEventListener: (
          _type: 'change',
          handler: ChangeListener,
        ): void => {
          listeners.delete(handler);
        },
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal('matchMedia', matchMedia);

  return {
    fireChange: (doesMatch: boolean): void => {
      isMatching = doesMatch;
      for (const handler of listeners) {
        handler({ matches: doesMatch });
      }
    },
    listenerCount: (): number => listeners.size,
    matchMedia,
  };
}

// Reports the hook's value on every render and renders what a consumer would:
// motion only once the answer is `false`.
function Probe({
  onRender,
}: {
  readonly onRender: (prefersReducedMotion: boolean | undefined) => void;
}) {
  const prefersReducedMotion = usePrefersReducedMotion();
  onRender(prefersReducedMotion);
  return createElement(
    'span',
    null,
    /* eslint-disable-next-line @typescript-eslint/no-unnecessary-boolean-literal-compare --
     * The reading the hook's TSDoc prescribes to consumers: motion only once
     * the answer is known to be `false`, never while it is unknown. */
    prefersReducedMotion === false ? 'animated' : 'still',
  );
}

describe('usePrefersReducedMotion', () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  it('is true when the user prefers reduced motion', () => {
    const { matchMedia } = mockMatchMedia(true);

    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(REDUCE);
  });

  it('is false when the user has not asked for reduced motion', () => {
    mockMatchMedia(false);

    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(false);
  });

  it('updates when the user changes the setting', () => {
    const { fireChange } = mockMatchMedia(false);
    const { result } = renderHook(() => usePrefersReducedMotion());

    act(() => {
      fireChange(true);
    });
    expect(result.current).toBe(true);

    act(() => {
      fireChange(false);
    });
    expect(result.current).toBe(false);
  });

  it('stops listening after unmount', () => {
    const { listenerCount } = mockMatchMedia(false);
    const { unmount } = renderHook(() => usePrefersReducedMotion());
    expect(listenerCount()).toBe(1);

    unmount();

    expect(listenerCount()).toBe(0);
  });

  it('is known on the first render when nothing is hydrating', () => {
    mockMatchMedia(false);
    const onRender = vi.fn<(value: boolean | undefined) => void>();

    render(createElement(Probe, { onRender }));

    // A client-only render reads the setting straight away: one render, no
    // `undefined` pass first (an effect-based version would render twice).
    expect(onRender.mock.calls).toStrictEqual([[false]]);
  });

  it('is undefined during server rendering, so the server renders no motion', () => {
    mockMatchMedia(false);
    const onRender = vi.fn<(value: boolean | undefined) => void>();

    const html = renderToString(createElement(Probe, { onRender }));

    expect(onRender.mock.calls).toStrictEqual([[undefined]]);
    expect(html).toContain('still');
  });

  it('hydrates as undefined, then re-renders with the real setting, without a mismatch', () => {
    mockMatchMedia(false);
    const container = renderServerMarkup(
      createElement(Probe, {
        onRender: vi.fn<(value: boolean | undefined) => void>(),
      }),
    );
    const onRender = vi.fn<(value: boolean | undefined) => void>();
    const onRecoverableError = vi.fn<(error: unknown) => void>();
    let root: Root | undefined;

    act(() => {
      root = hydrateRoot(container, createElement(Probe, { onRender }), {
        onRecoverableError,
      });
    });

    // The hydration render reproduces the server's still markup; motion
    // starts only once the client has read `false`.
    expect(onRender.mock.calls).toStrictEqual([[undefined], [false]]);
    expect(container.textContent).toBe('animated');
    expect(onRecoverableError).not.toHaveBeenCalled();

    act(() => {
      root?.unmount();
    });
  });
});
