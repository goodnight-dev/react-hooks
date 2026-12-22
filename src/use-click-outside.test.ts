import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createElement, Fragment, StrictMode, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useClickOutside } from './use-click-outside.js';

type OnClickOutside = (event: PointerEvent) => void;

const LISTENED: ReadonlySet<string> = new Set([
  'click',
  'pointercancel',
  'pointerdown',
]);

const button = (name: string): HTMLElement =>
  screen.getByRole('button', { name });

// The document listener starts one tick after the hook is enabled (see "the
// press that opens the panel" below). Run that tick before pressing anywhere.
const startListening = (): void => {
  act(() => {
    vi.runOnlyPendingTimers();
  });
};

// A whole press: the pointerdown, then the click it ends in.
const press = (element: HTMLElement): void => {
  fireEvent.pointerDown(element);
  fireEvent.click(element);
};

// A toggle menu built the way the TSDoc recommends: the trigger carries the
// handler too, and the hook is enabled only while the menu is open.
function Menu() {
  const [open, setOpen] = useState(false);
  const inside = useClickOutside(
    open
      ? () => {
          setOpen(false);
        }
      : undefined,
  );
  return createElement(
    Fragment,
    null,
    createElement(
      'button',
      {
        ...inside,
        onClick: () => {
          setOpen((wasOpen) => !wasOpen);
        },
        type: 'button',
      },
      'Menu',
    ),
    open
      ? createElement('ul', inside, createElement('li', null, 'Item'))
      : null,
    createElement('button', { type: 'button' }, 'Elsewhere'),
  );
}

// Opens its panel on `pointerdown`, like a menu button that responds to the
// press rather than the click. The opener deliberately does not carry the
// handler, so the opening press counts as outside: only the late registration
// keeps it from closing the panel it just opened.
function OpensOnPress({
  onClickOutside,
}: {
  readonly onClickOutside: OnClickOutside;
}) {
  const [open, setOpen] = useState(false);
  const inside = useClickOutside(open ? onClickOutside : undefined);
  return createElement(
    Fragment,
    null,
    createElement(
      'button',
      {
        onPointerDown: () => {
          // A browser renders this update and runs its effects before the
          // press reaches `document`: it runs microtasks between listeners.
          // jsdom's synthetic dispatch does not, so flushSync supplies that
          // timing.
          flushSync(() => {
            setOpen(true);
          });
        },
        type: 'button',
      },
      'Open',
    ),
    open ? createElement('div', { ...inside, role: 'dialog' }, 'Panel') : null,
  );
}

