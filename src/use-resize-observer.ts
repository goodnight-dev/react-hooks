import type { RefCallback } from 'react';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';

/** The size of the element {@link useResizeObserver} observes. */
export interface ElementSize {
  /** The observed element's content-box height in CSS pixels. */
  readonly height: number;
  /** The observed element's content-box width in CSS pixels. */
  readonly width: number;
}

const getServerSnapshot = (): undefined => undefined;

/**
 * Observe an element's size, via `ResizeObserver`, staying in sync as it
 * changes.
 *
 * Returns a tuple of a **callback ref** to attach and the element's latest
 * `{ width, height }` (content box, in CSS pixels). Attach the ref with
 * `<div ref={ref}>`; the hook observes whatever element the ref currently
 * holds, re-observing if it changes and disconnecting on unmount.
 *
 * The element-scoped counterpart to [`useWindowSize`](./use-window-size.ts):
 * same `{ width, height }` shape, but for one element rather than the viewport.
 * Backed by `useSyncExternalStore` — the attached element is tracked in state,
 * `subscribe` creates the observer (keyed on the element), and the size is
 * `undefined` on the server and until the first measurement commits. Unlike
 * `useWindowSize`'s per-field `undefined` (the viewport always exists), the
 * whole value is `undefined` until an element is attached and measured, since
 * until then there is nothing to size.
 *
 * @typeParam T - the element type the ref attaches to (defaults to `Element`).
 * @returns `[ref, size]` — the callback ref to attach, and the element's content
 * box `{ width, height }` or `undefined` before the first measurement.
 *
 * @example
 * ```tsx
 * const [ref, size] = useResizeObserver<HTMLDivElement>();
 * return <div ref={ref}>{size ? `${size.width} × ${size.height}` : 'measuring…'}</div>;
 * ```
 */
export function useResizeObserver<T extends Element = Element>(): readonly [
  RefCallback<T>,
  ElementSize | undefined,
] {
  const [element, setElement] = useState<null | T>(null);
  const ref = useCallback<RefCallback<T>>((node) => {
    setElement(node);
  }, []);

  const sizeRef = useRef<ElementSize | undefined>(undefined);

  const subscribe = useCallback(
    (onStoreChange: () => void): (() => void) => {
      if (element === null) {
        return () => {
          // Nothing to observe until the ref is attached.
        };
      }
      const observer = new ResizeObserver((entries) => {
        const entry = entries.at(-1);
        if (entry === undefined) {
          return;
        }
        const { height, width } = entry.contentRect;
        const previous = sizeRef.current;
        // Only replace the cached snapshot when a dimension actually changed, so
        // getSnapshot stays reference-stable and a redundant callback does not
        // force a re-render (same technique as useWindowSize).
        if (previous?.width === width && previous.height === height) {
          return;
        }

        sizeRef.current = { height, width };
        onStoreChange();
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        sizeRef.current = undefined;
      };
    },
    [element],
  );

  const getSnapshot = useCallback(
    (): ElementSize | undefined => sizeRef.current,
    [],
  );

  const size = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [ref, size] as const;
}
