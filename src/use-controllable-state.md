# `useControllableState`

> State that a component keeps for itself until its parent takes
> control: the controlled-or-uncontrolled pattern behind a component
> library's inputs, tabs, and disclosures.

## Chosen implementation

```ts
interface Stored<T> {
  readonly value: T;
}

export function useControllableState<T>({
  defaultValue,
  onChange,
  value,
}: ControllableStateOptions<T>): readonly [
  value: T,
  setValue: Dispatch<SetStateAction<T>>,
] {
  const [stored, setStored] = useState<Stored<T>>(() => ({
    value: defaultValue,
  }));
  const current = value === undefined ? stored.value : value;

  const pendingRef = useRef(current);
  useInsertionEffect(() => {
    pendingRef.current = current;
  });

  const onChangeRef = useLatestRef(onChange);

  const setValue = useCallback(
    (next: SetStateAction<T>): void => {
      const previous = pendingRef.current;
      const resolved = isUpdater(next) ? next(previous) : next;
      if (Object.is(resolved, previous)) return;
      pendingRef.current = resolved;
      setStored({ value: resolved });
      onChangeRef.current?.(resolved);
    },
    [onChangeRef],
  );

  return [current, setValue];
}
```

The package's seventh utility, and the first written for component
authors rather than apps: every component library writes one for
itself. Radix calls it `useControllableState`, React Aria
`useControlledState`, MUI and Base UI `useControlled`, Mantine
`useUncontrolled`, and Chakra UI, Headless UI, and ahooks have their
own. "Controlled" can sound like state from outside React, but the
parent's `value` is a prop, and the hook reads nothing else, so it is
a Utility, not a Subscription.

The prior art agrees on the shape: a `[value, setValue]` pair,
controlled while `value` is not `undefined`. It differs on three
questions: when `onChange` runs, what an updater sees, and how the
mode is decided. A production app's search field hand-rolls the same
state, with `onChange` in the event and no updaters.

Why this one:

