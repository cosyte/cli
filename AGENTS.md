# AGENTS.md

`@cosyte/cli` is the `cosyte` command and the `cosyte-mcp` stdio server, published to npm under MIT:
developer tooling over the `@cosyte/*` healthcare libraries that parses no wire format itself. A
message goes in on a file or stdin, typed JSON comes out on stdout, and stderr carries value-free
diagnostic codes. It supports Node.js 22 or later, tested on 22, 24, and 26.

## Build and test

Use Node.js 22.22.2 or later to build and test (the floor of the tools `@cosyte/process` runs; the
published package itself runs on any Node.js 22) and the pnpm version that `packageManager` in
`package.json` pins: run `corepack enable pnpm --install-directory <dir>` and put `<dir>` first on
`PATH`.

`build`, `test`, `lint`, `typecheck`, and `format` run through `cosyte-process`, which owns the
tsup, vitest, eslint, and prettier versions. Their globs live in `cosyte-process.config.json`,
never in a script body.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

## The gate

Run these from the repository root before you push, in the order CI runs them: the `ci / verify`
job first, then the jobs beside it. CI runs `verify` on Node.js 22, 24, and 26, on Linux, Windows,
and macOS, and the suite again under Bun and Deno (`bun --bun run test`, `deno task test`; run them
locally if you have them). Only CI runs the pre-publish install of the packed tarball, actionlint,
and CodeQL. Read which checks are required with `gh api repos/cosyte/cli/rules/branches/main`.

```sh
# ci / verify (pnpm smoke is the dual ESM and CJS load CI runs inline on dist/)
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format:check
pnpm phi-scan
pnpm test
pnpm test:coverage
pnpm build
pnpm attw
pnpm smoke
# ci / coverage-ratchet and ci / mutation
pnpm quality:check --base origin/main
pnpm mutate changed --base origin/main
pnpm quality:mutation --base origin/main
# ci / scaling-gate
pnpm test:perf
# examples
pnpm build
pnpm typecheck:examples
pnpm lint:examples
pnpm examples
pnpm phi-scan:examples
# documents
pnpm check:readme
pnpm check:claude-card
pnpm check:catalog
pnpm check:process
pnpm check:docs-content
pnpm check:docs-reference
# no-emdash and no-internal-refs
pnpm check:no-emdash
pnpm check:no-internal-refs
```

## Rules

- Explanation of how something works belongs in `docs-content/`, not in this file.
- Synthetic data only. Healthcare messages carry patient data: never put a real patient's data in
  a test, a fixture, an example, an issue, or a log. Declare each synthetic identifier a fixture
  uses in `scripts/phi-allow-list.txt`, in the same commit as the fixture. `pnpm phi-scan` checks
  the tree, and it is a floor, not proof.
- Nothing the CLI writes outside the data channel carries a value from the input: a diagnostic may
  name what the caller chose (a command, flag, format, or path), never what the input held.
  `--unsafe-show-values` is the one opt-in, off by default. A change to an output path adds a test
  that a planted synthetic value does not appear without that flag.
- After a change to an export or its TSDoc, run `pnpm docs:reference` and commit the pages in
  `docs-content/api/` with it: `pnpm check:docs-reference` fails on a stale page.
- After an intended change to the export surface, run `pnpm build` and then
  `pnpm api-surface --all --write`, and commit `release/public-api.json` and
  `release/public-api-mcp.json` with it: a test fails when a fresh build differs from the record.
- A floor in `quality-floor.json` only rises. Raise it with `pnpm quality:raise` after a full
  mutation run (`pnpm mutate:full`), in a pull request of its own.
- A change to anything in the npm tarball (`src/`, `README.md`, or a `package.json` field npm
  shows) adds a changeset (`pnpm changeset`), a patch unless a minor has been approved for that
  release by name. A change to `docs-content/`, tests, CI, or scripts adds none.

## Contributing

See [CONTRIBUTING.md](https://github.com/cosyte/.github/blob/main/CONTRIBUTING.md).
