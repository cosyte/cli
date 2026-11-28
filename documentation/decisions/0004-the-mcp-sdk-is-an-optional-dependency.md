# 0004: The MCP SDK is an isolated, optional dependency of the `cosyte-mcp` server

- **Status:** Accepted (2026-07-23), amended 2026-11-07 (see the end).
- **Scope:** `@cosyte/cli`
- **Implements:** decision 0002 (one repo, two bins over one shared `core`).
- **Amends the mechanism of:** decision 0001, which expected the MCP SDK to be the one third-party
  runtime dependency, isolated behind the `./mcp` subpath and imported lazily. This records **how**
  it is taken (as an `optionalDependency`, not a `dependency`) and why that is the faithful
  expression of the isolation rule.

## Context

The `cosyte-mcp` server (also the `cosyte mcp` subcommand and the `./mcp` subpath export) exposes
the shared command core to an LLM agent as callable tools over stdio. It is built on the official
**`@modelcontextprotocol/sdk`**, the CLI's **first and only** third-party runtime dependency (the
CLI core stays `util.parseArgs` and a hand-written dispatcher).

The isolation rule is a **load** rule: a `cosyte parse` invocation never **loads** the SDK, and with
the SDK absent the CLI core still works. The core must function without it.

## Decision

1. **`@modelcontextprotocol/sdk` is declared in `optionalDependencies`.** It installs by default (so
   the `cosyte-mcp` bin, `cosyte mcp`, and `import "@cosyte/cli/mcp"` work out of the box), but the
   core (`parse`, `validate`, `inspect`, `fmt`, `convert`, `map-codes`, and the `.` programmatic
   API) works fully **without** it. A consumer may install with `--omit=optional` and every surface
   but the MCP server still works. That is what the `optionalDependencies` category means: needed
   only by one feature, with the core degrading cleanly when it is missing.

2. **The SDK is reachable only through the `./mcp` boundary, held three ways.**
   - Only `src/mcp/server.ts` imports the SDK statically. It is reached only by the `./mcp` subpath
     barrel (`src/mcp/index.ts`), the `cosyte-mcp` bin, and a **dynamic** import on the `cosyte mcp`
     branch of the `cosyte` bin, never from `core` or `commands`.
   - The `.` barrel (`src/index.ts`) never re-exports the MCP surface, so `import "@cosyte/cli"`
     never pulls the SDK.
   - `test/mcp-isolation.test.ts` proves it: no module under `src/core` or `src/commands` imports
     the SDK or the `mcp/` tree, and the only static SDK importer is under `src/mcp/`.

3. **The tools are a thin adapter over the same core, value-free by construction.** The `parse`,
   `validate`, `inspect`, and `convert` tools (`src/mcp/tools.ts`, free of the SDK and unit-tested)
   each run the existing command handler with `--json` under the always-on value-free posture, so
   `cosyte parse` and the MCP `parse` tool agree, and the agent surface has **no
   `--unsafe-show-values`**. A tool _result_ carries the requested data (the parsed model or the
   converted Bundle); a tool _error_ carries only the command's value-free diagnostic (a stable code
   and positional context), never an input value. `dispatchTool` also maps any unexpected throw to a
   value-free `CLI_INTERNAL` result, as the terminal dispatcher does, rather than letting the SDK
   show the client the raw `error.message`. `redact` and `map-codes` are not exposed as tools yet.

4. **Local stdio only.** The server is a local subprocess trusted by the user or agent that started
   it, never a hosted or HTTP endpoint. Each call is stateless.

## Consequences

- **Positive.** The isolation rule is stated _in the manifest_, not only at the module boundary: the
  SDK is optional because the core does not need it. The agent front door is additive: one core, one
  patient-data posture, two adapters (decision 0002). The SDK's transitive licenses are MIT, BSD,
  and ISC.
- **Negative / cost.** `optionalDependencies` install by **default**, so the SDK's transitive tree
  (larger than the core's, and carrying HTTP transports the stdio server never uses) is in the
  default install. The isolation is a **load** isolation (never loaded on the `parse` path) plus an
  install escape hatch (`--omit=optional`), not an install-time exclusion.
- **Boundary.** A **hosted** MCP surface (remote, over HTTP) is a separate, security-reviewed
  concern, never added to this package. The parsers stay zero-dependency; the SDK must never leak
  into a parser or a library.

## Amendment (2026-11-07)

Item 1 of the decision: its exact pin (`1.29.0`) is replaced by a bounded range, `^1.32.2`. Six
advisories were published against `1.29.0` (GHSA-46jr-4wx8-v453, GHSA-22jm-h49p-29qw,
GHSA-6qxp-vccf-f47h, GHSA-f897-62hf-6gxq, GHSA-rvq5-wwqv-78pq, and GHSA-6prh-2h8m-c8cw), all fixed
by 1.32.0, and an exact pin keeps a fixed SDK out of every install until this package releases
again. The range takes later 1.x fixes on install and stops before 2.0. Everything else in this
record stands: the SDK is still an optional dependency, reachable only through the `./mcp` boundary.
