---
'@goodnight-dev/react-hooks': minor
---

Add `usePrevious(value)`: the value from before its most recent change, or
`undefined` until it first changes. Unrelated re-renders leave the answer alone,
so it reports the previous _value_, not the previous render's. It stores the
history in React state and records changes during render, the pattern the React
docs give for this. Unlike the common version that reads a ref during render, it
passes the React Compiler's lint rules and ignores renders that React abandons.
Values are compared with `Object.is`.
