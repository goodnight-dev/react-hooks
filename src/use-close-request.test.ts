import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
} from '@testing-library/react';
import { createElement, Fragment, StrictMode, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useCloseRequest } from './use-close-request.js';

type OnCloseRequest = (() => void) | undefined;

// How many of a spy's calls were for `keydown`.
function countKeydowns(calls: readonly (readonly unknown[])[]): number {
  return calls.filter(([type]) => type === 'keydown').length;
}

// A stand-in for the browser's `CloseWatcher` with the behavior the hook relies
// on: watchers join a stack as they are created, a close request goes to the
// newest, and that watcher is destroyed before its `close` event fires.
function installCloseWatcher() {
  const active: EventTarget[] = [];
  class FakeCloseWatcher extends EventTarget {
    constructor() {
      super();
      active.push(this);
    }

    destroy(): void {
      const index = active.indexOf(this);
      if (index !== -1) {
        active.splice(index, 1);
      }
    }
  }
  vi.stubGlobal('CloseWatcher', FakeCloseWatcher);

  return {
    active,
    requestClose: (): void => {
      act(() => {
        active.pop()?.dispatchEvent(new Event('close'));
      });
    },
  };
}

// An outer panel, and an inner one that opens on a later render, the way a
// menu opens inside a dialog.
function Layers({
  inner,
  log,
}: {
  readonly inner: boolean;
  readonly log: (name: string) => void;
}) {
  return createElement(
    Fragment,
    null,
    createElement(Panel, { log, name: 'outer' }),
    inner ? createElement(Panel, { log, name: 'inner' }) : null,
  );
}

// A panel that closes itself on a close request and logs its name, the way a
// menu or dialog uses the hook. It stays mounted once closed, with the hook
// disabled.
function Panel({
  log,
  name,
}: {
  readonly log: (name: string) => void;
  readonly name: string;
}) {
  const [open, setOpen] = useState(true);
  useCloseRequest(
    open
      ? () => {
          log(name);
          setOpen(false);
        }
      : undefined,
  );
  return null;
}

// Presses Escape the way a keyboard does: a cancelable `keydown` at the focused
// element (the body, when nothing has focus) that bubbles up to `window`.
function pressEscape({
  init = {},
  target = document.body,
}: {
  readonly init?: KeyboardEventInit;
  readonly target?: Element;
} = {}): void {
  fireEvent.keyDown(target, { key: 'Escape', ...init });
}

// Renders the hook with its callback as a prop, so a test can replace the
// callback or remove it later.
function renderWithCallback(onCloseRequest: OnCloseRequest) {
  return renderHook(
    ({
      onCloseRequest: callback,
    }: {
      readonly onCloseRequest: OnCloseRequest;
    }) => {
      useCloseRequest(callback);
    },
    { initialProps: { onCloseRequest } },
  );
}

