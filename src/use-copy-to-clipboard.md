# `useCopyToClipboard`

> Copy text to the clipboard and report how it went: the "Copy link"
> button that says "Copied!" for a moment afterward.

## Chosen implementation

```ts
const IDLE: CopyResult = { status: 'idle' };

async function writeText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function useCopyToClipboard(
  options: CopyToClipboardOptions = {},
): readonly [
  status: CopyStatus,
  copy: (text: string) => Promise<boolean>,
] {
  const { resetAfter } = options;
  const [result, setResult] = useState(IDLE);
  const latestCopyRef = useRef(0);

  useEffect(() => {
    if (resetAfter === undefined || result.status === 'idle') return;
    const id = setTimeout(() => setResult(IDLE), resetAfter);
    return () => clearTimeout(id);
  }, [result, resetAfter]);

  const copy = useCallback(async (text: string): Promise<boolean> => {
    const thisCopy = ++latestCopyRef.current;
    const wasCopied = await writeText(text);
    if (thisCopy === latestCopyRef.current) {
      setResult({ status: wasCopied ? 'copied' : 'error' });
    }
    return wasCopied;
  }, []);

  return [result.status, copy];
}
```

The package's third interaction hook, after
[`useHoverPrefetch`](./use-hover-prefetch.md) and
[`useClickOutside`](./use-click-outside.md). Those two return event
handlers to spread onto elements; this one returns a function to call
from a handler of your own. The README's description of the family now
covers both shapes.

Every app with a "Copy link" or "Copy code" button writes one of
these. The prior art differs on three questions: whether "copied"
waits for the write to succeed, which copy the status describes when
copies overlap, and how long the outcome stays on screen.

Why this one:

- **Not a subscription.** The clipboard is state that lives outside
  React, which sounds like a job for `useSyncExternalStore` and the
  Subscriptions family. But this hook never reads the clipboard.
  Reading costs far more than writing: Chromium asks for the
  `clipboard-read` permission, and Firefox and Safari show a "Paste"
  menu the user has to click (MDN, Clipboard API security
  considerations). What the hook reports is how its own write went,
  and that exists only in React, so it is plain `useState`.
- **One status with three values.** `'idle' | 'copied' | 'error'`, in
  place of the `copied` boolean and `error` field that Mantine's
  `useClipboard` keeps side by side. Two flags leave room for a
  combination that should never occur, and the union lets TypeScript
  check a `switch` over every case. A component renders from one
  value.
- **It waits for the write.** The status becomes `'copied'` only after
  `writeText` resolves. Zag's clipboard machine enters its `copied`
  state when the copy starts and never looks at the write's promise.
  VueUse's `useClipboard` falls back to `execCommand('copy')` when the
  write fails and sets `copied` without checking that either. Both can
  say "Copied!" when nothing was copied.
- **The latest copy wins.** Writes are asynchronous, and nothing
  promises that two of them settle in the order they started. Each
  copy takes a number, and only the latest one may set the status; an
  earlier copy still resolves its own promise. Mantine guards the same
  way with a `copyId` ref. usehooks-ts does not, so a slow failure
  from an earlier copy clears its copied text after a later copy has
  succeeded.
