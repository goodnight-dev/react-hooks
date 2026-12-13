---
'@goodnight-dev/react-hooks': minor
---

Add `useDebouncedDraft(value, commit, delay)`: a draft of `value` for
an input to edit, such as a search box bound to the URL, returned as
`[draft, setDraft, flush]` and committed back through `commit` once it
has stood unchanged for `delay` milliseconds. A change of `value` from
outside replaces the draft and drops a waiting commit, while the
hook's own commit arriving late, as a router's navigation rendered in
a transition does, keeps the typing that went on meanwhile. A draft
equal to `value`, or already on its way, is not committed. `flush`
commits a waiting draft at once, and a waiting commit is dropped when
the component unmounts. `setDraft` takes a value or an updater;
`setDraft` and `flush` keep one identity, the newest `commit` is
called without restarting the wait, and function values are stored as
data.
