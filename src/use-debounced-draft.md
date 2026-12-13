# `useDebouncedDraft`

> A draft of `value` for an input to edit, committed back through
> `commit` once the typing pauses: a search box bound to the URL that
> keeps up with every key but writes the URL only when the user stops.

## Chosen implementation

```ts
interface DraftState<T> {
  readonly draft: T;
  readonly inFlight: InFlight<T> | undefined;
  readonly value: T;
}

interface InFlight<T> {
  readonly draft: T;
}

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

  const hasValueChanged = !Object.is(state.value, value);
  const current = hasValueChanged ? adopt(state, value) : state;
  if (hasValueChanged) setState(current);
  const { draft, inFlight } = current;

  const isWaiting =
    !Object.is(draft, value) &&
    (inFlight === undefined || !Object.is(draft, inFlight.draft));

  const commitRef = useLatestRef(commit);
  const commitNowRef = useRef<(() => void) | null>(null);

  useLayoutEffect((): (() => void) | undefined => {
    if (!isWaiting) return undefined;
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

function adopt<T>(state: DraftState<T>, value: T): DraftState<T> {
  const isOwnCommit =
    state.inFlight !== undefined &&
    Object.is(state.inFlight.draft, value);
  return {
    draft: isOwnCommit ? state.draft : value,
    inFlight: undefined,
    value,
  };
}
```

The package's eighth utility. A production app hand-rolls it three
times, in the search boxes of its filter forms: each keeps a local
copy of the URL's search value, adopts the URL's value during render
when it changes, and commits typing to the URL 300 ms later from an
effect. The value is a prop and the timer is the hook's own, so it is
a Utility, not a Subscription.

None of the libraries surveyed ships it. Mantine's
`useDebouncedCallback` and `useDebouncedState`, usehooks-ts's
`useDebounceCallback` and `useDebounceValue`, and TanStack Pacer's
`useDebouncedState` delay a call or a piece of state; none keeps a
draft against a value that can change from outside. nuqs, which binds
state to the URL, solves the same problem inside its own state.

Why this one:

- **Not `useDebouncedValue`.** Debouncing the draft and committing the
  debounced copy from an effect pushes a stale value back. The effect
  compares the copy with `value`, so `value` is among its
  dependencies, and when the back button changes `value` during the
  wait, the effect runs at once: the copy still holds an older value,
  and the effect commits it over the navigation. A change of `value`
  must drop the draft and its waiting commit together. The copies get
  that right, because their effect depends on the URL's value and so
  clears its timer.
- **Outside changes replace the draft, during render.** When `value`
  changes, the hook adopts it in the same render, the pattern React's
  guide shows for
  [adjusting some state when a prop changes](https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes),
  and `usePrevious` uses: React throws the render away and renders
  again at once, before anything commits, so no committed render pairs
  a new `value` with a stale draft. The copies do the same.
- **The hook's own commit does not.** The copies replace the draft on
  every change of the URL's value, the one their own commit causes
  included. React Router 7.18.7's `RouterProvider` applies every
  router state update inside `startTransition`, unless the app passes
  `useTransitions={false}` or the navigation asks for `flushSync`, and
  a data router's `startNavigation` awaits the route's loaders before
  `completeNavigation` writes the history and updates the state. A key
  pressed before that transition renders is rendered first, against
  the old value, and the transition then renders the committed value,
  which is older than the draft and replaces it: the key is lost. The
  hook remembers the draft it committed (`inFlight`), and when `value`
  arrives equal to it, keeps the draft. nuqs keeps the values it has
  written in a `flushedMap` until its router adapter shows them, for
  the same reason: its regression test models "routers that apply URL
  updates in a transition". A test here delivers the committed value
  late while typing goes on.
- **Only real changes are committed.** A draft equal to `value`
  (`Object.is`), or to the draft already on its way, starts no wait:
  typing back to the URL's value commits nothing, and a commit the
  parent has not shown yet is not sent again. The copies skip the
  first; nothing in them can see the second.
- **The newest `commit`, without restarting the wait.** `commit` is
  read through the internal `useLatestRef`, so the timer depends only
  on the draft and `delay`. The copies' effect lists the commit
  function, and React Router's `setSearchParams` is a `useCallback` on
  `[navigate, searchParams]`, so a change to any other filter restarts
  a waiting search.
- **`flush` commits at once.** Each copy's Enter handler moves focus
  to the results while the commit is still waiting. The layout effect
  that arms the timer leaves the commit it will make in a ref, and the
  timer calls it through that ref; `flush` calls the same ref, so
  whichever runs first clears it and the other does nothing. Mantine's
  and usehooks-ts's debounced callbacks have the same `flush`.
- **The timer lives in a layout effect.** The render that replaces the
  draft clears the old timer in its own commit: React runs a layout
  effect's cleanup during the commit. A passive effect's cleanup,
  after a render that no discrete event caused (a router's transition,
  say), runs in a later task, and a timer that falls due in between
  fires with the stale draft, the push-back this hook exists to
  prevent. A test lets the clock run from a layout effect right after
  such a commit. The server render does not run layout effects, and
  React 19 does not warn about them there: the server test would fail
  on the warning.
- **A waiting commit is dropped at unmount,** as the copies drop
  theirs, and as Mantine's `useDebouncedCallback` does unless
  `flushOnUnmount` is set. A commit from a component that is gone
  writes to whatever replaced it: after a link, the next page's URL. A
  consumer who wants it calls `flush` first, on blur, say.
- **A setter like `useState`'s.** `setDraft` takes a value or an
  updater, and updaters called in one event chain, since the draft is
  ordinary state that React queues. An unchanged draft skips the
  render, as `useState` does: the updater returns the state it was
  given, and React bails out.
