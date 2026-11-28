# 0003: `@cosyte/transform` and `@cosyte/terminology` are runtime dependencies, for `convert` and `map-codes`

- **Status:** Accepted (2026-07-22). The vendored tarballs in item 1 of the decision are superseded:
  both install from npm.
- **Scope:** `@cosyte/cli`
- **Amends:** decision 0001, which holds that each new runtime dependency is added deliberately,
  with a decision and a changelog entry. This is that addition for `convert` and `map-codes`.

## Context

Two commands consume libraries above the parsers rather than the parsers themselves:

- **`cosyte convert <file> --to fhir`**: HL7 v2 to FHIR R4, through **`@cosyte/transform`**.
- **`cosyte map-codes <conceptmap> --code … [--system …]`**: ConceptMap `$translate`, through
  **`@cosyte/terminology`**, with a ConceptMap the user brings.

Each command was written to **defer and say so** while its library was not ready, never to fake a
success. **Both libraries are now complete for these commands**: `transform` converts the message
families the HL7 Version 2 to FHIR mapping covers and serializes a FHIR message `Bundle`, and
`terminology` loads a FHIR R4 ConceptMap and translates a coding without ever inventing a target. So
both commands ship as real commands, not stubs. The unavailable path is already shown by `redact`
and `validate --profile`, and is not created again where the library exists.

Taking these two libraries follows decision 0001: a `bin` run through `npx` cannot rely on peers, so
they are **runtime `dependencies`**. The runtime dependency count goes from **2** (`hl7`, `fhir`) to
**4**.

## Decision

1. **`@cosyte/transform` and `@cosyte/terminology` are runtime `dependencies`.** Before they were on
   npm, they were consumed as `pnpm pack` tarballs at pinned commits, as `hl7` and `fhir` were; they
   are registry ranges now.

2. **Both are lazy-loaded per command** (a dynamic `import()` inside the command handler), so
   `parse`, `validate`, `inspect`, and `fmt` never load either, and `convert` never loads
   terminology (or the reverse). Each invocation loads only what it needs, as decision 0001 set for
   the parsers.

3. **The runtime dependency count is 4**, all first-party siblings. The CLI core's **third-party**
   runtime surface stays **zero** (`util.parseArgs` and a hand-written dispatcher); the one
   third-party runtime dependency remains the MCP SDK, isolated behind `./mcp`.

4. **The CLI adds no mapping or terminology logic of its own.** `convert` parses with `@cosyte/hl7`,
   hands the parsed message to `transform.toFhir`, and serializes the Bundle with `@cosyte/fhir`, so
   `cosyte convert` equals `transform`'s programmatic output. `map-codes` loads the user's
   ConceptMap and forwards `terminology.translate` faithfully. Both report the library's value-free
   issues (a stable code and a positional locator, never a field value) and carry the outcome in the
   exit code: a `convert` error-severity issue exits `1` (a conversion error is never exit `0`), an
   unmapped `map-codes` translation exits `1`, and `65` is kept for a convert source that is not HL7
   v2 or a ConceptMap that cannot be loaded (the new `CLI_MAP_INVALID` diagnostic).

## Consequences

- **Positive.** The two consumer commands ship as real, honest wrappers. The layering
  (`cli → {parsers, transform, terminology}`) stays one-way and acyclic, and lazy per-command
  loading keeps the `parse` path free of the higher-layer code.
- **Negative / cost.** A `transform` or `terminology` API change can break a wrapper, so each bump
  of either runs the full suite. Any further runtime dependency is another deliberate decision.
- **Boundary.** This is still the CLI only. `transform` keeps its peer dependencies, and the parsers
  stay zero-dependency. A dependency on a first-party sibling must never leak back into a parser or
  a library.
