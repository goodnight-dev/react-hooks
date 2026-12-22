import { useEffect, useReducer } from 'react';

import { useLatestRef } from './use-latest-ref.js';

// The part of the browser's `CloseWatcher` this hook uses. TypeScript's DOM
// library does not declare it yet (as of 6.0), so `watchCloseRequests` checks
// for the constructor on `globalThis` before it uses one.
interface NativeCloseWatcher extends Watcher {
  readonly addEventListener: (type: 'close', listener: () => void) => void;
}

// Something watching for close requests, and how to stop it.
interface Watcher {
  readonly destroy: () => void;
}

// The fallback's watchers, newest last. Like the platform's, a watcher
// receives at most one close request: the one that closes it.
const escapeWatchers: (() => void)[] = [];

// The `keyCode` of a `keydown` that an input method editor (IME) processed.
const IME_KEY_CODE = 229;

/**
 * Call `onCloseRequest` when the user asks to close whatever is on top: Escape
 * on a keyboard, the back gesture on Android. The keyboard half of dismissing
 * menus, popovers, and dialogs, to pair with {@link useClickOutside}.
 *
 * It uses the browser's `CloseWatcher` where there is one (Chromium and
 * Firefox), and listens for Escape itself elsewhere (Safari before 27.3).
 *
 * - **The newest closes first.** Each request goes to the hook enabled most
 *   recently, so one Escape closes a menu inside a dialog and leaves the dialog
 *   open, and the next Escape closes the dialog. Through `CloseWatcher`, native
 *   modal dialogs and popovers share that order: a native popover opened over
 *   your panel takes the Escape first.
 * - **Focus can be anywhere.** A close request is page-wide, so it reaches a
 *   panel that never takes focus.
 * - **A canceled Escape is not a request.** A handler that calls
 *   `preventDefault()` on the Escape `keydown` (an input clearing its text
 *   first, say) keeps the panel open. `stopPropagation()` does not.
 * - **`undefined` disables it.** Pass `open ? close : undefined`. A disabled
 *   hook holds no place in the order.
 * - **It keeps listening.** If `onCloseRequest` leaves the hook enabled, the
 *   next request calls it again. It may be an inline closure: the latest one is
 *   always called, and a new one does not move the hook up the order.
 *
 * Without `CloseWatcher`, an Escape that belongs to an IME composition (one
 * that cancels a half-typed word) is not a request. It does nothing during
 * render and starts listening in an effect, so it is SSR-safe as is.
 *
 * @param onCloseRequest - called on each close request while the hook is
 * enabled. `undefined` disables the hook. May change between renders; the
 * latest is always called.
 *
 * @example
 * ```tsx
 * function Menu({ items }: { items: readonly string[] }) {
 *   const [open, setOpen] = useState(false);
 *   const close = () => setOpen(false);
 *   const inside = useClickOutside(open ? close : undefined);
 *   useCloseRequest(open ? close : undefined);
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
export function useCloseRequest(
  onCloseRequest: (() => void) | undefined,
): void {
  const callbackRef = useLatestRef(onCloseRequest);
  const isEnabled = onCloseRequest !== undefined;
  // A watcher is destroyed by the request that closes it, so each request bumps
  // this count, and a hook still enabled afterward starts a new watcher.
  const [requests, countRequest] = useReducer((count: number) => count + 1, 0);

  useEffect((): (() => void) | undefined => {
    if (!isEnabled) {
      return undefined;
    }
    const watcher = watchCloseRequests(() => {
      countRequest();
      callbackRef.current?.();
    });
    return () => {
      watcher.destroy();
    };
  }, [isEnabled, requests, callbackRef]);
}

// Whether a value is a function, the most that can be checked of a constructor
// without calling it. The one checked here is the platform's own.
function isWatcherClass(value: unknown): value is new () => NativeCloseWatcher {
  return typeof value === 'function';
}

// The `keydown` that a browser with close watchers would turn into a close
// request: an Escape that no handler canceled. The HTML spec fires `keydown`
// first and skips the close request if it was canceled, so this listens on
// `window` in the bubble phase, after every other handler has had its chance.
// An Escape that belongs to an IME composition only cancels the composition.
// MDN's check for one adds `keyCode` 229, the value of a `keydown` the IME
// processed, because `isComposing` can be false on such a `keydown`.
function onKeyDown(event: KeyboardEvent): void {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    /* eslint-disable-next-line @typescript-eslint/no-deprecated,
       unicorn/prefer-keyboard-event-key -- see above */
    event.keyCode === IME_KEY_CODE
  ) {
    return;
  }

  // The newest watcher is destroyed before it closes, as the platform does, so
  // the next request goes to the one below it.
  const close = escapeWatchers.pop();
  if (escapeWatchers.length === 0) {
    globalThis.removeEventListener('keydown', onKeyDown);
  }
  close?.();
}

// The browser's `CloseWatcher` where it has one, so a close request is whatever
// the platform says it is (Escape, Android's back gesture) and the watcher
// takes its place in the same stack as native `<dialog>` and `popover`
// elements. Read when called, never at module scope, so importing this module
// on the server touches nothing.
function watchCloseRequests(onClose: () => void): Watcher {
  // Widened to `object`, since `in` narrows that type but not
  // `typeof globalThis`.
  const scope: object = globalThis;
  if (!('CloseWatcher' in scope) || !isWatcherClass(scope.CloseWatcher)) {
    return watchEscape(onClose);
  }
  const watcher = new scope.CloseWatcher();
  watcher.addEventListener('close', onClose);
  return watcher;
}

// The fallback, for browsers without `CloseWatcher`: one shared `keydown`
// listener while any watcher is active, and a stack in which only the newest
// watcher hears each Escape.
function watchEscape(onClose: () => void): Watcher {
  const watcher = (): void => {
    onClose();
  };
  if (escapeWatchers.length === 0) {
    globalThis.addEventListener('keydown', onKeyDown);
  }
  escapeWatchers.push(watcher);

  return {
    destroy: () => {
      const index = escapeWatchers.indexOf(watcher);
      if (index === -1) {
        return;
      }
      escapeWatchers.splice(index, 1);
      if (escapeWatchers.length === 0) {
        globalThis.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}
