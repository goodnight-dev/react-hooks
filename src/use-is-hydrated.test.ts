import { act, cleanup, render, renderHook } from '@testing-library/react';
import { createElement, Fragment } from 'react';
import type { Root } from 'react-dom/client';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderServerMarkup } from '../test/render-server-markup.js';

import { useIsHydrated } from './use-is-hydrated.js';

// Server-renders `Probe`, then hydrates that markup in a real container, the
// way a server-rendered app boots in the browser.
function hydrateProbe(onRender: (isHydrated: boolean) => void) {
  const container = renderServerMarkup(
    createElement(Probe, { onRender: vi.fn<(isHydrated: boolean) => void>() }),
  );

  const onRecoverableError = vi.fn<(error: unknown) => void>();
  let root: Root | undefined;
  act(() => {
    root = hydrateRoot(container, createElement(Probe, { onRender }), {
      onRecoverableError,
    });
  });

  return { container, onRecoverableError, root };
}

// Reports the hook's value on every render, so a test can assert the exact
// sequence of renders — the point of this hook is how many there are, not
// just where they end up.
function Probe({
  onRender,
}: {
  readonly onRender: (isHydrated: boolean) => void;
}) {
  const isHydrated = useIsHydrated();
  onRender(isHydrated);
  return createElement('span', null, isHydrated ? 'client' : 'server');
}

describe('useIsHydrated', () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  it('is false during server rendering', () => {
    const onRender = vi.fn<(isHydrated: boolean) => void>();

    const html = renderToString(createElement(Probe, { onRender }));

    expect(onRender.mock.calls).toStrictEqual([[false]]);
    expect(html).toContain('server');
  });

  it('is true on the first render when nothing is hydrating', () => {
    const onRender = vi.fn<(isHydrated: boolean) => void>();

    const { container } = render(createElement(Probe, { onRender }));

    // One render, already `true` — no fallback pass first.
    expect(onRender.mock.calls).toStrictEqual([[true]]);
    expect(container.textContent).toBe('client');
  });

  it('hydrates as false, then re-renders once as true, without a mismatch', () => {
    const onRender = vi.fn<(isHydrated: boolean) => void>();

    const { container, onRecoverableError, root } = hydrateProbe(onRender);

    expect(onRender.mock.calls).toStrictEqual([[false], [true]]);
    expect(container.textContent).toBe('client');
    expect(onRecoverableError).not.toHaveBeenCalled();

    act(() => {
      root?.unmount();
    });
  });

  it('is true immediately for a component that mounts after hydration', () => {
    const { root } = hydrateProbe(vi.fn<(isHydrated: boolean) => void>());
    const lateOnRender = vi.fn<(isHydrated: boolean) => void>();
    const withLateProbe = createElement(
      Fragment,
      null,
      createElement(Probe, {
        onRender: vi.fn<(isHydrated: boolean) => void>(),
      }),
      createElement(Probe, { onRender: lateOnRender }),
    );

    act(() => {
      root?.render(withLateProbe);
    });

    // Mounted on a client-side update, long after hydration: it never sees
    // `false`, which is what an effect-based version would render first.
    expect(lateOnRender.mock.calls).toStrictEqual([[true]]);

    act(() => {
      root?.unmount();
    });
  });

  it('stays true across re-renders', () => {
    const { rerender, result } = renderHook(() => useIsHydrated());

    rerender();

    expect(result.current).toBe(true);
  });
});
