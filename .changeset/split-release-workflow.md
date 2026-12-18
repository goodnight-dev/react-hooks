---
'@goodnight-dev/react-hooks': patch
---

Publish from a reworked release workflow: a read-only job builds the
tarball, and a job that checks out and installs nothing publishes it
through npm's trusted publishing, with provenance. No hook changes.
