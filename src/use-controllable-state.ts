import type { Dispatch, SetStateAction } from 'react';
import { useCallback, useInsertionEffect, useRef, useState } from 'react';

import { useLatestRef } from './use-latest-ref.js';

/**
 * Options for {@link useControllableState}.
 *
 * @typeParam T - the type of the state.
 */
export interface ControllableStateOptions<T> {
  /**
   * The value while the hook is uncontrolled. Only its first value is used,
   * like `useState`'s initial value. A function is stored as the value, not
   * called.
   */
  readonly defaultValue: T;

  /**
   * Called with each new value `setValue` makes, in the event that made it,
   * controlled or not. Skipped when the new value is the current one
   * (`Object.is`). `setValue` calls the newest `onChange`.
   */
  readonly onChange?: ((value: T) => void) | undefined;

  /**
   * The value while the hook is controlled: on every render that passes a
   * `value` other than `undefined`. Pass `null` or `''` for an empty
   * controlled value.
   */
  readonly value?: T | undefined;
}

// Each set stores a new object, so React renders the component even when the
// value matches the stored one. That render's commit is what puts the pending
// value back to the value that rendered (see use-controllable-state.md).
interface Stored<T> {
  readonly value: T;
}

/**
 * State that a component keeps for itself until its parent takes control:
 * the controlled-or-uncontrolled pattern behind a component library's inputs,
 * tabs, and disclosures, in one hook.
 *
 * Returns `[value, setValue]`, like `useState`. While the parent passes a
 * `value` other than `undefined`, the hook is controlled: it returns that
 * `value`, and `setValue` reports each change through `onChange`, which the
 * parent accepts by passing the new `value` or declines by ignoring it.
 * Otherwise the hook is uncontrolled: it keeps its own state, starting at
 * `defaultValue`, and still reports each change through `onChange`.
 *
 * - **`onChange` runs in the event that made the change.** `setValue` calls
 *   it directly, in both modes, so React renders the parent and the component
 *   in one pass, as React's guide to effects recommends. It is skipped when
 *   the new value is the current one (`Object.is`), as `useState` skips a
 *   render.
 * - **Updaters chain within an event.** `setValue((previous) => next)` sees
 *   the result of an earlier call in the same event, in both modes, so two
 *   increments add two. A change the parent declined is forgotten at the next
 *   render, and the next updater starts from the parent's value.
 * - **The mode is read on every render,** from whether `value` is
 *   `undefined`, the way React DOM reads an input's `value`. Switching modes
 *   is not supported: decide once for the component's lifetime.
 * - **Function values are data.** `defaultValue` and `value` may be
 *   functions. To set one, pass an updater that returns it
 *   (`setValue(() => fn)`), as with `useState`.
 * - **Stable.** `setValue` keeps one identity for the component's lifetime
 *   and calls the newest `onChange`.
 *
 * It keeps its state in React and reads nothing outside it, so it is SSR-safe
 * as is: the server renders `value`, or `defaultValue`.
 *
 * @typeParam T - the type of the state.
 * @param options - `value` while controlled, `defaultValue` while not, and
 * `onChange` for every change.
 * @returns the current value and a stable `setValue`, which takes a value or
 * an updater.
 *
 * @example
 * ```tsx
 * interface DisclosureProps {
 *   readonly children: ReactNode;
 *   readonly defaultOpen?: boolean;
 *   readonly onOpenChange?: (isOpen: boolean) => void;
 *   readonly open?: boolean;
 * }
 *
 * function Disclosure({
 *   children,
 *   defaultOpen = false,
 *   onOpenChange,
 *   open,
 * }: DisclosureProps) {
 *   const [isOpen, setIsOpen] = useControllableState({
 *     defaultValue: defaultOpen,
 *     onChange: onOpenChange,
 *     value: open,
 *   });
 *   const toggle = () => setIsOpen((previous) => !previous);
 *   return (
 *     <section>
 *       <button aria-expanded={isOpen} onClick={toggle}>
 *         Details
 *       </button>
 *       {isOpen && children}
 *     </section>
 *   );
 * }
 *
 * // Uncontrolled: <Disclosure>…</Disclosure>
 * // Controlled: <Disclosure open={isOpen} onOpenChange={setIsOpen}>…
 * ```
 */
export function useControllableState<T>({
  defaultValue,
  onChange,
  value,
}: ControllableStateOptions<T>): readonly [
  value: T,
  setValue: Dispatch<SetStateAction<T>>,
] {
  // Wrapped in an object, a function `defaultValue` is stored as data rather
  // than called as a lazy initializer.
  const [stored, setStored] = useState<Stored<T>>(() => ({
    value: defaultValue,
  }));
  const current = value === undefined ? stored.value : value;

  // The value the next updater starts from. `setValue` moves it ahead, so the
  // updaters of one event chain; after every commit it goes back to the value
  // that rendered, which drops a change the parent declined. An insertion
  // effect runs first after a commit, before any layout effect that might call
  // `setValue`. It has no dependency list because the reset must follow every
  // commit, even one that leaves `current` unchanged.
  const pendingRef = useRef(current);
  useInsertionEffect(() => {
    pendingRef.current = current;
  });

  const onChangeRef = useLatestRef(onChange);

  const setValue = useCallback(
    (next: SetStateAction<T>): void => {
      const previous = pendingRef.current;
      const resolved = isUpdater(next) ? next(previous) : next;
      if (Object.is(resolved, previous)) {
        return;
      }
      pendingRef.current = resolved;
      // Stored in both modes. While controlled, the new object only forces the
      // render whose commit resets `pendingRef`.
      setStored({ value: resolved });
      onChangeRef.current?.(resolved);
    },
    [onChangeRef],
  );

  return [current, setValue];
}

function isUpdater<T>(next: SetStateAction<T>): next is (previous: T) => T {
  return typeof next === 'function';
}
