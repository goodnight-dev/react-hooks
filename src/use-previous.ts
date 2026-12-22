import { useState } from 'react';

// What the hook carries between renders: the `value` it saw last, and the one
// before that. One state object, not two `useState` calls, so both halves
// update in a single `setState`, and a function `value` is stored as data
// rather than mistaken for a lazy initializer or an updater (see
// use-previous.md § 2).
interface History<T> {
  readonly current: T;
  readonly previous: T | undefined;
}

/**
 * Return the value `value` had before it last changed — its previous
 * _distinct_ value — or `undefined` until it has changed once.
 *
 * Re-renders that leave `value` unchanged leave the result unchanged too: if a
 * parent re-renders for an unrelated reason, the previous value is still the
 * one from before the last real change, not a copy of the current one. Values
 * are compared with `Object.is`, the comparison React uses for state and
 * dependency arrays (so `NaN` equals itself).
 *
 * Built on React's documented pattern for storing information from previous
 * renders: the hook keeps the last value in state and, when `value` differs,
 * updates that state during render. React then discards the render in
 * progress and re-runs the component at once, before any child renders and
 * before anything commits, so no committed render ever pairs a new value with
 * a stale previous one. The cost is that one extra, discarded pass of the
 * calling component per change. Unlike the widespread version that reads a
 * ref during render, it follows the rules of React, so it is safe under
 * concurrent rendering and passes the React Compiler's lint rules. Like the
 * other utilities, it reads nothing outside React: SSR-safe as is.
 *
 * Pass a value whose identity is stable while it is unchanged: a primitive, a
 * prop, a piece of state, or a memoized value. An object or array literal
 * built during render is a new value every time the component runs, which
 * would record a change on every pass; React stops that loop with a
 * "Too many re-renders" error. Memoize derived values with `useMemo`.
 *
 * @typeParam T - the type of the tracked value.
 * @param value - the value to track.
 * @returns the value before its most recent change, or `undefined` if it has
 * not changed since the component mounted.
 *
 * @example
 * ```tsx
 * function Carousel({ index }: { index: number }) {
 *   const previous = usePrevious(index);
 *   // Slide forward or back depending on which way the index last moved.
 *   // An unrelated re-render does not flip it, because `previous` only
 *   // changes when `index` does.
 *   const direction =
 *     previous === undefined || index >= previous ? 'forward' : 'back';
 *   return <Slide key={index} direction={direction} />;
 * }
 * ```
 */
export function usePrevious<T>(value: T): T | undefined {
  const [history, setHistory] = useState<History<T>>(() => ({
    current: value,
    previous: undefined,
  }));

  if (!Object.is(history.current, value)) {
    // `value` changed since the last render. Record the change now, during
    // render: React throws this pass away and re-renders immediately with
    // the new history. Return the answer that re-render will give, so even
    // the discarded pass computes with the right value.
    setHistory({ current: value, previous: history.current });
    return history.current;
  }

  return history.previous;
}
