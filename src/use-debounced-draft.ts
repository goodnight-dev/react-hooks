import type { Dispatch, SetStateAction } from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { useLatestRef } from './use-latest-ref.js';

// What the hook keeps between renders. One state object, so the render that
// adopts a new `value` updates all of it in one `setState`; and the draft sits
// inside an object, so a function draft is stored as data, never called as a
// lazy initializer (see use-debounced-draft.md).
interface DraftState<T> {
  // What the input shows.
  readonly draft: T;
  // The draft on its way to `value`, if any.
  readonly inFlight: InFlight<T> | undefined;
  // The `value` this state last adopted.
  readonly value: T;
}

// The draft the hook last passed to `commit`, kept until `value` shows it. A
// box, so that a committed `undefined` differs from no commit at all.
interface InFlight<T> {
  readonly draft: T;
}

/**
 * A draft of `value` for an input to edit, committed back through `commit`
 * once the typing pauses: a search box bound to the URL, say, that keeps up
 * with every key but writes the URL only when the user stops.
 *
 * Returns `[draft, setDraft, flush]`. The draft starts as `value`, and
 * `setDraft` changes it at once, like `useState`'s setter. Once the draft has
 * stood unchanged for `delay` milliseconds, the hook calls `commit` with it;
 * the parent stores it, and it comes back as the new `value`.
 *
 * - **Outside changes replace the draft.** When `value` changes to anything
 *   but the draft the hook committed (the back button, a link, a reset), the
 *   draft becomes the new `value` and a waiting commit is dropped, so a stale
 *   draft is never pushed back over it.
 * - **The hook's own commit does not.** When `value` changes to the draft it
 *   committed, the draft is kept, so typing that went on while the commit was
 *   on its way survives a `value` that arrives late, as a router's navigation
 *   rendered in a transition does.
 * - **Only real changes are committed.** A draft equal to `value`
 *   (`Object.is`), or to a commit still on its way, is not committed.
 * - **`flush` commits a waiting draft at once,** for an Enter key that moves
 *   on before the wait is over. A waiting commit is dropped when the component
 *   unmounts; call `flush` first (on blur, say) to keep it.
 * - **Stable.** `setDraft` and `flush` keep one identity for the component's
 *   lifetime. The newest `commit` is the one called, and a new `commit` on
 *   each render does not restart the wait; a new `delay` does.
 * - **Function values are data.** `value` may be a function. To set a
 *   function draft, pass an updater that returns it (`setDraft(() => fn)`), as
 *   with `useState`.
 *
 * It keeps its state in React and reads nothing outside it, so it is SSR-safe
 * as is: the server renders `value`.
 *
 * @typeParam T - the type of the value, and so of the draft.
 * @param value - the committed value, which the draft starts from and follows.
 * @param commit - called with the draft once it has stood for `delay`, or at
 * once by `flush`.
 * @param delay - how long the draft must stand unchanged before it is
 * committed, in milliseconds.
 * @returns the draft, a stable `setDraft` that takes a value or an updater,
 * and a stable `flush`.
 *
 * @example
 * ```tsx
 * function SearchBox() {
 *   const [searchParams, setSearchParams] = useSearchParams();
 *   const [draft, setDraft, flush] = useDebouncedDraft(
 *     searchParams.get('q') ?? '',
 *     (query) => {
 *       setSearchParams(
 *         (params) => {
 *           params.set('q', query);
 *           return params;
 *         },
 *         { replace: true },
 *       );
 *     },
 *     300,
 *   );
 *   return (
 *     <input
 *       onChange={(event) => setDraft(event.currentTarget.value)}
 *       onKeyDown={(event) => {
 *         if (event.key === 'Enter') {
 *           flush();
 *         }
 *       }}
 *       type="search"
 *       value={draft}
 *     />
 *   );
 * }
 * ```
 */
export function useDebouncedDraft<T>(
  value: T,
  commit: (draft: NoInfer<T>) => void,
  delay: number,
): readonly [
  draft: T,
  setDraft: Dispatch<SetStateAction<T>>,
  flush: () => void,
] {
  const [state, setState] = useState<DraftState<T>>(() => ({
    draft: value,
    inFlight: undefined,
    value,
  }));

  // `value` changed since the last render: adopt it now, during render, the
  // way React's guide adjusts state when a prop changes. React throws this
  // pass away and renders again at once with the new state.
  const hasValueChanged = !Object.is(state.value, value);
  const current = hasValueChanged ? adopt(state, value) : state;
  if (hasValueChanged) {
    setState(current);
  }
  const { draft, inFlight } = current;

  // A commit waits while the draft differs from `value` and from the draft
  // already on its way.
  const isWaiting =
    !Object.is(draft, value) &&
    (inFlight === undefined || !Object.is(draft, inFlight.draft));

  const commitRef = useLatestRef(commit);
  // The commit the armed timer will make, for `flush` to make early.
  const commitNowRef = useRef<(() => void) | null>(null);

  // A layout effect, so the render that replaces the draft clears the old
  // timer within its own commit: no moment is left for the timer to fire with
  // the stale draft (see use-debounced-draft.md).
  useLayoutEffect((): (() => void) | undefined => {
    if (!isWaiting) {
      return undefined;
    }
    const timer = setTimeout(() => {
      commitNowRef.current?.();
    }, delay);
    commitNowRef.current = () => {
      commitNowRef.current = null;
      setState((previous) => ({ ...previous, inFlight: { draft } }));
      commitRef.current(draft);
    };
    return () => {
      clearTimeout(timer);
      commitNowRef.current = null;
    };
  }, [commitRef, delay, draft, isWaiting]);

  const setDraft = useCallback((next: SetStateAction<T>): void => {
    setState((previous) => {
      const resolved = isUpdater(next) ? next(previous.draft) : next;
      return Object.is(resolved, previous.draft)
        ? previous
        : { ...previous, draft: resolved };
    });
  }, []);

  const flush = useCallback((): void => {
    commitNowRef.current?.();
  }, []);

  return [draft, setDraft, flush];
}

// Adopts a `value` that changed since the last render. If it is the draft the
// hook committed, arriving, the draft is kept: it may have moved on while the
// commit was on its way. Any other change came from outside, and replaces it.
function adopt<T>(state: DraftState<T>, value: T): DraftState<T> {
  const isOwnCommit =
    state.inFlight !== undefined && Object.is(state.inFlight.draft, value);
  return {
    draft: isOwnCommit ? state.draft : value,
    inFlight: undefined,
    value,
  };
}

function isUpdater<T>(next: SetStateAction<T>): next is (previous: T) => T {
  return typeof next === 'function';
}
