import { act, render, renderHook } from '@testing-library/react';
import type { Dispatch, ReactElement, SetStateAction } from 'react';
import {
  createElement,
  StrictMode,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import type { Root } from 'react-dom/client';
import { hydrateRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderServerMarkup } from '../test/render-server-markup.js';

import { useControllableState } from './use-controllable-state.js';

// The value each test starts from.
const STARTING = 0;
// The values one and two increments past STARTING.
const AFTER_ONE = STARTING + 1;
const AFTER_TWO = AFTER_ONE + 1;
// What a controlling parent passes, apart from STARTING so the two cannot be
// mistaken for each other.
const PARENT_VALUE = 7;
// A defaultValue that a controlled hook must never show.
const IGNORED_DEFAULT = 99;

const increment = (previous: number): number => previous + 1;

// Renders `useControllableState`'s value as text, for the server tests.
function Field({ value }: { readonly value?: number | undefined }) {
  const [current] = useControllableState({ defaultValue: STARTING, value });
  return createElement('output', null, String(current));
}

// Server-renders `element`, then hydrates that markup in a real container, the
// way a server-rendered app boots in the browser.
function hydrate(element: ReactElement) {
  const container = renderServerMarkup(element);

  const onRecoverableError = vi.fn<(error: unknown) => void>();
  let root: Root | undefined;
  act(() => {
    root = hydrateRoot(container, element, { onRecoverableError });
  });

  return { container, onRecoverableError, root };
}

describe('useControllableState', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('starts at defaultValue while uncontrolled', () => {
    const { result } = renderHook(() =>
      useControllableState({ defaultValue: STARTING }),
    );

    expect(result.current[0]).toBe(STARTING);
  });

  it('keeps its own state and reports each change while uncontrolled', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() =>
      useControllableState({ defaultValue: STARTING, onChange }),
    );

    act(() => {
      result.current[1](AFTER_ONE);
    });

    expect(result.current[0]).toBe(AFTER_ONE);
    expect(onChange.mock.calls).toStrictEqual([[AFTER_ONE]]);
  });

  it('reads defaultValue only on the first render', () => {
    const { rerender, result } = renderHook(
      ({ defaultValue }) => useControllableState({ defaultValue }),
      { initialProps: { defaultValue: STARTING } },
    );

    rerender({ defaultValue: AFTER_ONE });

    expect(result.current[0]).toBe(STARTING);
  });

  it('returns value while controlled and reports changes without keeping them', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() =>
      useControllableState({
        defaultValue: IGNORED_DEFAULT,
        onChange,
        value: PARENT_VALUE,
      }),
    );
    expect(result.current[0]).toBe(PARENT_VALUE);

    act(() => {
      result.current[1](increment);
    });

    expect(result.current[0]).toBe(PARENT_VALUE);
    expect(onChange.mock.calls).toStrictEqual([[PARENT_VALUE + 1]]);
  });

  it('treats null as a controlled value', () => {
    const { result } = renderHook(() =>
      useControllableState<null | string>({
        defaultValue: 'draft',
        value: null,
      }),
    );

    expect(result.current[0]).toBeNull();
  });

  it('follows a parent that accepts each change', () => {
    const { result } = renderHook(() => {
      const [parentValue, setParentValue] = useState(STARTING);
      return useControllableState({
        defaultValue: IGNORED_DEFAULT,
        onChange: setParentValue,
        value: parentValue,
      });
    });

    act(() => {
      result.current[1](AFTER_ONE);
    });

    expect(result.current[0]).toBe(AFTER_ONE);
  });

  it('chains updaters within one event while uncontrolled', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() =>
      useControllableState({ defaultValue: STARTING, onChange }),
    );

    act(() => {
      result.current[1](increment);
      result.current[1](increment);
    });

    expect(result.current[0]).toBe(AFTER_TWO);
    expect(onChange.mock.calls).toStrictEqual([[AFTER_ONE], [AFTER_TWO]]);
  });

  it('chains updaters within one event while controlled', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() => {
      const [parentValue, setParentValue] = useState(STARTING);
      return useControllableState({
        defaultValue: IGNORED_DEFAULT,
        onChange: (value) => {
          onChange(value);
          setParentValue(value);
        },
        value: parentValue,
      });
    });

    act(() => {
      result.current[1](increment);
      result.current[1](increment);
    });

    expect(result.current[0]).toBe(AFTER_TWO);
    expect(onChange.mock.calls).toStrictEqual([[AFTER_ONE], [AFTER_TWO]]);
  });

  it('forgets a change the parent declined', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() =>
      useControllableState({
        defaultValue: IGNORED_DEFAULT,
        onChange,
        value: STARTING,
      }),
    );

    // Each event starts again from the parent's value. Without a render after
    // the first one, the same request would come out one higher every time.
    act(() => {
      result.current[1](increment);
    });
    act(() => {
      result.current[1](increment);
    });
    act(() => {
      result.current[1](increment);
    });

    expect(result.current[0]).toBe(STARTING);
    expect(onChange.mock.calls).toStrictEqual([
      [AFTER_ONE],
      [AFTER_ONE],
      [AFTER_ONE],
    ]);
  });

  it('forgets a declined change before a child layout effect calls setValue', () => {
    const onChange = vi.fn<(value: number) => void>();
    let setFromOutside: Dispatch<SetStateAction<number>> | undefined;
    const keepSetter = (setValue: Dispatch<SetStateAction<number>>) => {
      setFromOutside = setValue;
    };

    function Child({
      setValue,
      shouldSet,
    }: {
      readonly setValue: Dispatch<SetStateAction<number>>;
      readonly shouldSet: boolean;
    }) {
      useLayoutEffect(() => {
        if (shouldSet) {
          setValue(increment);
        }
      }, [setValue, shouldSet]);
      return null;
    }

    // Controlled by a parent that declines every change. It hands its setter
    // out from an effect, after the commit, never during render.
    function DecliningField({
      onSetter,
      shouldSet,
    }: {
      readonly onSetter: (setValue: Dispatch<SetStateAction<number>>) => void;
      readonly shouldSet: boolean;
    }) {
      const [, setValue] = useControllableState({
        defaultValue: IGNORED_DEFAULT,
        onChange,
        value: STARTING,
      });
      useEffect(() => {
        onSetter(setValue);
      }, [onSetter, setValue]);
      return createElement(Child, { setValue, shouldSet });
    }

    const { rerender } = render(
      createElement(DecliningField, { onSetter: keepSetter, shouldSet: false }),
    );
    // A declined change and the render that tells the child to set: the child's
    // layout effect runs before its parent's, so only a reset that comes even
    // earlier lets it start from the parent's value.
    act(() => {
      setFromOutside?.(increment);
      rerender(
        createElement(DecliningField, {
          onSetter: keepSetter,
          shouldSet: true,
        }),
      );
    });

    expect(onChange.mock.calls).toStrictEqual([[AFTER_ONE], [AFTER_ONE]]);
  });

  it('skips onChange when the value would not change', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(() =>
      useControllableState({ defaultValue: STARTING, onChange }),
    );

    act(() => {
      result.current[1](STARTING);
      result.current[1]((previous) => previous);
    });

    expect(onChange.mock.calls).toStrictEqual([]);
  });

  it('updates the parent and the hook in one render', () => {
    const renders: (readonly [parentValue: number, value: number])[] = [];
    const { result } = renderHook(() => {
      const [parentValue, setParentValue] = useState(STARTING);
      const [value, setValue] = useControllableState({
        defaultValue: STARTING,
        onChange: setParentValue,
      });
      renders.push([parentValue, value]);
      return setValue;
    });

    act(() => {
      result.current(increment);
    });

    // One render after the first, with both updated: `onChange` ran in the
    // same event, not from an effect after the commit.
    expect(renders).toStrictEqual([
      [STARTING, STARTING],
      [AFTER_ONE, AFTER_ONE],
    ]);
  });

  it('keeps setValue stable and calls the newest onChange', () => {
    const first = vi.fn<(value: number) => void>();
    const newest = vi.fn<(value: number) => void>();
    const { rerender, result } = renderHook(
      ({ onChange }) =>
        useControllableState({ defaultValue: STARTING, onChange }),
      { initialProps: { onChange: first } },
    );
    const [, setValue] = result.current;

    rerender({ onChange: newest });
    act(() => {
      result.current[1](increment);
    });

    expect(result.current[1]).toBe(setValue);
    expect(first.mock.calls).toStrictEqual([]);
    expect(newest.mock.calls).toStrictEqual([[AFTER_ONE]]);
  });

  it('stores function values as data, never calling them', () => {
    const first = vi.fn<() => string>();
    const second = vi.fn<() => string>();
    const { result } = renderHook(() =>
      useControllableState({ defaultValue: first }),
    );
    expect(result.current[0]).toBe(first);

    act(() => {
      result.current[1](() => second);
    });

    expect(result.current[0]).toBe(second);
    expect(first.mock.calls).toStrictEqual([]);
    expect(second.mock.calls).toStrictEqual([]);
  });

  it('calls onChange once per change under Strict Mode', () => {
    const onChange = vi.fn<(value: number) => void>();
    const { result } = renderHook(
      () => useControllableState({ defaultValue: STARTING, onChange }),
      { wrapper: StrictMode },
    );

    act(() => {
      result.current[1](increment);
      result.current[1](increment);
    });

    expect(result.current[0]).toBe(AFTER_TWO);
    expect(onChange.mock.calls).toStrictEqual([[AFTER_ONE], [AFTER_TWO]]);
  });

  it('renders defaultValue on the server and hydrates without a mismatch', () => {
    const { container, onRecoverableError, root } = hydrate(
      createElement(Field),
    );

    expect(container.textContent).toBe(String(STARTING));
    expect(onRecoverableError).not.toHaveBeenCalled();

    act(() => {
      root?.unmount();
    });
  });

  it('renders the controlled value on the server and hydrates without a mismatch', () => {
    const { container, onRecoverableError, root } = hydrate(
      createElement(Field, { value: PARENT_VALUE }),
    );

    expect(container.textContent).toBe(String(PARENT_VALUE));
    expect(onRecoverableError).not.toHaveBeenCalled();

    act(() => {
      root?.unmount();
    });
  });
});
