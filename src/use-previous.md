# `usePrevious`

> Return the value `value` had before it last changed (its previous
> _distinct_ value), or `undefined` until it has changed once.

## Chosen implementation

```ts
interface History<T> {
  readonly current: T;
  readonly previous: T | undefined;
}

export function usePrevious<T>(value: T): T | undefined {
  const [history, setHistory] = useState<History<T>>(() => ({
    current: value,
    previous: undefined,
  }));

  if (!Object.is(history.current, value)) {
    setHistory({ current: value, previous: history.current });
    return history.current;
  }

  return history.previous;
}
```

The hook keeps two things in state: the last value it saw, and the one
before that. When a render brings a different `value`, it records the
change by setting state _during render_. React's docs give this as the
way to
[store information from previous renders](https://react.dev/reference/react/useState#storing-information-from-previous-renders).
React treats a state update that a component makes to itself during
render specially. It lets the call finish, throws its output away, and
calls the component again with the new state. All of this happens
before any child renders and before anything commits. So:

- **A render with a new `value`** costs one extra, discarded call of
  the component. It adds no commit, so no frame ever shows the new
  value beside a stale previous one. The tests pin the commits as
  `[1, undefined]`, then `[2, 1]`.
- **A render with an unchanged `value`** costs nothing: no state
  update, a single pass.
- **Server rendering** has nothing to guard. The server render and the
  hydration render both start from the same initial state, so both
  return `undefined` and cannot mismatch. Like the other utilities,
  the hook reads nothing outside React.

Why this one:

- **It answers "what was it before it changed?", not "what was it last
  render?"** Those are different questions, and the second is rarely
  the one being asked. The TSDoc example is a carousel that slides
  forward or back depending on which way the index last moved. Suppose
  the parent re-renders for an unrelated reason. "Last render's value"
  now equals the current index, and the direction flips. "Previous
  distinct value" holds until the index really moves. See alternative
  #1.
- **Concurrency cannot corrupt it, because everything it remembers is
  React state.** React sometimes abandons a render, for example when a
  transition is interrupted or suspends. The state updates made during
  that render are thrown away with it, so the history only ever
  reflects renders that committed. A test proves this. A transition
  renders `Probe` with 2, suspends, and is overtaken by an urgent
  update to 3. The committed previous value is 1, which is what was
  actually on screen. A version that writes its history into a ref
  during render ends up with the 2. See alternative #3.
- **It passes the React Compiler's lint rules.** This package lints
  with the recommended rules of `eslint-plugin-react-hooks`, which
  include the compiler's `react-hooks/refs` (no reading or writing
  `ref.current` during render). The widespread version fails that
  rule, and this one passes it. It also passes
  `react-hooks/set-state-in-render`, which accepts a guarded update
  like this one and rejects an unconditional one.
- **One state object, not two.** Keeping `{ current, previous }`
  together means one update per change. It also stops a function
  `value` from being mistaken for a lazy initializer or an updater.
  See alternative #2.
- **It compares with `Object.is`, React's own equality.** `useState`
  uses the same comparison to skip updates, and dependency arrays use
  it to decide whether to re-run, so "changed" means the same thing
  here as everywhere else in React. It also makes `NaN` equal to
  itself. With `!==`, a `NaN` value would count as a change on every
  pass and loop until React gave up.
- **Even the discarded pass returns the right answer.** When the hook
  records a change, it returns the old `current` straight away, which
  is what the re-run will return. Nothing in the calling component
  depends on that pass being thrown away.

## Alternatives considered

### 1. A ref synced in an effect (the version everyone copies)

```ts
const ref = useRef<T>(undefined);
useEffect(() => {
  ref.current = value;
});
return ref.current;
```

- React's legacy Hooks FAQ published this version ("How to get the
  previous props or state?"). From there it spread into many hook
  libraries and blog posts. It has two problems.
- **It reads a ref during render.** React's rules keep `ref.current`
  out of render and leave it to effects and event handlers, because
  React cannot see when a ref changes and so cannot keep a render
  consistent with one. The React Compiler relies on those rules, and
  its lint rule `react-hooks/refs` rejects the `return ref.current`
  line. Under this package's ESLint config, the hook fails
  `pnpm lint`.
- **It answers a different question.** The effect copies the value
  after _every_ render, so the hook returns the previous _render's_
  value. On any re-render that leaves `value` alone, "previous" equals
  "current." A consumer comparing the two to detect a change sees a
  change that never happened. A consumer using the previous value to
  drive something, such as an animation direction, sees it snap. The
  tests pin the difference: after a change followed by two unrelated
  re-renders, this hook still reports the old value, and the ref
  version reports the current one.