- **`onChange` runs in the event that made the change.** React's guide
  [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect#notifying-parent-components-about-state-changes)
  shows an `onChange` called from an effect as the one that "runs too
  late": the component renders, the effect tells the parent, and the
  parent's update needs a second render pass. Called from the setter,
  both updates happen in the same event, and React batches them into
  one render. Radix calls `onChange` from an effect while
  uncontrolled, and from the setter while controlled, so its timing
  depends on the mode. MUI and Base UI never call it, and each
  component calls its own `onChange` beside the setter. A test counts
  the renders.
- **Skipped when nothing changes.** A new value that `Object.is` finds
  equal to the current one calls no `onChange`, as `useState` skips a
  render for the same value. React Aria skips the same way, Radix only
  while controlled, and Chakra UI through a `shouldUpdate` option that
  defaults to `!==`. Mantine and Headless UI call `onChange` every
  time, so selecting the tab that is already selected tells the parent
  about a change that did not happen.
- **Updaters chain within an event.** Two `setValue((n) => n + 1)`
  calls in one handler add two, in both modes, as with `useState`.
  While controlled, the first result is the parent's to accept, so it
  has not rendered when the second updater runs. Reading `previous`
  from the last render, as Radix does while controlled and Chakra UI
  does in both modes, gives both updaters the same value, and the
  second overwrites the first. This hook keeps a pending value in a
  ref, which the setter moves ahead, so the next updater starts from
  it. React Aria's `useControlledState` works the same way.
- **A declined change is forgotten.** The parent may ignore
  `onChange`, and then the pending value must go back to the parent's
  value, or the next updater would start from a value that never
  rendered. Every commit puts it back. But a declined change
  re-renders nothing by itself, so the setter stores a new object in
  state even while controlled: React renders the component because the
  object is new, even when the value is the same one, and that commit
  resets the pending value. It costs one render, only when a change is
  declined; an accepted change renders with the parent's update
  anyway. React Aria forces the render with a `useReducer` counter.
  This hook reuses the state it already keeps, the fresh-object idiom
  of `useCopyToClipboard`'s status.
- **The reset runs in `useInsertionEffect`.** React runs a child's
  effects before its parent's, and insertion effects before any layout
  effect. A child that calls `setValue` from a layout effect, in the
  commit after a declined change, would see the stale pending value if
  the reset ran in `useLayoutEffect`, and a `useEffect` reset runs
  later still. React Aria resets its ref in an insertion effect for
  the same reason ("the earliest effect possible"), and Radix keeps
  its `onChange` ref current there. React's reference reserves
  `useInsertionEffect` for CSS-in-JS libraries; here it only writes a
  ref, and no other effect runs early enough. It has no dependency
  list, because a declined change commits without changing `current`.
  A test calls `setValue` from a child's layout effect.
- **The mode is read on every render,** from whether `value` is
  `undefined`, the way React DOM reads an input's `value`, and as
  Radix, React Aria, Chakra UI, Mantine, and Headless UI do. MUI and
  Base UI fix the mode at the first render by reading a ref during
  render (`const { current: isControlled } = useRef(…)`), which this
  package's lint rejects: "Cannot access refs during render".
- **Function values are data.** `defaultValue` goes into state inside
  an object, so a function is stored rather than called as a lazy
  initializer, the lesson `useDebouncedValue` learned in 0.15.0; Base
  UI wraps its default for the same reason. Radix passes its default
  straight to `useState`, which calls a function, and Chakra UI does
  so on purpose, typing `defaultValue` as `T | (() => T)`. A function
  passed to `setValue` is an updater, as with `useState`, so a
  function value is set with `setValue(() => fn)`.
- **A stable setter.** `onChange` is read through the internal
  `useLatestRef`, so `setValue` keeps one identity for the component's
  lifetime and can go into a memoized child's props or an effect's
  dependencies. Radix's setter changes whenever the controlled value
  does, Chakra UI's whenever the value does, and React Aria's whenever
  `onChange` does, which is every render for an inline handler.
- **Nothing runs during render** but reading state and props. The
  server renders `value`, or `defaultValue`, and insertion effects do
  not run there. Tests hydrate both modes without a mismatch.

## Alternatives considered

### 1. `onChange` from an effect

```ts
// Radix, while uncontrolled
const [value, setValue] = useState(defaultProp);
useEffect(() => {
  if (prevValueRef.current !== value) {
    onChangeRef.current?.(value);
    prevValueRef.current = value;
  }
}, [value]);
```

- It reports the committed value, however the change was made. But it
  reports it a render late, the pattern React's guide warns against,
  and it gives Radix's hook two timings: from the setter while
  controlled, after the commit while uncontrolled.

### 2. Leaving `onChange` to the component

```ts
// MUI, Base UI
const [value, setValueIfUncontrolled] = useControlled({
  controlled: valueProp,
  default: defaultValue,
  name: 'Slider',
});
const handleChange = (next) => {
  setValueIfUncontrolled(next);
  onChange?.(next);
};
```

- The smallest hook, and a stable setter. But every component writes
  the pair of calls, and the pair is the pattern this hook exists to
  remove. MUI's version also warns, in development, when the mode or
  the default changes.

### 3. Updaters against the rendered value

- Radix while controlled, Chakra UI in both modes: the simplest
  setter, and two updaters in one event both see the same value.
  Radix's reducer variant, `useControllableStateReducer`, runs its
  reducer in React's queue, which sees every action, but calls
  `onChange` inside the reducer, and React runs a reducer twice in
  Strict Mode. A test checks one call per change under Strict Mode.

### 4. Values only

```ts
// Mantine
const [value, setValue, isControlled] = useUncontrolled({
  value,
  defaultValue,
  onChange,
});
```

- Mantine's and Headless UI's setters take a value, never an updater,
  so a function value needs no wrapping and nothing can be stale. But
  the shape is not `useState`'s, and a component that changes the
  value twice in one event has to combine the changes itself. While
  controlled, Mantine's setter is the parent's `onChange`, so its
  identity is whatever the parent passes. Headless UI flushes its
  uncontrolled update with `flushSync` before calling `onChange`, so a
  form submitted from `onChange` reads the new value; with this hook,
  a component that needs that calls `flushSync` itself.

### 5. Fixing the mode at the first render

- MUI and Base UI keep the first render's mode for the component's
  lifetime. It needs the mode during render (MUI reads a ref, which
  the lint rejects; state would do), and a value for when a controlled
  `value` turns `undefined`: Base UI falls back to the first default.
  React DOM decides on every render, and this hook does the same.

### 6. Warning when the mode switches

- React DOM, Radix, React Aria, MUI, and Base UI warn in development
  when a component switches between controlled and uncontrolled, and
  Headless UI warns in every build. A component built on this hook
  always hands its `<input>` a defined value, so React DOM's own
  warning never fires for it. But a development-only warning needs
  `process.env.NODE_ENV`, which nothing in this package reads (a
  bundler replaces it; plain ESM in a browser throws on `process`),
  and a warning in every build would print in production. The rule is
  documented instead (issue #105).

### 7. Taking the props object

```ts
// ahooks
const [value, setValue] = useControllableValue(props);
```

- ahooks reads `value`, `defaultValue`, and `onChange` from the
  component's props by name, with options to rename them. It counts a
  `value` key that is present but `undefined` as controlled, so
  `<Input value={undefined} />` and `<Input />` behave differently,
  and it writes a ref during render. Naming the three options costs a
  line and keeps the hook out of the props' shape.

### 8. More arguments to `onChange`

- Mantine and React Aria pass extra arguments through to `onChange`,
  such as the event. That needs a variadic setter unlike `useState`'s.
  A component that wants to report the event calls its own handler
  beside `setValue`.

## Gotchas

- **`undefined` means uncontrolled.** `value={maybeUndefined}` hands
  control back to the hook whenever it is `undefined`. For an empty
  controlled value, pass `null` or `''`.
- **Switching modes is not supported, and not warned about.** When
  `value` turns `undefined`, the hook returns its own state: the last
  value `setValue` made, in either mode, or `defaultValue` if there
  was none. That is not the last value the parent passed.
- **`defaultValue` is read once,** like `useState`'s initial value. To
  reset an uncontrolled component, change its `key`.
- **Set a function value through an updater:** `setValue(() => fn)`.
- **Updaters run when `setValue` is called,** not during the next
  render as `useState`'s do. Keep them pure, as React asks.
- **Call `setValue` from events and effects, not during render.** It
  calls `onChange`, which usually updates the parent, and React warns
  about updating one component while rendering another.
- **`onChange` runs once per call.** Two `setValue` calls in one event
  call `onChange` twice, with each value in turn, and the parent ends
  with the last.
- **`onChange` can be a commit behind in a layout effect.**
  `useLatestRef` updates the ref in a passive effect, so a layout
  effect that calls `setValue` in the same commit that passed a new
  `onChange` calls the previous one. Event handlers, and effects after
  the commit, call the newest.
- **A declined change costs one render** of the component, the one
  that resets the pending value.
