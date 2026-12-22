import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, RefObject } from 'react';
import { createElement, createRef, StrictMode, useRef } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RemovalFocus } from './use-removal-focus.js';
import { useRemovalFocus } from './use-removal-focus.js';

interface ListProps {
  // the row whose confirmation is open: a focusable stand-in for a dialog
  // rendered from the row, which leaves with it
  readonly confirming?: string;
  // a fallback from outside the list, in place of its own heading
  readonly fallback?: RefObject<HTMLElement | null>;
  // render no element for the fallback ref
  readonly noFallback?: boolean;
  readonly onRender?: (focus: RemovalFocus<string>) => void;
  readonly rows: readonly string[];
  // render a focusable stand-in for one confirmation dialog shared by the
  // whole list, outside the rows, which can outlive the row it removes
  readonly sharedDialog?: boolean;
  // rows rendered without a remove button, so without a focus target
  readonly untargeted?: readonly string[];
}

// A list as a consumer builds one: a heading to fall back to, a search box to
// move on to, and a remove button on each row that notes the removal.
function List({
  confirming,
  fallback,
  noFallback = false,
  onRender,
  rows,
  sharedDialog = false,
  untargeted = [],
}: ListProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRemovalFocus(rows, fallback ?? heading);
  onRender?.(focus);
  return createElement(
    'section',
    null,
    noFallback
      ? null
      : createElement(
          'h2',
          /* eslint-disable-next-line react-hooks/refs --
           * JSX hands a ref to React the same way; as a plain call,
           * `createElement` reads to the compiler as a function that might
           * read the ref, though it only passes the ref along. */
          { ref: heading, tabIndex: -1 },
          'Invites',
        ),
    createElement('input', { 'aria-label': 'Search' }),
    createElement(
      'ul',
      null,
      rows.map((row) =>
        createElement(
          'li',
          { key: row },
          row,
          untargeted.includes(row)
            ? null
            : createElement(
                'button',
                {
                  onClick: () => {
                    focus.removing(row);
                  },
                  ref: focus.target(row),
                  type: 'button',
                },
                `Remove ${row}`,
              ),
          confirming === row
            ? createElement('button', { type: 'button' }, 'Confirm')
            : null,
        ),
      ),
    ),
    sharedDialog
      ? createElement('button', { type: 'button' }, 'Confirm removal')
      : null,
  );
}

const sharedConfirmButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Confirm removal' });

// A MutationObserver reports in a microtask after the commit that changed the
// page; let it.
const observed = async (): Promise<void> => {
  await Promise.resolve();
};

const removeButton = (row: string): HTMLElement =>
  screen.getByRole('button', { name: `Remove ${row}` });

// The user confirms removing `row` and focus is back on its button, as once a
// dialog has closed and returned focus to the button that opened it.
const confirmRemoval = (row: string): void => {
  const button = removeButton(row);
  button.focus();
  fireEvent.click(button);
};

// The list inside StrictMode, which mounts it twice and double-invokes its ref
// callbacks and effects.
const strict = (rows: readonly string[]): ReactElement =>
  createElement(StrictMode, null, createElement(List, { rows }));

// Focus falls to the body, with nothing focused.
const dropFocus = (): void => {
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    active.blur();
  }
};

