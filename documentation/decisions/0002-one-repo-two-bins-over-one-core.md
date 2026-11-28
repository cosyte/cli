# 0002: One repo, two bins: the `cosyte` CLI and the `cosyte-mcp` MCP server share one core

- **Status:** Accepted (2026-07-21)
- **Scope:** `@cosyte/cli`
- **Relates to:** decision 0001 (how the CLI takes its dependencies).

## Context

The developer tooling has two natural front doors over the same wrapped-parser capability:

- a **terminal** front door: the `cosyte` command a developer runs in a shell; and
- an **agent** front door: an **MCP server** an LLM agent calls to parse, validate, or convert
  healthcare messages, started as a stdio subprocess and registered in a client's `mcpServers`
  config.

Both are Node executables over the **same** wrapped libraries and the **same** internal `core`
(format autodetection, the operation wrappers, the exit codes, and value-free diagnostics). A third
candidate, a hosted **web playground** (an online inspector, validator, or de-identifier), is a
_different_ shape (a browser bundle or a hosted site) with a _different_ threat model (an upload
service that de-identifies is a hosted patient-data surface, not a local CLI).

The question: one repo shipping both executables, or two repos?

## Decision

1. **One repo (`cosyte/cli`), one published package (`@cosyte/cli`), shipping two executables from
   one codebase**: the `cosyte` CLI (`dist/bin/cosyte.mjs`) and the `cosyte-mcp` MCP server (also
   reachable as the `cosyte mcp` subcommand and the `./mcp` subpath export). Both are **thin
   adapters over one shared `core`**: a terminal adapter and a JSON-RPC over stdio adapter. The
   package is laid out as a command tree (`core/` and `commands/`) so the second adapter is one more
   tsup entry, with no second copy of routing, autodetection, or the patient-data posture.

2. **Two repos are rejected.** The two adapters share the entire core, so a split buys **no
   isolation** and doubles the upkeep: two release trains, two dependency refreshes, two docs
   registrations, and two supply-chain audits. The MCP SDK is isolated **behind the `./mcp` subpath
   and imported lazily** (decision 0001), so the `cosyte parse` path never loads it: the isolation a
   split would give is reached inside one repo at the module boundary.

3. **The web playground is out of scope for this package.** It needs a different stack and threat
   model. The CLI's `core` is written so a playground _could_ later import the same autodetection
   and operation functions where the underlying parser runs in a browser, but building, hosting, and
   securing that surface is **not** part of `@cosyte/cli`.

## Consequences

- **Positive.** One core, one test suite, one release train, and one patient-data posture proven
  once and inherited by both adapters. The agent front door is cheap _because_ it reuses the core,
  and adding it is additive, not a rebuild.
- **Negative / cost.** One package carries two `bin` entries and one isolated third-party runtime
  dependency (the MCP SDK); the `attw` and dual ESM and CJS checks must cover both the `.` and
  `./mcp` exports. The SDK's isolation must be _tested_ (a `cosyte parse` invocation must not load
  it), not merely asserted.
- **Boundary.** Two adapters, one core, one repo. A **hosted** surface (a remote MCP deployment over
  HTTP, or the web playground) is a separate, security-reviewed concern, never added to this
  package, which runs locally over stdio only.
