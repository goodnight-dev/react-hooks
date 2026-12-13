---
'@goodnight-dev/react-hooks': minor
---

Add `useControllableState({ value, defaultValue, onChange })`: state
that a component keeps for itself until its parent passes a `value`,
returned as `[value, setValue]` like `useState`. It is the
controlled-or-uncontrolled pattern behind a component library's
inputs, tabs, and disclosures. `setValue` calls `onChange` in the
event that made the change, controlled or not, so React renders the
parent and the component in one pass, and does not call it when the
value is unchanged. Updaters called in one event see each other's
results in both modes, and a change the parent declines is forgotten
at the next render. `setValue` keeps one identity for the component's
lifetime, and function values are stored as data.
