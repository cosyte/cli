---
"@cosyte/cli": patch
---

The `@cosyte/cli/mcp` subpath now has types for a TypeScript project that resolves modules the node10 way (`moduleResolution: "node"`), through a `typesVersions` map; such a project found no types for it before. The tarball now also carries `TRADEMARKS.md`.
