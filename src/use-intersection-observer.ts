import type { RefCallback } from 'react';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';

const getServerSnapshot = (): undefined => undefined;

/**
 * Observe when an element enters or leaves the viewport (or a `root`), via
 * `IntersectionObserver`.
 *
 * Returns a tuple of a **callback ref** to attach to the element and the latest
 * `IntersectionObserverEntry`. Attach the ref with `<div ref={ref}>`; the hook
 * observes whatever element the ref currently holds, re-observing if it changes
 * and disconnecting on unmount. The entry is the raw observer entry, so a
 * consumer reads whatever it needs — `entry?.isIntersecting`,
 * `entry?.intersectionRatio`, `entry?.boundingClientRect`.
 *
 * Backed by `useSyncExternalStore`: the attached element is tracked in state,
 * `subscribe` creates the observer (keyed on the element and options, so it
 * re-subscribes when they change), and the entry is `undefined` on the server —
 * and until the first observation commits on the client — the same "unknown
 * until proven otherwise" contract the other subscription hooks use.
 *
 * @typeParam T - the element type the ref attaches to (defaults to `Element`).
 * @param options - `IntersectionObserver` options (`root`, `rootMargin`,
 * `threshold`). Keep them stable — an inline object is fine, but a `threshold`
 * array or a `root` built fresh each render re-creates the observer every
 * render; hoist or memoize those.
 * @returns `[ref, entry]` — the callback ref to attach, and the latest
 * `IntersectionObserverEntry` or `undefined` before the first observation.
 *
 * @example
 * ```tsx
 * const [ref, entry] = useIntersectionObserver({ threshold: 0.5 });
 * return (
 *   <section ref={ref}>
 *     {entry?.isIntersecting ? <HeavyChart /> : <Placeholder />}
 *   </section>
 * );
 * ```
 */
export function useIntersectionObserver<T extends Element = Element>(
  options: IntersectionObserverInit = {},
): readonly [RefCallback<T>, IntersectionObserverEntry | undefined] {
  const { root = null, rootMargin = '0px', threshold = 0 } = options;

  const [element, setElement] = useState<null | T>(null);
  const ref = useCallback<RefCallback<T>>((node) => {
    setElement(node);
  }, []);

  const entryRef = useRef<IntersectionObserverEntry | undefined>(undefined);

  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (element === null) {
        return () => {
          // Nothing to observe until the ref is attached.
        };
      }
      const observer = new IntersectionObserver(
        (entries) => {
          const latest = entries.at(-1);
          if (latest === undefined) {
            return;
          }

          entryRef.current = latest;
          onStoreChange();
        },
        { root, rootMargin, threshold },
      );
      observer.observe(element);
      return () => {
        observer.disconnect();
        entryRef.current = undefined;
      };
    },
    [element, root, rootMargin, threshold],
  );

  const getSnapshot = useCallback(
    (): IntersectionObserverEntry | undefined => entryRef.current,
    [],
  );

  const entry = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [ref, entry] as const;
}
