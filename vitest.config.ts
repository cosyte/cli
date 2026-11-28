import { readFileSync } from "node:fs";

import { cosyteVitest } from "@cosyte/vitest-config";
import { configDefaults } from "vitest/config";

/** The coverage metrics `quality-floor.json` holds, each a percentage. */
interface CoverageFloor {
  readonly lines: number;
  readonly branches: number;
  readonly functions: number;
  readonly statements: number;
}

/**
 * The coverage floor, read from `quality-floor.json`, the one place the number is written.
 * `pnpm quality:check` (the coverage ratchet) reads the same file, so the threshold here and the
 * floor the ratchet holds cannot disagree.
 */
const FLOOR: CoverageFloor = (
  JSON.parse(readFileSync(new URL("quality-floor.json", import.meta.url), "utf8")) as {
    packages: { ".": { coverage: CoverageFloor } };
  }
).packages["."].coverage;

/**
 * The directories of `src/` held to the floor on their own as well as in total: `core` (dispatch,
 * format autodetection, exit codes, diagnostics, I/O), `commands` (the command handlers) and `mcp`
 * (the MCP server and its tools). The thin `bin/` process adapter is excluded from coverage at the
 * source, in a `v8 ignore` block: it is glue over the covered core.
 */
const COVERAGE_DIRS = ["core", "commands", "mcp"];

/**
 * Test files left out under Deno, each with its reason. The shared Deno job runs the suite with no
 * `node` on PATH, so a test that starts Node, `tsx` or `pnpm` as a process cannot start it there.
 * The library API these tests reach runs under Deno in every other file; what is left out is the
 * Node process around the `cosyte` and `cosyte-mcp` bins, which declare `#!/usr/bin/env node`.
 *
 * - `test/pipe-close.test.ts`: it starts each bin through `tsx` and closes its stdout, to prove how
 *   the Node process exits.
 * - `test/release-install-gate.test.ts`: it runs `scripts/release-install-gate.mjs`, which packs the
 *   package with pnpm and installs it with npm.
 * - `test/docs-content.test.ts`: it runs `pnpm build`, whose build tool needs Node.
 */
const DENO_EXCLUDES: readonly string[] = [
  "test/pipe-close.test.ts",
  "test/release-install-gate.test.ts",
  "test/docs-content.test.ts",
];

/**
 * Test files left out on Windows, each with its reason. Each starts a tool as a process the way a
 * POSIX shell would, and Windows starts `node_modules/.bin/*` shims and `pnpm` only through a shell
 * (`.cmd` launchers). What they test runs on Linux and macOS in CI, and the library API and both
 * bins' code paths run on Windows in every other file.
 *
 * - `test/pipe-close.test.ts`: it starts each bin through `node_modules/.bin/tsx` and closes its
 *   stdout, to prove how the Node process exits.
 * - `test/release-install-gate.test.ts`: it runs the release install gate, which packs with pnpm
 *   and installs with npm, a step that runs on Linux in the release workflow.
 * - `test/docs-content.test.ts`: it runs a bare `pnpm build`, and its shell samples run under bash.
 * - `test/docs-standard.test.ts`: it starts `node_modules/.bin/cosyte-docs-content` directly.
 */
const WINDOWS_EXCLUDES: readonly string[] = [
  "test/pipe-close.test.ts",
  "test/release-install-gate.test.ts",
  "test/docs-content.test.ts",
  "test/docs-standard.test.ts",
];

const runtimeExcludes = [
  ...(process.platform === "win32" ? WINDOWS_EXCLUDES : []),
  ...("Deno" in globalThis ? DENO_EXCLUDES : []),
];

/**
 * Vitest config for @cosyte/cli from the shared @cosyte/vitest-config standard. Coverage counts every
 * file in `src/` that holds code, an `index.ts` with code of its own included (a file of nothing but
 * re-exports is left out), and `pnpm test:coverage` fails below the floor. A line that truly cannot
 * be reached carries an inline `v8 ignore` comment naming its reason, never a lowered floor.
 */
export default cosyteVitest({
  coverageDirs: COVERAGE_DIRS,
  coverageThresholds: {
    ...FLOOR,
    ...Object.fromEntries(COVERAGE_DIRS.map((dir) => [`src/${dir}/**`, { ...FLOOR }])),
  },
  test: {
    globals: false,
    environment: "node",
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    ...(runtimeExcludes.length > 0
      ? { exclude: [...configDefaults.exclude, ...runtimeExcludes] }
      : {}),
    testTimeout: 10_000,
    hookTimeout: 10_000,
  },
});