- **The write starts before the first `await`.** Firefox and Safari
  require transient user activation for a write (MDN), and WebKit's
  [announcement of the API](https://webkit.org/blog/10855/async-clipboard-api/)
  says a write made outside a user gesture's event handler is rejected
  at once. An `async` function runs synchronously up to its first
  `await`, so `navigator.clipboard.writeText` runs inside the click
  that called `copy`. A test fails if anything is awaited first. The
  caller is bound by the same rule; see Gotchas.
- **It never rejects.** `copy` resolves to `true` or `false`. A
  promise that could reject would need a `catch` at every call site,
  or leave an unhandled rejection each time a write is refused, and
  `onClick={() => void copy(url)}` is the call this hook is for. The
  boolean serves code that reacts once rather than renders:
  `if (await copy(url)) toast('Copied')`. A page with no clipboard
  fails the same way. `navigator.clipboard` exists only in secure
  contexts, and reading `writeText` from `undefined` throws inside the
  `try`.
- **`resetAfter` counts from every copy.** Each settled copy stores a
  new `{ status }` object, so two copies with the same outcome are
  still two different states, and the effect that owns the countdown
  restarts for the second one. With a bare status string, React would
  skip the second `'copied'` render as unchanged, and "Copied!" would
  vanish on the first copy's schedule, possibly a moment after the
  second click. Mantine also restarts, clearing and re-arming its
  timer after each success.
- **No default duration.** Omit `resetAfter` and the outcome stays
  until the next copy. Libraries disagree on a default (VueUse waits
  1500 ms, Mantine 2000, Zag 3000), so the call site should say. The
  status describes the latest copy, so an `'error'` resets on the same
  schedule as `'copied'`. Mantine resets only its `copied` flag and
  keeps `error` until the next success or `reset()`.
- **Stable `copy`.** `useCallback` with no dependencies: it reads only
  a ref and the state setter. It can go straight into a memoized
  child's props.
- **Nothing runs during render.** The status starts as `'idle'` on the
  server and on the client, and the clipboard is touched only when
  `copy` is called, so the hook is SSR-safe as is.

## Alternatives considered

### 1. Returning the copied text

```ts
// usehooks-ts, @uidotdev/usehooks
const [copiedText, copy] = useCopyToClipboard();
```

- usehooks-ts and @uidotdev/usehooks return the last string copied. A
  component already has the text it asked to copy; what it renders is
  whether the copy worked, and the string does not say. usehooks-ts
  returns `null` both before the first copy and after a failure. The
  text helps in one case: rows that share one hook, where each row
  compares the copied text with its own. Here each row gets its own
  hook instead (see Gotchas).

### 2. Flags and a `reset()`

```ts
// Mantine
const { copy, copied, error, reset } = useClipboard({
  timeout: 2000,
});
```

- Two flags for three states (see "One status with three values"), and
  an `error` that outlives `copied`. `reset()` is the one thing this
  hook leaves out: a way back to `'idle'` on demand. The common reason
  to want one is text that changes after a copy, so that "Copied!"
  describes the old text. Keying the component on the text does that
  with no API: `<CopyButton key={url} />` remounts with `'idle'`.

### 3. Reporting "copied" without waiting

- Zag and VueUse (see "It waits for the write"). Showing "Copied!" a
  little sooner is not worth showing it when the write failed.

### 4. A pending status

- VueUse exposes `copyPending`. A pending value between the click and
  the outcome would interrupt the outcome it replaces: a second click
  would turn "Copied!" into the pending state and back. The promise
  `copy` returns already covers the wait for a caller that needs it.

### 5. Text that is still loading

- VueUse's `copy` also accepts an async function, and passes its
  promise to a `ClipboardItem`, which accepts a promise for its data
  (MDN). The write then starts inside the gesture while the text is
  still loading. That means `navigator.clipboard.write` and
  `ClipboardItem` in place of `writeText`, a larger surface, for a
  case most copy buttons avoid by having the text ready. A caller who
  needs it can make that call directly (see Gotchas).

### 6. Resetting through `useTimeout`

```ts
useTimeout(
  () => setResult(IDLE),
  result.status !== 'idle' && resetAfter !== undefined
    ? resetAfter
    : null,
);
```

- The obvious building block, and the first design used it. But
  [`useTimeout`](./use-timeout.md) restarts its countdown only when
  the delay changes, and a second copy inside the window keeps the
  same delay, so the second "Copied!" would vanish on the first copy's
  schedule. Run against this version, the restart test fails. The
  effect here depends on the result object, which every copy replaces.

### 7. An `execCommand` fallback

- @uidotdev/usehooks falls back to `document.execCommand('copy')`
  whenever the write fails, Zag when the Clipboard API is missing, and
  VueUse when a write fails (or, with its `legacy` option, when the
  API is missing). react-use delegates to the `copy-to-clipboard`
  package, which keeps an `execCommand` path too. MDN marks
  `execCommand` deprecated. The fallback works by selecting the text
  in a temporary element and copying the selection, which discards
  whatever the user had selected (Zag removes every range before and
  after). Its real use is pages that are not secure contexts, where
  `navigator.clipboard` is missing but `execCommand` still works; the
  `copy-to-clipboard` package warns about exactly that case before
  falling back. This hook reports `'error'` there instead (see
  Gotchas).

### 8. An `isSupported` flag

- VueUse also returns `isSupported`. Read during render, it would need
  the Subscriptions family's treatment, with an "unknown" value on the
  server, since the server cannot know the browser's context. The
  check is one line at the call site after hydration (see Gotchas), so
  the hook leaves it out.

## Gotchas

- **Call `copy` from the handler, with the text ready.** Firefox and
  Safari need the transient activation of a user gesture to write, and
  it expires shortly after the gesture (MDN).
  `await createShareLink()` followed by `copy(link)` can fail even
  though `copy` writes at once. Have the text ready before the click.
  For text that has to load, call
  `navigator.clipboard.write([new ClipboardItem({ 'text/plain': promise })])`
  from the handler yourself, so the write starts inside the gesture.
- **Plain http pages can never copy.** `navigator.clipboard` exists
  only in secure contexts: https pages, and http pages served from
  `localhost` (MDN). A phone opening a dev server at
  `http://192.168.1.20:3000` is not one, so every copy there reports
  `'error'`. To hide a button that cannot work, check after hydration:
  `const canCopy = useIsHydrated() && 'clipboard' in navigator;`.
- **Iframes need permission.** In Chromium, an iframe that writes to
  the clipboard needs the `clipboard-write` permission policy, as in
  `<iframe allow="clipboard-write">` (MDN).
- **`'copied'` describes the write, not the clipboard.** The user may
  copy something else a second later, and the hook never reads the
  clipboard to check.
- **One hook per button.** Rows that share one hook show the same
  status on every row. Give each row a component with its own hook, or
  keep the copied row's id in your own state.
- **An `'error'` resets too.** A fallback that should stay up, such as
  the text shown selected for a manual copy, belongs in your own
  state, set from `copy`'s result rather than from the status.
- **The reason for a failure is not reported.** The usual causes are
  where and how `copy` was called: an insecure page, a call outside a
  user gesture, an iframe without permission. When a copy reports
  `'error'`, check `window.isSecureContext` first. The hook does not
  log either; usehooks-ts calls `console.warn` on each failure.
