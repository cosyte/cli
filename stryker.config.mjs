import { cosyteStryker, DEFAULT_MUTATE, findBarrels } from "@cosyte/vitest-config/stryker";

// Mutation testing for @cosyte/cli, on the shared StrykerJS config: per-test coverage, static
// mutants ignored, the JSON report under reports/mutation/, and no score threshold of its own
// (quality-floor.json decides).
//
//   pnpm mutate:full                           every source file; its score is the floor's
//   pnpm mutate changed --base origin/main     only the source files a change touched
//   pnpm quality:mutation [--base origin/main] the score against quality-floor.json
//
// The files mutated are the shared default (every `.ts` file under `src/` but tests, declarations
// and barrels) less `src/bin/`, so a new file needs no entry here. The two files in `src/bin/` are
// the process adapters: they read `process.argv`, wire the real streams and set the exit code, all
// inside one `v8 ignore` block, and no test imports them, since a test that did would run the
// command against the test runner's own process. StrykerJS stops with "No tests were executed" on
// a file no test imports, so they stay out here as they stay out of coverage.
export default cosyteStryker({
  mutate: [...DEFAULT_MUTATE, ...findBarrels().map((path) => `!${path}`), "!src/bin/**"],
  // The suite without the tests that cannot judge a mutant (see that file).
  vitestConfig: "vitest.mutation.config.ts",
  stryker: {
    // StrykerJS writes `// @ts-nocheck` into every source file of its sandbox by default. Vitest
    // never type-checks, so the comment changes nothing a test runs, only the bytes a test that
    // reads the source would see.
    disableTypeChecks: false,
    // A mutant times out when a test takes longer than timeoutFactor times its first, unmutated
    // run plus timeoutMS. At the StrykerJS defaults (1.5 and 5,000 ms) a mutant near that line can
    // be a timeout on one run and a survivor on the next, which moves a full score the ratchet
    // compares exactly. A wider margin lets a slow mutant that still finishes finish every time.
    timeoutFactor: 3,
    timeoutMS: 10_000,
  },
});
