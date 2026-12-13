import {
  type RefCallback,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

/**
 * What {@link useRemovalFocus} returns: the call that notes a removal, and a
 * ref callback for each row's focus target.
 */
export interface RemovalFocus<Key> {
  readonly removing: (key: Key) => void;
  readonly target: (key: Key) => RefCallback<HTMLElement>;
}

// The removal waiting for its row to leave. Boxed, so that a key which is
// itself `undefined` still reads as a note.
interface PendingRemoval<Key> {
  readonly key: Key;
}

/**
 * Keep keyboard focus in a list when a row the user removed leaves it: focus
 * moves to the same control on the row that takes its place.
 *
 * A row's remove button usually opens a confirmation, and the row leaves only
 * once the request behind it succeeds and the list is fetched again. By then
 * the button that had focus, or the dialog that took it, has left with the row,
 * and focus falls back to the body: the next Tab starts again from the top of
 * the page. Dialogs return focus to the button that opened them, which does
 * nothing once that button is gone. The list outlives its rows and knows their
 * order, so this hook belongs to the list.
 *
 * - **Note the removal when the user confirms it.** Call `removing(key)` then,
 *   not when the request succeeds: a callback tied to a component that leaves
 *   with the row may never run. A note for a key that never leaves, because the
 *   request failed, does nothing, and a later note replaces it. A key that is
 *   not in the list is ignored.
 * - **The row that takes its place.** Once the noted key has left `keys`,
 *   focus moves to the target of the next row that is still in the list, else
 *   of the last one before it. With no rows left, or no target on that row, it
 *   moves to `fallback`'s element, such as the list's heading with
 *   `tabIndex={-1}`.
 * - **Only when focus was lost.** If the user has moved on (typed in a search
 *   box while the request was out), focus stays where they put it.
 * - **Either order.** It moves focus in a layout effect after the commit in
 *   which the key left, before the browser paints. It works whether the row
 *   leaves before its dialog returns focus to the row's button, or after: a
 *   dialog's return to a button that has left does nothing.
 * - **Stable.** The returned object keeps one identity for the component's
 *   lifetime. `target(key)` returns a new ref callback on each call, which
 *   React swaps on each render at no real cost; the hook reads no ref during
 *   render, so it is SSR-safe as is.
 *
 * Keys are compared as `Array.prototype.includes` compares them, and should be
 * unique and stable, like React's own keys.
 *
 * @typeParam Key the type of the rows' keys.
 * @param keys the keys of the rows currently in the list, in order.
 * @param fallback the element that takes focus when no row can: one that stays
 * on the page while the list empties, such as the list's heading.
 * @returns `removing`, to call when the user confirms removing a row, and
 * `target`, which makes the ref callback for a row's focus target, usually its
 * remove button.
 *
 * @example
 * ```tsx
 * function Invites({ invites, revoke }: InvitesProps) {
 *   const heading = useRef<HTMLHeadingElement>(null);
 *   const focus = useRemovalFocus(
 *     invites.map((invite) => invite.id),
 *     heading,
 *   );
 *   return (
 *     <section>
 *       <h2 ref={heading} tabIndex={-1}>
 *         Invites
 *       </h2>
 *       <ul>
 *         {invites.map((invite) => (
 *           <li key={invite.id}>
 *             {invite.name}
 *             <button
 *               ref={focus.target(invite.id)}
 *               onClick={() => {
 *                 focus.removing(invite.id);
 *                 revoke(invite.id);
 *               }}
 *             >
 *               Revoke
 *             </button>
 *           </li>
 *         ))}
 *       </ul>
 *     </section>
 *   );
 * }
 * ```
 */
export function useRemovalFocus<Key>(
  keys: readonly Key[],
  fallback: RefObject<HTMLElement | null>,
): RemovalFocus<Key> {
  // Each row's focus target, kept up to date by the ref callbacks `target`
  // hands out, which React calls only while it commits.
  const targetsRef = useRef(new Map<Key, HTMLElement>());
  // The keys as of the last commit: where `removing` checks that a key is in
  // the list, and where the effect finds the rows around one that just left.
  // Read only from event handlers and effects, never during render.
  const keysRef = useRef(keys);
  const pendingRef = useRef<PendingRemoval<Key> | undefined>(undefined);

  // After every commit, and before the browser paints it. By now React has
  // attached the rows' ref callbacks, since a component's children commit
  // before its own layout effects run.
  useLayoutEffect(() => {
    const previous = keysRef.current;
    keysRef.current = keys;
    const pending = pendingRef.current;
    if (pending === undefined || keys.includes(pending.key)) {
      return;
    }
    pendingRef.current = undefined;
    if (!isFocusLost()) {
      return;
    }
    const neighbor = findNeighbor(previous, keys, pending.key);
    const element =
      (neighbor === undefined ? undefined : targetsRef.current.get(neighbor)) ??
      fallback.current;
    element?.focus();
  });

  return useMemo<RemovalFocus<Key>>(
    () => ({
      removing: (key) => {
        if (keysRef.current.includes(key)) {
          pendingRef.current = { key };
        }
      },
      target: (key) => (element) => {
        const targets = targetsRef.current;
        // React 19 calls the returned cleanup, rather than this callback with
        // `null`, when it detaches the element, so a `null` here is ignored.
        if (element !== null) {
          targets.set(key, element);
        }
        // Called before React attaches the next render's callback, which sets
        // the entry again straight after.
        return () => {
          targets.delete(key);
        };
      },
    }),
    [],
  );
}

// The row that takes a removed row's place: the first row after it that is
// still in the list, else the last one before it, else `undefined`.
// `removing` notes only a key that is in the list, so `previous`, the keys
// of the commit before the one it left in, holds it.
function findNeighbor<Key>(
  previous: readonly Key[],
  current: readonly Key[],
  removed: Key,
): Key | undefined {
  const index = previous.indexOf(removed);
  const remaining = new Set(current);
  return (
    previous.slice(index + 1).find((key) => remaining.has(key)) ??
    previous.slice(0, index).findLast((key) => remaining.has(key))
  );
}

// Whether keyboard focus has nowhere to be: nothing is focused, the body is,
// or the focused element has left the page. Browsers differ on when they move
// focus off an element that leaves the page, so a detached element counts too.
function isFocusLost(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body || !active.isConnected;
}
