import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * How the latest copy went, as {@link useCopyToClipboard} reports it: `'idle'`
 * before the first copy and after a reset, `'copied'` when the write
 * succeeded, and `'error'` when it failed.
 */
export type CopyStatus = 'copied' | 'error' | 'idle';

/** Options for {@link useCopyToClipboard}. */
export interface CopyToClipboardOptions {
  /**
   * How many milliseconds the status shows a copy's outcome before it returns
   * to `'idle'`. Each copy restarts the countdown. Omit it to keep the outcome
   * until the next copy.
   */
  readonly resetAfter?: number | undefined;
}

// Each settled copy gets a new object, even when its outcome matches the last
// one, so the reset countdown restarts for every copy. A bare status string
// would make React skip the second 'copied' render, and the countdown would
// keep the first copy's schedule.
interface CopyResult {
  readonly status: CopyStatus;
}

const IDLE: CopyResult = { status: 'idle' };

/**
 * Copy text to the clipboard and report how it went: the "Copy link" button
 * that says "Copied!" for a moment afterward.
 *
 * Returns `[status, copy]`. `copy(text)` writes `text` with the async Clipboard
 * API and resolves to whether it worked. `status` is the latest copy's
 * outcome, for rendering.
 *
 * - **Call `copy` from the event handler.** The write starts before `copy`
 *   awaits anything, inside the click or key press that called it. Safari and
 *   Firefox only allow a write that comes from a user gesture, so have the text
 *   ready before the click rather than fetching it first.
 * - **The latest copy wins.** A slow failure from an earlier copy never
 *   overwrites a later copy's status. Each returned promise still reports its
 *   own copy.
 * - **It never rejects.** A refused write, or a page with no clipboard (plain
 *   HTTP not served from localhost), gives `'error'` and resolves to `false`.
 *   There is no `execCommand` fallback.
 * - **`resetAfter` makes the outcome brief.** The status returns to `'idle'`
 *   that many milliseconds after each copy finishes, so "Copied!" shows for
 *   the same time after every click. An `'error'` resets too.
 * - **Stable.** `copy` keeps one identity for the component's lifetime.
 *
 * `'copied'` means the write succeeded, not that the clipboard still holds the
 * text: the user may copy something else a moment later, and this hook never
 * reads the clipboard. It keeps its status in React state and does nothing
 * during render, so it is SSR-safe as is.
 *
 * @param options - `resetAfter`: milliseconds after each copy before the status
 * returns to `'idle'`. Omit it to keep the status until the next copy.
 * @returns the latest copy's status and a stable `copy` function, which
 * resolves to `true` when the text was written and `false` when it was not.
 *
 * @example
 * ```tsx
 * function CopyLink({ url }: { url: string }) {
 *   const [status, copy] = useCopyToClipboard({ resetAfter: 2000 });
 *   return (
 *     <button onClick={() => void copy(url)}>
 *       {status === 'copied' ? 'Copied!' : 'Copy link'}
 *     </button>
 *   );
 * }
 * ```
 */
export function useCopyToClipboard(
  options: CopyToClipboardOptions = {},
): readonly [status: CopyStatus, copy: (text: string) => Promise<boolean>] {
  const { resetAfter } = options;
  const [result, setResult] = useState(IDLE);
  // Numbers the copies, so only the latest one may set the status.
  const latestCopyRef = useRef(0);

  useEffect((): (() => void) | undefined => {
    if (resetAfter === undefined || result.status === 'idle') {
      return undefined;
    }
    const id = setTimeout(() => {
      setResult(IDLE);
    }, resetAfter);
    return () => {
      clearTimeout(id);
    };
  }, [result, resetAfter]);

  /* eslint-disable-next-line unicorn/consistent-boolean-name --
   * An action, named by its verb; it resolves to whether the write worked. */
  const copy = useCallback(async (text: string): Promise<boolean> => {
    latestCopyRef.current += 1;
    const thisCopy = latestCopyRef.current;
    // `writeText` starts the write before its first await, so it happens
    // inside the user gesture that called `copy`.
    const wasCopied = await writeText(text);
    if (thisCopy === latestCopyRef.current) {
      setResult({ status: wasCopied ? 'copied' : 'error' });
    }
    return wasCopied;
  }, []);

  return [result.status, copy];
}

// Resolves to whether the write worked and never rejects. Where the page is
// not a secure context, `navigator.clipboard` is undefined, and the TypeError
// that throws counts as a failure like any other.
/* eslint-disable-next-line unicorn/consistent-boolean-name --
 * An action, named by its verb; it resolves to whether the write worked. */
async function writeText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
