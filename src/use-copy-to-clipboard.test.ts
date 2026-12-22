import { act, cleanup, renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CopyToClipboardOptions } from './use-copy-to-clipboard.js';
import { useCopyToClipboard } from './use-copy-to-clipboard.js';

// The resetAfter under test, in milliseconds, and half of it.
const RESET_AFTER = 2_000;
const HALFWAY = 1_000;
// Far longer than any reset countdown.
const LONG_WAIT = 60_000;

type Copy = (text: string) => Promise<boolean>;
interface Deferred {
  readonly promise: Promise<void>;
  readonly reject: (reason: Readonly<Error>) => void;
  readonly resolve: () => void;
}

// A write that settles only when the test says so.
const deferred = (): Deferred => {
  let resolve!: () => void;
  let reject!: (reason: Readonly<Error>) => void;
  /* eslint-disable-next-line unicorn/prefer-promise-with-resolvers --
   * Promise.withResolvers is ES2024, newer than the ES2023 lib that this
   * repository compiles against. */
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
};

const refused = (): DOMException =>
  new DOMException('Write permission denied.', 'NotAllowedError');

// Copies inside `act`, so the status update lands before the test reads it.
/* eslint-disable-next-line unicorn/consistent-boolean-name --
 * Actions, named by their verbs; each resolves to whether the write worked. */
const copyNow = async (copy: Copy, text: string): Promise<boolean> => {
  let wasCopied: boolean | undefined;
  await act(async () => {
    wasCopied = await copy(text);
  });
  if (wasCopied === undefined) {
    throw new Error('copy did not settle');
  }
  return wasCopied;
};

