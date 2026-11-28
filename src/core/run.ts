/**
 * The top-level **subcommand dispatcher**: a small hand-rolled router over Node's built-in
 * `util.parseArgs`, deliberately **third-party-framework-free** so the CLI core keeps zero third-party
 * runtime dependencies. It maps `argv[0]` to a command handler, serves `--help`
 * and `--version`, and turns any unexpected exception into a value-free `CLI_INTERNAL` result so a
 * stack trace carrying input can never reach the terminal.
 *
 * @packageDocumentation
 */

import { completionCommand } from "../commands/completion.js";
import { convertCommand } from "../commands/convert.js";
import { fmtCommand } from "../commands/fmt.js";
import { inspectCommand } from "../commands/inspect.js";
import { mapCodesCommand } from "../commands/map-codes.js";
import { parseCommand } from "../commands/parse.js";
import { redactCommand } from "../commands/redact.js";
import { validateCommand } from "../commands/validate.js";
import { deidCoveredFormats } from "./deid.js";
import { CLI_CODES, CliError, toCliError } from "./diagnostics.js";
import { EXIT } from "./exit-codes.js";
import type { RunDeps } from "./io.js";
import { describeByteLimit, MAX_INPUT_BYTES } from "./limits.js";
import { extractPhiPosture } from "./phi.js";
import type { RunResult } from "./result.js";
import { VERSION } from "./version.js";

/**
 * Build the value-free `--help` text. Names commands, flags, the input-size limit, and exit codes,
 * never any input.
 *
 * The limit is **rendered from the constant the code enforces**, not typed in: the help output and
 * the published command reference state one number because there is only one number to state.
 *
 * @param limitBytes - The input-size limit to state. Defaults to {@link MAX_INPUT_BYTES}.
 * @returns The full help text.
 * @example
 * ```ts
 * import { helpText } from "@cosyte/cli";
 *
 * helpText(1024).includes("1024 bytes"); // => true
 * ```
 */
export function helpText(limitBytes: number = MAX_INPUT_BYTES): string {
  return `cosyte: a PHI-safe developer CLI over the @cosyte/* healthcare parsers

Usage:
  cosyte <command> [options]

Commands:
  parse <file|->      Parse a healthcare message to typed JSON (format autodetected)
  validate <file|->   Validate a message; exit code carries the verdict (0 valid / 1 invalid)
  inspect <file|->    Print a value-free structural summary (segment/resource counts, type)
  fmt <file|->        Canonically re-serialize via the parser's spec-clean serializer
  convert <file|->    Convert HL7 v2 → FHIR R4 via @cosyte/transform (use --to fhir)
  map-codes <cmap|->  Translate a code through a BYO FHIR ConceptMap via @cosyte/terminology
  redact <file|->     De-identify a message via @cosyte/deid (alias: deid): ${deidCoveredFormats().join(" ")}
  mcp                 Start the stdio MCP server (agent front door; also the cosyte-mcp bin)
  completion <shell>  Print a shell completion script (bash | zsh | fish)

Global:
  -h, --help              Show this help
  -V, --version           Show the CLI version
  --unsafe-show-values    Permit input values on stderr/diagnostics (PHI-exposing; off by default)

Common options (parse / validate / inspect / fmt):
  --format <fmt>    Override autodetection: hl7 | fhir | dicom | x12 | ccda | ncpdp | astm | mllp
                    (parse: hl7 fhir x12 astm ncpdp mllp · inspect: all · fmt: hl7 fhir x12 astm
                     ccda ncpdp · validate: all but mllp; dicom/ccda parse & mllp fmt are deferred)
  --json            Machine-readable JSON output (parse / validate / inspect / convert / map-codes)
  --ndjson          Treat each non-empty input line as a record; emit NDJSON (parse; FHIR bulk data)
  --quiet           Suppress value-free notes on stderr
  --no-color        Disable ANSI colour

convert options:
  --to fhir         The conversion target (required; only HL7 v2 → FHIR R4 today)

redact / deid (de-identification is delegated to @cosyte/deid; the CLI adds no policy of its own):
  Covered formats: ${deidCoveredFormats().join(", ")}. Every other format is refused rather than
  approximated: astm, mllp and ncpdp have no adapter (69), and dicom is covered by the library but
  its de-identified form is a binary stream this text stdout cannot carry (65). If the library
  reports it could not handle an element, the run exits 1 and emits no output at all: a partial
  scrub presented as de-identified is the one outcome this command exists to prevent.
  stdout carries the de-identified document; stderr carries the library's own value-free manifest
  (category, transform, locus, count, disposition code) plus its published label and version.
  Identifier surrogates are keyed with a per-invocation ephemeral key: consistent within one
  output, not stable across runs.

map-codes options (the positional is a BYO FHIR ConceptMap; a code is not PHI):
  --code <code>     The source code to translate (required)
  --system <uri>    The source code system (optional; selects the ConceptMap group)
  --version <v>     The source code system version (optional)
  --display <d>     The source display (optional)

Input size:
  parse reads at most ${describeByteLimit(limitBytes)} of input per invocation. A larger input is
  refused with CLI_INPUT_TOO_LARGE and the data-error exit code (65), never the internal-error
  code; split the input and re-run. Multi-record output (--ndjson, MLLP) is written record by
  record as it is parsed, so a refusal can arrive after some records have already been emitted:
  the exit code, not the output, is the signal that the run did not complete.

Exit codes:
  0   success / valid    65  data error (unparseable / undetected format / input too large)
  1   invalid (validate) 66  no input (missing/unreadable file)
      or de-identification incomplete (redact)
  2   usage error        69  unavailable (a capability is not wired here, e.g. redact on a
                             format @cosyte/deid has no adapter for)
                         70  internal error
                         74  output error (the output stream closed early, e.g. a pipe
                             into head)

PHI posture: the parsed model goes to stdout (the data channel you chose); every diagnostic on
stderr is value-free (codes and positions only, never a field value) unless you pass the loud,
opt-in --unsafe-show-values (which permits a bounded input excerpt in a failure diagnostic).
`;
}