// Testing Library marks the environment as act-managed, so React would warn
// about the bare native dispatch in the race test; lift that around it. React
// reads the flag off `globalThis`, where TypeScript declares no such property,
// so it is read and written through `Reflect`.
function outsideAct(run: () => void): void {
  const previous: unknown = Reflect.get(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
  try {
    run();
  } finally {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', previous);
  }
}

// A trigger and a panel that both carry the handler, the panel's content (one
// child stops propagation; one is portaled out of the panel's DOM), and an
// unrelated button elsewhere on the page.
function Popover({
  onClickOutside,
}: {
  readonly onClickOutside: OnClickOutside | undefined;
}) {
  const inside = useClickOutside(onClickOutside);
  const portaled = createPortal(
    createElement('button', { type: 'button' }, 'Portaled'),
    document.body,
  );
  return createElement(
    Fragment,
    null,
    createElement('button', { ...inside, type: 'button' }, 'Trigger'),
    createElement(
      'div',
      { ...inside, role: 'dialog' },
      createElement('button', { type: 'button' }, 'Panel action'),
      createElement(
        'button',
        {
          onPointerDown: (event: ReactPointerEvent) => {
            event.stopPropagation();
          },
          type: 'button',
        },
        'Stops propagation',
      ),
      portaled,
    ),
    createElement('button', { type: 'button' }, 'Elsewhere'),
  );
}

describe('useClickOutside', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Vitest globals are off, so Testing Library cannot register its own
    // auto-cleanup; unmount the rendered trees explicitly.
    cleanup();
    vi.useRealTimers();
  });

  it('calls the callback with the pointerdown of a press outside', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(createElement(Popover, { onClickOutside }));
    startListening();

    fireEvent.pointerDown(button('Elsewhere'));

    expect(onClickOutside).toHaveBeenCalledTimes(1);
    const [event] = onClickOutside.mock.lastCall ?? [];
    expect(event?.type).toBe('pointerdown');
    expect(event?.target).toBe(button('Elsewhere'));
  });

  it('ignores presses on the trigger, the panel, and anything in the panel', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(createElement(Popover, { onClickOutside }));
    startListening();

    fireEvent.pointerDown(button('Trigger'));
    fireEvent.pointerDown(screen.getByRole('dialog'));
    fireEvent.pointerDown(button('Panel action'));

    expect(onClickOutside).not.toHaveBeenCalled();
  });

  it('counts a press in a portal rendered from the panel as inside', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(createElement(Popover, { onClickOutside }));
    startListening();
    const portaled = button('Portaled');
    // The portal's DOM lives outside the panel's, so a DOM-containment check
    // would call this a press outside.
    expect(screen.getByRole('dialog').contains(portaled)).toBe(false);

    fireEvent.pointerDown(portaled);

    expect(onClickOutside).not.toHaveBeenCalled();
  });

  it('still dismisses after a press inside that stopped propagating', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(createElement(Popover, { onClickOutside }));
    startListening();

    // This press never reaches the document listener. A version that marks
    // "inside" with a flag for that listener to clear leaves it set, and the
    // next press outside is swallowed.
    fireEvent.pointerDown(button('Stops propagation'));
    fireEvent.pointerDown(button('Elsewhere'));

    expect(onClickOutside).toHaveBeenCalledTimes(1);
  });

  it('lets a toggle button close its menu, and a press outside close it too', () => {
    render(createElement(Menu));
    const menu = button('Menu');

    press(menu);
    startListening();
    expect(screen.queryByRole('list')).not.toBeNull();

    // A press on the trigger is inside, so only its own click acts on it.
    press(menu);
    expect(screen.queryByRole('list')).toBeNull();

    press(menu);
    startListening();
    press(button('Elsewhere'));
    expect(screen.queryByRole('list')).toBeNull();
  });

  describe('touch', () => {
    it('waits for the tap to complete before dismissing', () => {
      const onClickOutside = vi.fn<OnClickOutside>();
      render(createElement(Popover, { onClickOutside }));
      startListening();
      const elsewhere = button('Elsewhere');

      fireEvent.pointerDown(elsewhere, { pointerType: 'touch' });
      expect(onClickOutside).not.toHaveBeenCalled();

      fireEvent.click(elsewhere);
      expect(onClickOutside).toHaveBeenCalledTimes(1);
      const [event] = onClickOutside.mock.lastCall ?? [];
      expect(event?.type).toBe('pointerdown');
      expect(event?.pointerType).toBe('touch');
    });

    it('does not dismiss when the touch turns into a scroll', () => {
      const onClickOutside = vi.fn<OnClickOutside>();
      render(createElement(Popover, { onClickOutside }));
      startListening();
      const elsewhere = button('Elsewhere');

      fireEvent.pointerDown(elsewhere, { pointerType: 'touch' });
      // The browser takes the gesture over to scroll: it cancels the pointer,
      // and no click follows. A later click is someone else's (a keyboard
      // activation, say), not this touch's.
      fireEvent.pointerCancel(elsewhere, { pointerType: 'touch' });
      fireEvent.click(elsewhere);

      expect(onClickOutside).not.toHaveBeenCalled();
    });

    it('drops a touch still waiting for its click when the next press begins', () => {
      const onClickOutside = vi.fn<OnClickOutside>();
      render(createElement(Popover, { onClickOutside }));
      startListening();
      const action = button('Panel action');

      // A touch outside that neither completes nor is cancelled, then a tap
      // inside: the click belongs to the tap inside.
      fireEvent.pointerDown(button('Elsewhere'), { pointerType: 'touch' });
      fireEvent.pointerDown(action, { pointerType: 'touch' });
      fireEvent.click(action);

      expect(onClickOutside).not.toHaveBeenCalled();
    });
  });

  it('starts listening one tick late, so the press that opens the panel cannot close it', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(createElement(OpensOnPress, { onClickOutside }));
    const opener = button('Open');

    // A native dispatch outside `act`, so nothing defers React's work past the
    // press's trip to `document`.
    outsideAct(() => {
      opener.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });

    expect(screen.queryByRole('dialog')).not.toBeNull();
    expect(onClickOutside).not.toHaveBeenCalled();

    startListening();
    fireEvent.pointerDown(opener);
    expect(onClickOutside).toHaveBeenCalledTimes(1);
  });

  it('listens to nothing while disabled, and starts one tick after it is enabled', () => {
    const added = vi.spyOn(document, 'addEventListener');
    const onClickOutside = vi.fn<OnClickOutside>();
    const { rerender } = render(
      createElement(Popover, { onClickOutside: undefined }),
    );
    startListening();
    expect(added.mock.calls.map(([type]) => type)).not.toContain('pointerdown');

    rerender(createElement(Popover, { onClickOutside }));
    fireEvent.pointerDown(button('Elsewhere'));
    expect(onClickOutside).not.toHaveBeenCalled();

    startListening();
    fireEvent.pointerDown(button('Elsewhere'));
    expect(onClickOutside).toHaveBeenCalledTimes(1);
  });

  it('removes the listeners it added once it is disabled', () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const { rerender } = render(
      createElement(Popover, { onClickOutside: vi.fn<OnClickOutside>() }),
    );
    startListening();
    const ours = added.mock.calls.filter(([type]) => LISTENED.has(type));
    expect(ours).toHaveLength(LISTENED.size);

    rerender(createElement(Popover, { onClickOutside: undefined }));

    // Same type, listener, and capture flag: a removal whose capture flag does
    // not match the addition's removes nothing.
    expect(removed.mock.calls).toStrictEqual(expect.arrayContaining(ours));
  });

  it('calls the latest callback, not a stale one', () => {
    const first = vi.fn<OnClickOutside>();
    const second = vi.fn<OnClickOutside>();
    const { rerender } = render(
      createElement(Popover, { onClickOutside: first }),
    );
    startListening();

    rerender(createElement(Popover, { onClickOutside: second }));
    fireEvent.pointerDown(button('Elsewhere'));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('never starts listening if it unmounts within the first tick', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    const { unmount } = render(createElement(Popover, { onClickOutside }));

    unmount();
    startListening();
    fireEvent.pointerDown(document.body);

    expect(onClickOutside).not.toHaveBeenCalled();
  });

  it('listens once under StrictMode', () => {
    const onClickOutside = vi.fn<OnClickOutside>();
    render(
      createElement(
        StrictMode,
        null,
        createElement(Popover, { onClickOutside }),
      ),
    );
    startListening();

    fireEvent.pointerDown(button('Elsewhere'));

    expect(onClickOutside).toHaveBeenCalledTimes(1);
  });

  it('returns the same handlers object across renders', () => {
    const initialProps: {
      readonly onClickOutside: OnClickOutside | undefined;
    } = { onClickOutside: vi.fn<OnClickOutside>() };
    const { rerender, result } = renderHook(
      ({ onClickOutside }) => useClickOutside(onClickOutside),
      { initialProps },
    );
    const first = result.current;

    rerender({ onClickOutside: undefined });
    rerender({ onClickOutside: vi.fn<OnClickOutside>() });

    expect(result.current).toBe(first);
  });
});