describe('useCloseRequest', () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  describe('without CloseWatcher', () => {
    it('calls the callback when Escape is pressed', () => {
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });

      pressEscape();

      expect(onCloseRequest).toHaveBeenCalledTimes(1);
    });

    it('leaves the Escape uncanceled, as a browser with close watchers does', () => {
      renderHook(() => {
        useCloseRequest(vi.fn<() => void>());
      });

      // `fireEvent` returns `false` when a listener canceled the event.
      expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true);
    });

    it('ignores other keys', () => {
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });

      fireEvent.keyDown(document.body, { key: 'Enter' });

      expect(onCloseRequest).not.toHaveBeenCalled();
    });

    it('ignores an Escape that another handler canceled', () => {
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });
      const input = document.createElement('input');
      document.body.append(input);
      input.addEventListener('keydown', (event) => {
        event.preventDefault();
      });

      pressEscape({ target: input });
      expect(onCloseRequest).not.toHaveBeenCalled();

      pressEscape();
      expect(onCloseRequest).toHaveBeenCalledTimes(1);
    });

    it('ignores an Escape that belongs to an IME composition', () => {
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });

      pressEscape({ init: { isComposing: true } });
      // A `keydown` the IME processed can have `isComposing` false; its
      // `keyCode` is 229.
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- the legacy field the hook checks
      pressEscape({ init: { keyCode: 229 } });

      expect(onCloseRequest).not.toHaveBeenCalled();
    });

    it('closes the newest panel first', () => {
      const log = vi.fn<(name: string) => void>();
      const { rerender } = render(createElement(Layers, { inner: false, log }));
      rerender(createElement(Layers, { inner: true, log }));

      pressEscape();
      expect(log.mock.calls).toStrictEqual([['inner']]);

      pressEscape();
      expect(log.mock.calls).toStrictEqual([['inner'], ['outer']]);

      // No panel is left to close, so nothing more is logged.
      pressEscape();
      expect(log.mock.calls).toStrictEqual([['inner'], ['outer']]);
    });

    it('calls the callback again if it leaves the hook enabled', () => {
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });

      pressEscape();
      pressEscape();

      expect(onCloseRequest.mock.calls).toStrictEqual([[], []]);
    });

    it('holds no place in the order while disabled', () => {
      const outer = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(outer);
      });
      renderHook(() => {
        useCloseRequest(undefined);
      });

      pressEscape();

      expect(outer).toHaveBeenCalledTimes(1);
    });

    it('skips a hook disabled from the middle of the order', () => {
      const bottom = vi.fn<() => void>();
      const middle = vi.fn<() => void>();
      const top = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(bottom);
      });
      const middleHook = renderWithCallback(middle);
      const topHook = renderWithCallback(top);

      middleHook.rerender({ onCloseRequest: undefined });
      pressEscape();
      expect(top).toHaveBeenCalledTimes(1);

      topHook.rerender({ onCloseRequest: undefined });
      pressEscape();
      expect(bottom).toHaveBeenCalledTimes(1);
      expect(middle).not.toHaveBeenCalled();
    });

    it('calls the latest callback', () => {
      const first = vi.fn<() => void>();
      const second = vi.fn<() => void>();
      const { rerender } = renderWithCallback(first);

      rerender({ onCloseRequest: second });
      pressEscape();

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    });

    it('keeps its place in the order when the callback changes', () => {
      const outer = vi.fn<() => void>();
      const newOuter = vi.fn<() => void>();
      const inner = vi.fn<() => void>();
      const outerHook = renderWithCallback(outer);
      renderHook(() => {
        useCloseRequest(inner);
      });

      outerHook.rerender({ onCloseRequest: newOuter });
      pressEscape();

      expect(inner).toHaveBeenCalledTimes(1);
      expect(newOuter).not.toHaveBeenCalled();
    });

    it('stops listening on unmount', () => {
      const onCloseRequest = vi.fn<() => void>();
      const { unmount } = renderHook(() => {
        useCloseRequest(onCloseRequest);
      });

      unmount();
      pressEscape();

      expect(onCloseRequest).not.toHaveBeenCalled();
    });

    it('shares one keydown listener, removed once no hook is enabled', () => {
      const add = vi.spyOn(globalThis, 'addEventListener');
      const remove = vi.spyOn(globalThis, 'removeEventListener');

      const first = renderHook(() => {
        useCloseRequest(vi.fn<() => void>());
      });
      const second = renderHook(() => {
        useCloseRequest(vi.fn<() => void>());
      });
      expect(countKeydowns(add.mock.calls)).toBe(1);

      first.unmount();
      expect(countKeydowns(remove.mock.calls)).toBe(0);

      second.unmount();
      expect(countKeydowns(remove.mock.calls)).toBe(1);
    });

    it('calls the callback once per Escape under StrictMode', () => {
      const log = vi.fn<(name: string) => void>();
      render(
        createElement(
          StrictMode,
          null,
          createElement(Panel, { log, name: 'panel' }),
        ),
      );

      pressEscape();
      pressEscape();

      expect(log).toHaveBeenCalledTimes(1);
    });
  });

  describe('with CloseWatcher', () => {
    it('lets the browser decide what a close request is', () => {
      const { active, requestClose } = installCloseWatcher();
      const onCloseRequest = vi.fn<() => void>();
      renderHook(() => {
        useCloseRequest(onCloseRequest);
      });
      expect(active).toHaveLength(1);

      // The browser turns Escape into a close request; the hook does not
      // listen for keys itself.
      pressEscape();
      expect(onCloseRequest).not.toHaveBeenCalled();

      requestClose();
      expect(onCloseRequest).toHaveBeenCalledTimes(1);
    });

    it('keeps a watcher while enabled, and destroys it when disabled or unmounted', () => {
      const { active, requestClose } = installCloseWatcher();
      const onCloseRequest = vi.fn<() => void>();
      const { rerender, unmount } = renderWithCallback(onCloseRequest);

      // The request destroys the watcher it closes; the hook is still enabled,
      // so it starts another, and the next request reaches it.
      requestClose();
      expect(active).toHaveLength(1);
      requestClose();
      expect(onCloseRequest.mock.calls).toStrictEqual([[], []]);

      rerender({ onCloseRequest: undefined });
      expect(active).toHaveLength(0);

      rerender({ onCloseRequest });
      expect(active).toHaveLength(1);

      unmount();
      expect(active).toHaveLength(0);
    });

    it('starts no new watcher once the callback disables the hook', () => {
      const { active, requestClose } = installCloseWatcher();
      const log = vi.fn<(name: string) => void>();
      render(createElement(Panel, { log, name: 'panel' }));

      requestClose();

      expect(log).toHaveBeenCalledTimes(1);
      expect(active).toHaveLength(0);
    });

    it('does nothing during server rendering', () => {
      const { active } = installCloseWatcher();

      renderToString(
        createElement(Panel, {
          log: vi.fn<(name: string) => void>(),
          name: 'panel',
        }),
      );

      expect(active).toHaveLength(0);
    });
  });
});