/** The rendered help text for this build: the one place the default limit is stated. */
const HELP = helpText();

/** True if `argv` requests help (`-h`/`--help` anywhere). */
function wantsHelp(argv: readonly string[]): boolean {
  return argv.includes("--help") || argv.includes("-h");
}

/**
 * Run a full `cosyte` invocation as data.
 *
 * @param argv - The arguments after the program name (i.e. `process.argv.slice(2)`).
 * @param deps - Injected input readers ({@link RunDeps}).
 * @returns The {@link RunResult} to write to the process streams and exit with.
 * @example
 * ```ts
 * import { run } from "@cosyte/cli";
 *
 * const deps = { readFile: async () => new Uint8Array(), readStdin: async () => new Uint8Array() };
 * const { exit } = await run(["--version"], deps);
 * exit; // => 0
 * ```
 */
export async function run(argv: string[], deps: RunDeps): Promise<RunResult> {
  // Resolve the global, order-independent --unsafe-show-values flag once, and dispatch on the argv
  // with it removed so each command's own parseArgs never sees it (core/phi.ts).
  const { posture, argv: rest0 } = extractPhiPosture(argv);
  const [command, ...rest] = rest0;
  if (command === undefined || wantsHelp(rest0)) {
    return { stdout: HELP, stderr: "", exit: EXIT.OK };
  }
  if (command === "--version" || command === "-V") {
    return { stdout: `${VERSION}\n`, stderr: "", exit: EXIT.OK };
  }

  try {
    switch (command) {
      case "parse":
        return await parseCommand(rest, deps, posture);
      case "validate":
        return await validateCommand(rest, deps, posture);
      case "inspect":
        return await inspectCommand(rest, deps, posture);
      case "fmt":
        return await fmtCommand(rest, deps, posture);
      case "convert":
        return await convertCommand(rest, deps, posture);
      case "map-codes":
        return await mapCodesCommand(rest, deps);
      case "redact":
      case "deid":
        return await redactCommand(rest, deps);
      case "completion":
        return completionCommand(rest);
      default:
        return resolve(
          new CliError(
            CLI_CODES.CLI_USAGE,
            EXIT.USAGE,
            `unknown command '${command}'; run \`cosyte --help\``,
          ),
        );
    }
  } catch (e) {
    return resolve(toCliError(e));
  }
}

/** Render a {@link CliError} as a value-free {@link RunResult}. */
function resolve(e: CliError): RunResult {
  return { stdout: "", stderr: `cosyte: ${e.code}: ${e.message}\n`, exit: e.exit };
}
