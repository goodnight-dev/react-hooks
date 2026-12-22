import type { RefObject } from 'react';
import { useEffect, useRef } from 'react';

/**
 * Keep a ref pointing at the latest `value`, synced after each commit.
 *
 * An **internal** building block for this package's timing utilities
 * (`useDebouncedCallback`, `useThrottledCallback`, `useInterval`, `useTimeout`)
 * and for `useClickOutside`. Each needs a stable identity that nonetheless
 * always sees the newest `callback` (and `delay`) — exactly a ref whose
 * `current` an effect keeps current — so this collapses the `useRef` +
 * sync-`useEffect` pair they would otherwise each repeat.
 *
 * The sync runs in an effect (after commit), not during render: a concurrent
 * render can be discarded, so mutating a ref mid-render could leave it holding a
 * value from a render that never committed. The one rule that follows is **read
 * `ref.current` only after commit** — in effects, event handlers, timers — never
 * during render, where it still holds the previous value. Every use of it in
 * this package obeys that, which is why it stays internal rather than public;
 * see use-latest-ref.md.
 *
 * @typeParam T - the type of the value.
 * @internal
 * @param value - the value to track; the returned ref's `current` catches up
 * to it after each commit.
 * @returns a stable ref whose `current` holds the latest committed `value`.
 */
export function useLatestRef<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, undefined);
  return ref;
}
