import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useMemo, useRef } from 'react';

import { useLatestRef } from './use-latest-ref.js';

/**
 * The event handler {@link useClickOutside} returns. Spread it onto every
 * element whose presses count as inside: usually the trigger and the panel.
 */
export interface ClickOutsideHandlers {
  /** Marks a press on this element, or in its React tree, as inside. */
  readonly onPointerDownCapture: (event: ReactPointerEvent) => void;
}

/**
 * Call `onClickOutside` when the user presses anywhere outside a set of
 * elements: the "dismiss on click outside" behind menus, popovers, and
 * dropdowns.
 *
 * Returns an event handler to spread onto every element whose presses count as
 * inside, usually the trigger and the panel. Inside means inside those
 * elements' React trees, not their DOM trees, so a press in a portal rendered
 * from the panel (a nested menu, a date picker's calendar) is inside wherever
 * its DOM ends up.
 *
 * - **Spread it on the trigger too.** Otherwise a press on a toggle button is
 *   outside: the panel closes on `pointerdown`, then the button's own click
 *   opens it again.
 * - **A press, not a click.** It listens for `pointerdown`, so a mouse press
 *   closes the panel before focus moves, and a press that starts inside (a text
 *   selection dragged past the edge) never dismisses. A touch waits for its tap
 *   to complete, so a touch that turns into a scroll never dismisses.
 * - **`undefined` disables it.** Pass `open ? close : undefined` and nothing
 *   listens while the panel is closed. The handler keeps its shape, so it can
 *   be spread unconditionally.
 * - **Safe to open on `pointerdown`.** The document listener starts one tick
 *   after the hook is enabled, so the press that opened the panel cannot also
 *   close it.
 * - **Stable.** The returned object keeps one identity for the component's
 *   lifetime, and `onClickOutside` may be an inline closure: the latest one is
 *   always called.
 *
 * Keyboard users cannot click outside, so pair it with {@link useCloseRequest},
 * which closes on Escape. Like {@link useHoverPrefetch}, it reads nothing
 * during render and attaches its listeners in an effect, so it is SSR-safe as
 * is.
 *
 * Spread order matters: an `onPointerDownCapture` of your own placed after the
 * spread replaces the hook's, and one placed before it is replaced. To keep
 * both, call the hook's handler from yours.
 *
 * @param onClickOutside - called with the `pointerdown` of a press outside:
 * right away for a mouse or pen, and once the tap completes for touch.
 * `undefined` disables the hook. May change between renders; the latest is
 * always used.
 * @returns a stable `onPointerDownCapture` handler to spread onto the trigger,
 * the panel, and anything else whose presses count as inside.
 *
 * @example
 * ```tsx
 * function Menu({ items }: { items: readonly string[] }) {
 *   const [open, setOpen] = useState(false);
 *   const inside = useClickOutside(open ? () => setOpen(false) : undefined);
 *   return (
 *     <>
 *       <button {...inside} onClick={() => setOpen(!open)}>
 *         Menu
 *       </button>
 *       {open && (
 *         <ul {...inside}>
 *           {items.map((item) => (
 *             <li key={item}>{item}</li>
 *           ))}
 *         </ul>
 *       )}
 *     </>
 *   );
 * }
 * ```
 */
export function useClickOutside(
  onClickOutside: ((event: PointerEvent) => void) | undefined,
): ClickOutsideHandlers {
  const callbackRef = useLatestRef(onClickOutside);
  // The native event of the latest press inside. The document listener
  // compares identities rather than reading a flag, so a press that never
  // reaches the document (a handler inside stopped it) cannot leave a stale
  // "inside" behind for the next press to find.
  const insidePressRef = useRef<Event | null>(null);
  const isEnabled = onClickOutside !== undefined;

  useEffect((): (() => void) | undefined => {
    if (!isEnabled) {
      return undefined;
    }

    // A touch outside waits for its tap's click. A touch that turns into a
    // scroll or a pinch never produces one: the browser cancels the pointer
    // instead. Either way, the next press starts over.
    let pendingTouch: PointerEvent | undefined;

    const onPointerDown = (event: PointerEvent): void => {
      pendingTouch = undefined;
      if (event === insidePressRef.current) {
        return;
      }
      if (event.pointerType === 'touch') {
        pendingTouch = event;
        return;
      }
      callbackRef.current?.(event);
    };
    const onClick = (): void => {
      const press = pendingTouch;
      pendingTouch = undefined;
      if (press !== undefined) {
        callbackRef.current?.(press);
      }
    };
    const onPointerCancel = (): void => {
      pendingTouch = undefined;
    };

    // Registered one tick late. When a press enables the hook (say, a
    // `pointerdown` that opens the panel), React commits and runs this effect
    // while that press is still on its way to `document`; a listener added now
    // would receive it and dismiss the panel at once. A microtask would not be
    // late enough: during a real user event the browser runs microtasks between
    // listeners, before the press reaches `document`.
    const timer = setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown);
      document.addEventListener('click', onClick, { capture: true });
      document.addEventListener('pointercancel', onPointerCancel, {
        capture: true,
      });
    }, 0);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('click', onClick, { capture: true });
      document.removeEventListener('pointercancel', onPointerCancel, {
        capture: true,
      });
    };
  }, [isEnabled, callbackRef]);

  // Capture phase: React runs capture handlers top-down along the component
  // tree, portals included, so the press is recorded before anything inside can
  // stop it, and before it bubbles out to the document listener.
  return useMemo<ClickOutsideHandlers>(
    () => ({
      onPointerDownCapture: (event) => {
        insidePressRef.current = event.nativeEvent;
      },
    }),
    [],
  );
}