describe('useRemovalFocus', () => {
  afterEach(() => {
    // Vitest globals are off, so Testing Library cannot register its own
    // auto-cleanup; unmount the rendered trees explicitly.
    cleanup();
  });

  it('moves focus to the next row when a middle row leaves', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('b');
    rerender(createElement(List, { rows: ['a', 'c'] }));

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('moves focus to the row before when the last row leaves', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('c');
    rerender(createElement(List, { rows: ['a', 'b'] }));

    expect(document.activeElement).toBe(removeButton('b'));
  });

  it('moves focus to the fallback when the only row leaves', () => {
    const { rerender } = render(createElement(List, { rows: ['a'] }));

    confirmRemoval('a');
    rerender(createElement(List, { rows: [] }));

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Invites' }),
    );
  });

  it('moves focus to the fallback when the row in its place has no target', () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c'], untargeted: ['c'] }),
    );

    confirmRemoval('b');
    rerender(createElement(List, { rows: ['a', 'c'], untargeted: ['c'] }));

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Invites' }),
    );
  });

  it('leaves focus on the body when there is no fallback either', () => {
    const { rerender } = render(
      createElement(List, { noFallback: true, rows: ['a'] }),
    );

    confirmRemoval('a');
    rerender(createElement(List, { noFallback: true, rows: [] }));

    expect(document.activeElement).toBe(document.body);
  });

  it('moves focus when the focused element left with the row', () => {
    const { rerender } = render(
      createElement(List, { confirming: 'b', rows: ['a', 'b', 'c'] }),
    );

    fireEvent.click(removeButton('b'));
    screen.getByRole('button', { name: 'Confirm' }).focus();
    rerender(createElement(List, { rows: ['a', 'c'] }));

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('finds the row in its place after other rows have come and gone', () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c', 'd', 'e'] }),
    );

    confirmRemoval('c');
    rerender(createElement(List, { rows: ['b', 'c', 'd', 'e'] }));
    rerender(createElement(List, { rows: ['b', 'd', 'e'] }));

    expect(document.activeElement).toBe(removeButton('d'));
  });

  it('skips the rows after it that left in the same commit', () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c', 'd'] }),
    );

    confirmRemoval('b');
    rerender(createElement(List, { rows: ['a', 'd'] }));

    expect(document.activeElement).toBe(removeButton('d'));
  });

  it('allows for rows before it that left in the same commit', () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c', 'd'] }),
    );

    confirmRemoval('b');
    rerender(createElement(List, { rows: ['c', 'd'] }));

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('leaves focus where the user moved it', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));
    const search = screen.getByRole('textbox', { name: 'Search' });

    confirmRemoval('b');
    search.focus();
    rerender(createElement(List, { rows: ['a', 'c'] }));

    expect(document.activeElement).toBe(search);
  });

  it('does nothing while the noted row stays', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('b');
    dropFocus();
    rerender(createElement(List, { rows: ['a', 'b', 'c'] }));

    expect(document.activeElement).toBe(document.body);
  });

  it('does nothing when a row other than the noted one leaves', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('b');
    dropFocus();
    rerender(createElement(List, { rows: ['b', 'c'] }));

    expect(document.activeElement).toBe(document.body);
  });

  it('counts focus on an element that has left the page as lost', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));
    // Browsers differ on when they move focus off an element that leaves the
    // page; jsdom does it at once, so this stands in for one that waits.
    const detached = document.createElement('button');

    confirmRemoval('b');
    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => detached,
    });
    try {
      rerender(createElement(List, { rows: ['a', 'c'] }));
    } finally {
      Reflect.deleteProperty(document, 'activeElement');
    }

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('moves focus once a shared dialog that outlived the row leaves with it', async () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c'], sharedDialog: true }),
    );

    fireEvent.click(removeButton('b'));
    sharedConfirmButton().focus();
    rerender(createElement(List, { rows: ['a', 'c'], sharedDialog: true }));
    await observed();

    expect(document.activeElement).toBe(sharedConfirmButton());

    rerender(createElement(List, { rows: ['a', 'c'] }));
    await observed();

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('moves focus to the fallback once a shared dialog leaves after the only row', async () => {
    const { rerender } = render(
      createElement(List, { rows: ['a'], sharedDialog: true }),
    );

    fireEvent.click(removeButton('a'));
    sharedConfirmButton().focus();
    rerender(createElement(List, { rows: [], sharedDialog: true }));
    rerender(createElement(List, { rows: [] }));
    await observed();

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Invites' }),
    );
  });

  it('finds the row in its place among the rows left when the dialog goes', async () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c', 'd'], sharedDialog: true }),
    );

    fireEvent.click(removeButton('b'));
    sharedConfirmButton().focus();
    rerender(
      createElement(List, { rows: ['a', 'c', 'd'], sharedDialog: true }),
    );
    rerender(createElement(List, { rows: ['a', 'd'], sharedDialog: true }));
    await observed();

    expect(document.activeElement).toBe(sharedConfirmButton());

    rerender(createElement(List, { rows: ['a', 'd'] }));
    await observed();

    expect(document.activeElement).toBe(removeButton('d'));
  });

  it('leaves focus where the user moved it while a shared dialog closed', async () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c'], sharedDialog: true }),
    );
    const search = screen.getByRole('textbox', { name: 'Search' });

    fireEvent.click(removeButton('b'));
    sharedConfirmButton().focus();
    rerender(createElement(List, { rows: ['a', 'c'], sharedDialog: true }));
    search.focus();
    rerender(createElement(List, { rows: ['a', 'c'] }));
    await observed();

    expect(document.activeElement).toBe(search);
  });

  it('stops waiting for a shared dialog when a later removal is noted', async () => {
    const { rerender } = render(
      createElement(List, { rows: ['a', 'b', 'c', 'd'], sharedDialog: true }),
    );

    fireEvent.click(removeButton('b'));
    sharedConfirmButton().focus();
    rerender(
      createElement(List, { rows: ['a', 'c', 'd'], sharedDialog: true }),
    );
    fireEvent.click(removeButton('d'));
    rerender(createElement(List, { rows: ['a', 'c', 'd'] }));
    await observed();

    expect(document.activeElement).toBe(document.body);
  });

  it('stops waiting for a shared dialog once the list unmounts', async () => {
    const page = createRef<HTMLHeadingElement>();
    const view = (rows: readonly string[], hasList: boolean): ReactElement =>
      createElement(
        'main',
        null,
        createElement('h1', { ref: page, tabIndex: -1 }, 'Page'),
        hasList
          ? createElement(List, { fallback: page, rows, sharedDialog: true })
          : null,
      );
    const { rerender } = render(view(['a', 'b'], true));

    fireEvent.click(removeButton('b'));
    sharedConfirmButton().focus();
    rerender(view(['a'], true));
    rerender(view(['a'], false));
    await observed();

    expect(document.activeElement).toBe(document.body);
  });

  it('moves focus once per note', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('b');
    rerender(createElement(List, { rows: ['a', 'c'] }));
    dropFocus();
    rerender(createElement(List, { rows: ['c'] }));

    expect(document.activeElement).toBe(document.body);
  });

  it('lets a later note replace an earlier one', () => {
    const { rerender } = render(createElement(List, { rows: ['a', 'b', 'c'] }));

    confirmRemoval('a');
    confirmRemoval('c');
    dropFocus();
    rerender(createElement(List, { rows: ['b', 'c'] }));

    expect(document.activeElement).toBe(document.body);

    rerender(createElement(List, { rows: ['b'] }));

    expect(document.activeElement).toBe(removeButton('b'));
  });

  it('ignores a note for a key that is not in the list', () => {
    let focus: RemovalFocus<string> | undefined;
    const onRender = (latest: RemovalFocus<string>): void => {
      focus = latest;
    };
    const { rerender } = render(
      createElement(List, { onRender, rows: ['a', 'b', 'c'] }),
    );

    confirmRemoval('b');
    focus?.removing('z');
    rerender(createElement(List, { onRender, rows: ['a', 'c'] }));

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('keeps the target of a row whose ref callback is called with null', () => {
    let focus: RemovalFocus<string> | undefined;
    const onRender = (latest: RemovalFocus<string>): void => {
      focus = latest;
    };
    const { rerender } = render(
      createElement(List, { onRender, rows: ['a', 'b'] }),
    );

    // React 18 detached an element this way; React 19 calls the cleanup
    focus?.target('b')(null);
    confirmRemoval('a');
    rerender(createElement(List, { onRender, rows: ['b'] }));

    expect(document.activeElement).toBe(removeButton('b'));
  });

  it('works under StrictMode', () => {
    const { rerender } = render(strict(['a', 'b', 'c']));

    confirmRemoval('b');
    rerender(strict(['a', 'c']));

    expect(document.activeElement).toBe(removeButton('c'));
  });

  it('keeps one identity across renders', () => {
    const onRender = vi.fn<(focus: RemovalFocus<string>) => void>();
    const { rerender } = render(
      createElement(List, { onRender, rows: ['a', 'b'] }),
    );

    rerender(createElement(List, { onRender, rows: ['a'] }));

    const [first, second] = onRender.mock.calls.map(([focus]) => focus);
    expect(second).toBe(first);
  });

  it('does nothing once the list has unmounted', () => {
    const { unmount } = render(createElement(List, { rows: ['a', 'b'] }));

    confirmRemoval('a');
    unmount();

    expect(document.activeElement).toBe(document.body);
  });

  it('renders on the server without touching the document', () => {
    const html = renderToString(createElement(List, { rows: ['a', 'b'] }));

    expect(html).toContain('Remove a');
    expect(html).toContain('Remove b');
  });
});
