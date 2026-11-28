import { configDefaults } from "vitest/config";

import config from "./vitest.config.js";

/**
 * The Vitest run StrykerJS uses for mutation testing (`stryker.config.mjs`): the suite of
 * `vitest.config.ts`, without the tests that cannot judge a mutant.
 *
 * - `test/docs-content.test.ts`: it builds the package and runs every docs sample against the built
 *   `dist/`. Code a build runs is not the instrumented source.
 * - `test/absent-sibling.test.ts`, `test/exit-code-docs.test.ts` and `test/sanity.test.ts`: each
 *   reads the text of files under `src/` (a diagnostic's shipped wording, the exit-code map and its
 *   doc comments, the `VERSION` line the version script rewrites), and
 *   StrykerJS rewrites that text with its instrumentation, so the read finds something else and the
 *   unmutated run fails before a mutant is tried.
 * - `test/release-install-gate.test.ts`: it tests `scripts/release-install-gate.mjs`, this
 *   repository's own release tooling, against a packed build, so no mutant of `src/` is killed there.
 *
 * The instrumented code runs several times slower than the plain build, so a test's budget here is
 * 60 s rather than 10 s. StrykerJS sets each mutant's own timeout from the time the test took in
 * its first run (`stryker.config.mjs`), so this budget does not slow the mutant runs.
 */
export default {
  ...config,
  test: {
    ...config.test,
    exclude: [
      ...configDefaults.exclude,
      ...((config.test?.exclude as string[] | undefined) ?? []),
      "test/absent-sibling.test.ts",
      "test/docs-content.test.ts",
      "test/exit-code-docs.test.ts",
      "test/release-install-gate.test.ts",
      "test/sanity.test.ts",
    ],
    testTimeout: 60_000,
  },
};