- **Function values are data.** `value` goes into state inside an
  object, so a function is stored rather than called as a lazy
  initializer, the lesson `useDebouncedValue` learned in 0.15.0. A
  function passed to `setDraft` is an updater, as with `useState`, so
  a function draft is set with `setDraft(() => fn)`.
- **Stable.** `setDraft` and `flush` keep one identity for the
  component's lifetime, and can go into a memoized child's props.
- **The draft's type comes from `value` alone.** `commit`'s parameter
  is `NoInfer<T>`, so a named `commit` takes no part in inferring `T`,
  and a literal `value` widens as it does in `useState('')`:
  `useDebouncedDraft('', setQuery, 300)` drafts a `string`. Without
  it, the inference from inside `commit`'s type stops TypeScript
  widening the literal, the draft's type is `''`, and `setDraft`
  rejects every other string. `NoInfer` needs TypeScript 5.4 or later.
  A type test pins it.
- **Nothing runs during render** but reading state and props, and
  adopting a changed `value`. The server renders `value`, and a test
  hydrates it without a mismatch.

## Alternatives considered

### 1. `useDebouncedValue` and an effect

```ts
const [draft, setDraft] = useState(value);
const debounced = useDebouncedValue(draft, delay);
useEffect(() => {
  if (debounced !== value) commit(debounced);
}, [commit, debounced, value]);
```

- Short, and built from the package's own hooks. But the debounced
  copy outlives an outside change, and the effect commits it over the
  back button, as above. It has no `flush`, and re-syncing the draft
  needs the same during-render code as this hook anyway.

### 2. Replacing the draft on every change of `value`

The copies' rule, and the simplest: no `inFlight`, and `adopt` always
takes the new value.

- It loses keys pressed while the commit is on its way. With React
  Router 7, every commit spends a while on its way: the navigation
  renders in a transition, after the route's loaders, so the window is
  one render on a route without loaders, and as long as the loaders
  take on one with them.

### 3. The timer in a passive effect

The copies arm their timer in `useEffect`.

- A passive cleanup after a non-discrete render runs in a later task,
  leaving a gap in which the old timer can fire with a stale draft.
  `useLayoutEffect` costs nothing here: arming a timer is all it does
  before paint.

### 4. Building on `useDebouncedCallback`

```ts
const debounced = useDebouncedCallback(commit, delay);
// setDraft: setState(…); debounced(next);
```

- It would reuse a timer the package already has. But
  `useDebouncedCallback` has `cancel` and no `flush`, so the hook
  would change another hook's API. Its timer starts from the call, not
  from state, so an outside change, which the hook only sees during
  render, would need an effect of its own to cancel it, a commit
  later. And the hook would still keep its draft and `inFlight` in
  state. A timer armed from state does all of it in one effect.

### 5. Committing at unmount

Mantine's `flushOnUnmount: true`.

- Nothing typed is lost. But the commit runs after the user has moved
  on, and can overwrite the navigation that unmounted the component.
  `flush` on blur gives a consumer the same result on purpose.
  usehooks-ts means to cancel at unmount, but cancels a second
  debouncer it builds in an effect, not the one it returns.

### 6. A value-only `setDraft`

The reuse survey's proposal: `setDraft: (next: T) => void`.

- A function would always be data, with no `() => fn` wrapping. But
  `setDraft` would be the only setter in the package without updaters,
  unlike `useState`'s and `useControllableState`'s.

### 7. An options object

`useDebouncedDraft({ value, onCommit, delay })`, the shape
`useControllableState` takes.

- Named fields, and room for options. But the debounce hooks it joins
  take positional arguments, `(value, delay)` and `(callback, delay)`,
  and the API review settles the package's convention for all of them
  at once.

### 8. Returning `isPending`

A fourth element, `true` while a commit waits.

- Mantine's and usehooks-ts's callbacks expose `isPending()`. Here a
  consumer can compute it: `!Object.is(draft, value)` is true from the
  first key until `value` shows the draft. And a four-element tuple is
  harder to read than three.

### 9. A comparator

usehooks-ts's `useDebounceValue` takes an `equalityFn`.

- Drafts that are objects would compare by content. But `Object.is` is
  what `useState` and the package's other hooks use, and a text input,
  the case this hook is for, holds a string. Left out until a consumer
  needs it.

## Gotchas

- **A `value` that never changes is invisible.** If the parent drops
  the hook's commit and stays on the value it had, for instance when a
  navigation to the committed draft is replaced by another to the
  original URL, `value` does not change: the draft stays as typed, and
  since that draft is the one on its way, it is not committed again.
  Change the component's `key` to reset it.
- **A parent that changes the committed value** (trims it, say) sends
  back a value that is not the committed draft, so the hook takes it
  as an outside change and replaces the draft, typing since the commit
  included.
- **Only the last commit is remembered.** If an older commit arrives
  after a newer one was sent, it counts as an outside change. React
  Router cancels a navigation for a newer one, so it never delivers
  the older.
- **A timer can still fire during a transition's render.** The hook
  sees an outside change only when React renders it. If the router has
  already changed the URL, and React is still rendering that change
  when the timer falls due, the draft is committed over it. The window
  is one render long.
- **`commit` can be a commit behind.** `useLatestRef` updates its ref
  in a passive effect, so a timer that fires between a render that
  passed a new `commit` and that effect calls the previous one.
- **Object drafts compare by identity,** like `useState`: a new object
  equal in content to `value` is a change, and gets committed.
- **Set a function draft through an updater:** `setDraft(() => fn)`.
- **A new `delay` restarts the wait** of a waiting commit.