- For this need, the current docs at react.dev recommend the
  render-time state update used here instead.

### 2. Two `useState` calls

```ts
const [current, setCurrent] = useState(value);
const [previous, setPrevious] = useState<T | undefined>(undefined);
if (!Object.is(value, current)) {
  setPrevious(current);
  setCurrent(value);
}
return previous;
```

- The same render-time pattern, split across two state cells. It
  behaves the same for plain data but breaks on functions.
  `useState(value)` treats a function argument as a lazy initializer
  and calls it. `setCurrent(value)` treats it as an updater and calls
  it again. So tracking a callback prop (`usePrevious(onChange)`)
  would invoke that callback during render. With both halves wrapped
  in one object, `useState` and `setState` only ever receive a plain
  object, and the value stays data. The tests store two `vi.fn()`s and
  assert that neither is called.

### 3. Mutating a ref during render

```ts
const ref = useRef<{ current: T; previous: T | undefined }>({
  current: value,
  previous: undefined,
});
if (!Object.is(ref.current.current, value)) {
  ref.current = { current: value, previous: ref.current.current };
}
return ref.current.previous;
```

- This gets the "previous distinct value" behavior without the
  discarded pass, by keeping the history in a ref. But React does not
  roll a ref back when it abandons a render. Under concurrent
  rendering, React may render a value and then drop that render, for
  example when an urgent update interrupts a transition or the
  transition suspends. By then this version has already written the
  abandoned value into its history. In the test for that case (a
  suspended transition to 2, then an urgent 3), this version commits
  `[3, 2]`: a previous value that never reached the screen. It also
  fails `react-hooks/refs`.
- A cruder variant copies the value into the ref on every render
  (`const prev = ref.current; ref.current = value; return prev;`). It
  has the same flaw, plus the per-render meaning of #1. React's
  StrictMode double render exposes it at once: the second call returns
  the current value.

### 4. Recording the change in an effect

```ts
useEffect(() => {
  if (!Object.is(history.current, value)) {
    setHistory({ current: value, previous: history.current });
  }
}, [value, history]);
return history.previous;
```

- No refs, but the change is recorded too late. The render with the
  new value commits, and usually paints, with the old `previous`. Then
  the effect updates state and React renders again. Every change costs
  a full extra commit and a frame that pairs the new value with a
  stale previous one. The render-time update costs one discarded call
  and no extra commit. `react-hooks/set-state-in-effect` flags this
  version. With an unstable value (see Gotchas), it also loops through
  effects without end instead of failing fast. Run against this hook's
  tests, it never finished and ran out of memory.

### 5. A comparator or an initial-value parameter

- `usePrevious(value, isEqual)` would let a structural comparison tame
  an unstable value. `usePrevious(value, initial)` would take
  `undefined` out of the return type. Either could be added later
  without breaking anyone, and both needs have a one-line answer at
  the call site today. Memoize the value with `useMemo` (the same
  advice this package gives for observer options), or write
  `usePrevious(value) ?? initial`. Using only `Object.is` for
  "changed" keeps the hook as predictable as the dependency arrays
  beside it.

## Gotchas

- **Pass a value with a stable identity.** An object or array built
  during render (`usePrevious({ x, y })`,
  `usePrevious(items.filter(isOpen))`) is new every time the component
  runs. That includes the re-run the hook itself triggers, so every
  pass records another change. React stops the loop with a "Too many
  re-renders" error. The failure is loud and shows up at once in
  development, but it is still a crash. Pass a primitive, a prop, a
  piece of state, or a `useMemo`'d value. Props are safe even when
  they are objects, because the re-run receives the same props object.
- **A change costs one discarded call of the whole component.** The
  call is cheap, since its output is dropped before any child renders.
  But it runs the entire component function, not just the hook, so
  keep heavy render work in `useMemo` as usual.
- **`undefined` is ambiguous when `T` includes it.** If the value can
  itself be `undefined`, the hook returns `undefined` both before the
  first change and after a change away from `undefined`. If the
  difference matters, track a value that is never `undefined`.
- **To react to a change, you may not need the old value.** To run an
  effect when something changes, a dependency array already does that.
  To reset state when a prop changes, a `key` is usually simpler.
  `usePrevious` earns its place when the old value is part of the
  output itself: a direction, a delta, a "was …" label.