// Moves the fake clock inside `act`, so a reset lands before the test reads it.
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe('useCopyToClipboard', () => {
  type WriteText = (text: string) => Promise<void>;
  let writeText: Mock<WriteText>;

  // jsdom has no Clipboard API, as on a page that is not a secure context.
  // Each test gets a working stub, and the test for the missing clipboard
  // removes it.
  beforeEach(() => {
    writeText = vi.fn<WriteText>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('starts idle and writes nothing', () => {
    const { result } = renderHook(() => useCopyToClipboard());

    expect(result.current[0]).toBe('idle');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('writes the text, resolves to true, and reports copied', async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    const wasCopied = await copyNow(result.current[1], 'https://example.com');

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('https://example.com');
    expect(wasCopied).toBe(true);
    expect(result.current[0]).toBe('copied');
  });

  // Safari refuses a write made outside the event handler of a user gesture,
  // so the write has to start synchronously inside `copy`, before any await.
  it('starts the write before it awaits anything', async () => {
    const { result } = renderHook(() => useCopyToClipboard());

    const copying = result.current[1]('now');

    expect(writeText).toHaveBeenCalledWith('now');
    await act(async () => {
      await copying;
    });
  });

  it('reports an error and resolves to false when the write is refused', async () => {
    writeText.mockRejectedValueOnce(refused());
    const { result } = renderHook(() => useCopyToClipboard());

    const wasCopied = await copyNow(result.current[1], 'secret');

    expect(wasCopied).toBe(false);
    expect(result.current[0]).toBe('error');
  });

  it('reports an error and resolves to false where there is no clipboard', async () => {
    Reflect.deleteProperty(navigator, 'clipboard');
    expect('clipboard' in navigator).toBe(false);
    const { result } = renderHook(() => useCopyToClipboard());

    const wasCopied = await copyNow(result.current[1], 'secret');

    expect(wasCopied).toBe(false);
    expect(result.current[0]).toBe('error');
  });

  it('copies again after an error', async () => {
    writeText.mockRejectedValueOnce(refused());
    const { result } = renderHook(() => useCopyToClipboard());
    await copyNow(result.current[1], 'first');

    const wasCopied = await copyNow(result.current[1], 'second');

    expect(wasCopied).toBe(true);
    expect(result.current[0]).toBe('copied');
  });

  describe('quick copies', () => {
    it('keeps a later success when an earlier copy fails late', async () => {
      const first = deferred();
      const second = deferred();
      writeText
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const { result } = renderHook(() => useCopyToClipboard());
      const [, copy] = result.current;
      const firstCopy = copy('first');
      const secondCopy = copy('second');
      let firstCopied: boolean | undefined;
      let secondCopied: boolean | undefined;

      await act(async () => {
        second.resolve();
        secondCopied = await secondCopy;
      });
      expect(result.current[0]).toBe('copied');

      await act(async () => {
        first.reject(refused());
        firstCopied = await firstCopy;
      });

      expect(result.current[0]).toBe('copied');
      // Each promise still reports its own copy.
      expect(firstCopied).toBe(false);
      expect(secondCopied).toBe(true);
    });

    it('keeps a later failure when an earlier copy succeeds late', async () => {
      const first = deferred();
      const second = deferred();
      writeText
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const { result } = renderHook(() => useCopyToClipboard());
      const [, copy] = result.current;
      const firstCopy = copy('first');
      const secondCopy = copy('second');

      await act(async () => {
        second.reject(refused());
        await secondCopy;
      });
      expect(result.current[0]).toBe('error');

      await act(async () => {
        first.resolve();
        await firstCopy;
      });

      expect(result.current[0]).toBe('error');
    });
  });

  describe('resetAfter', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('returns to idle resetAfter ms after a copy', async () => {
      const { result } = renderHook(() =>
        useCopyToClipboard({ resetAfter: RESET_AFTER }),
      );
      await copyNow(result.current[1], 'text');

      advance(RESET_AFTER - 1);
      expect(result.current[0]).toBe('copied');

      advance(1);
      expect(result.current[0]).toBe('idle');
    });

    it('resets an error too', async () => {
      writeText.mockRejectedValueOnce(refused());
      const { result } = renderHook(() =>
        useCopyToClipboard({ resetAfter: RESET_AFTER }),
      );
      await copyNow(result.current[1], 'text');
      expect(result.current[0]).toBe('error');

      advance(RESET_AFTER);

      expect(result.current[0]).toBe('idle');
    });

    // The second copy's outcome is the same as the first's. It must still
    // count from its own finish, or "Copied!" would vanish 500 ms after the
    // second click.
    it('restarts the countdown for every copy, even with the same outcome', async () => {
      // The second click comes this far into the first copy's countdown.
      const secondClick = 1_500;
      const { result } = renderHook(() =>
        useCopyToClipboard({ resetAfter: RESET_AFTER }),
      );
      await copyNow(result.current[1], 'first');
      advance(secondClick);

      await copyNow(result.current[1], 'second');
      advance(HALFWAY);
      expect(result.current[0]).toBe('copied');

      advance(HALFWAY);
      expect(result.current[0]).toBe('idle');
    });

    it('keeps the outcome when resetAfter is omitted', async () => {
      const { result } = renderHook(() => useCopyToClipboard());
      await copyNow(result.current[1], 'text');

      advance(LONG_WAIT);

      expect(result.current[0]).toBe('copied');
    });

    it('stops the countdown when resetAfter is removed', async () => {
      const initialProps: CopyToClipboardOptions = { resetAfter: RESET_AFTER };
      const { rerender, result } = renderHook(
        (options: CopyToClipboardOptions) => useCopyToClipboard(options),
        { initialProps },
      );
      await copyNow(result.current[1], 'text');
      advance(HALFWAY);

      rerender({ resetAfter: undefined });
      advance(LONG_WAIT);

      expect(result.current[0]).toBe('copied');
    });

    it('clears its countdown when unmounted', async () => {
      const { result, unmount } = renderHook(() =>
        useCopyToClipboard({ resetAfter: RESET_AFTER }),
      );
      await copyNow(result.current[1], 'text');
      expect(vi.getTimerCount()).toBe(1);

      unmount();

      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('returns the same copy function across renders and copies', async () => {
    const { rerender, result } = renderHook(() => useCopyToClipboard());
    const [, copy] = result.current;

    await copyNow(copy, 'text');
    rerender();

    expect(result.current[1]).toBe(copy);
  });
});
