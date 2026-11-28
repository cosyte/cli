# @cosyte/cli

The `cosyte` command and the `cosyte-mcp` stdio server, published to npm as `@cosyte/cli`:
developer tooling that wraps the `@cosyte/*` parsers and parses no wire format itself. A message
goes in on a file or stdin, typed JSON comes out on stdout, and stderr carries diagnostic codes and
positions. The exit codes and `CLI_*` codes are the stable surface scripts branch on.

@AGENTS.md

## Gate

The gate is under `## The gate` in AGENTS.md, in the order CI runs it. Put pnpm 10.34.5 first on
PATH: an older pnpm ignores the install hardening, and a test runs bare `pnpm`.

## Hazard

It holds no patient data at rest. A defect lands on the machine and working tree of whoever runs
it, and in the scripts and CI logs that consume its output: a wrong exit `0` passes a bad message
downstream, and an input value on stderr copies it into a log nobody meant to keep it in.

## Rules that bind here

- **Node:** **>= 22** (CI matrix 22 + 24 + 26). `test/node-support.test.ts` reds when this line,
  `engines.node`, the matrix and the support lines disagree (#54).
- Every `dependencies` and `optionalDependencies` specifier resolves from npm, never `file:` or
  `link:`. `@cosyte/fhir` is an optional dependency beside `@cosyte/transform`, at the same kind of
  range, so `--legacy-peer-deps` keeps it; it no longer fails `ERESOLVE` (#27).
- The bins never reach a static `@modelcontextprotocol/sdk` import: they start the server through
  `src/mcp/launch.ts`, so `--omit=optional` runs every other command and the server exits `69`.
- Load an optional `@cosyte/*` package only through the lazy loaders in `src/core/parsers.ts`, so
  an absent one degrades to `CLI_PARSER_UNAVAILABLE` (69) (#27).
- Names yes, data never: a diagnostic or an MCP error result may name what the caller chose (a
  command, flag, format or path), bounded in length, and never carries a value from the input.
  `--unsafe-show-values` is the one opt-in, off by default (#49).
- A change to a command, flag, exit code or `CLI_*` code updates `README.md` and `docs-content/`
  in the same PR (#66).
- The changeset summary is the changelog entry: never hand-edit `CHANGELOG.md` or bring back
  `[Unreleased]`, and keep the history under its generated-file heading as it is (#73).
- Run `pnpm attw`, never bare `attw`, which exits 0 over a pack with no declarations (#25).
- `pnpm phi-scan` is script-utils' `cosyte-phi-scan` (the floor): exit 1 is hits only, 2 anything it
  could not read, and `--staged` keeps `--no-renames` (#30, #38).
- Keep tracker ids, plan and phase words, decision record numbers and private paths out of every
  tracked file (#13, #19), and cut a claim rather than soften it (#20).
- Docs say `npx --package @cosyte/cli cosyte ...`; `npx @cosyte/cli` fails: no bin is `cli` (#27).
- Never rename a CI job, drop a matrix value, or add a `paths:` filter: a ruleset names each
  context, and a renamed or filtered one leaves every PR pending (#35).
