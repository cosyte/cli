# 0005: The six breadth format parsers are optional, lazily loaded dependencies

- **Status:** Accepted (2026-07-23). The vendored tarballs in item 1 of the decision are superseded:
  every parser installs from npm.
- **Scope:** `@cosyte/cli`
- **Extends the mechanism of:** decision 0004 (the MCP SDK as an isolated, optional dependency),
  applying the same shape to six parsers.
- **Amends the framing of:** decision 0001 (the CLI depends on its first-party siblings). Its
  reason, a `bin` run through `npx` cannot rely on peers, still governs the parsers the core rests
  on (`hl7`, `fhir`) and the two higher-layer libraries (`transform`, `terminology`); this record
  separates the **breadth** parsers, which the core does not need.

## Context

The CLI wires six more Cosyte parsers (`dicom`, `x12`, `ccda`, `ncpdp`, `astm`, `mllp`) into its
commands, alongside streaming, NDJSON and multi-message input, and shell completion.

1. **Each new runtime dependency is a deliberate decision** (decision 0001), and the hard runtime
   closure is the four siblings every core command may need: `hl7` and `fhir` for the default
   formats, `transform` and `terminology` for `convert` and `map-codes` (decision 0003). Six more
   hard `dependencies` would take that closure to ten for reach the core does not require.

2. **The breadth parsers are per format and lazy. The core does not need any one of them.**
   Dispatch, format autodetection, the exit codes, and the patient-data posture work with **any**
   breadth parser absent. Each loads only when an invocation routes to that format
   (`cosyte parse msg.hl7` never loads the DICOM or X12 code): the same load isolation decision 0004
   set for the MCP SDK.

## Decision

1. **The six breadth parsers are declared in `optionalDependencies`** (`@cosyte/dicom`,
   `@cosyte/x12`, `@cosyte/ccda`, `@cosyte/ncpdp`, `@cosyte/astm`, `@cosyte/mllp`). Before they were
   on npm, they were consumed as `pnpm pack` tarballs at pinned commits; they are registry ranges
   now. They install by default (so `cosyte parse study.dcm` works out of the box), and the CLI core
   works without any of them.

2. **The hard closure stays at four, split by need.** `hl7`, `fhir`, `transform`, and `terminology`
   stay `dependencies`: the core's main use (`cat adt.hl7 | cosyte parse`) and `convert` and
   `map-codes` require them. The six breadth parsers add reach the core never requires, which is
   what makes `optional` true here.

3. **One lazy adapter registry is the one wrapper boundary.** All per-format wrapping lives in
   `src/core/parsers.ts`, which imports each parser dynamically inside its branch through one
   `loadOptional` helper. Capability is **per (format, operation)** (`OP_SUPPORT`): an operation a
   parser does not faithfully support is a value-free `CLI_FORMAT_UNSUPPORTED`, never a fake result.
   So `dicom parse` and `fmt` (a binary model), `ccda parse` (no library-blessed JSON model; XML is
   the canonical `fmt` surface), and `mllp fmt` and `validate` (a transport container the CLI
   unwraps to HL7) are refused honestly, not stubbed.

4. **An absent optional parser degrades to a value-free `CLI_PARSER_UNAVAILABLE` (exit `69`), never
   a crash.** `loadOptional` maps a "module not found" failure to that stable diagnostic, which
   names the format and never an input byte. A consumer may install with `--omit=optional`; every
   core surface still works, and routing to a format that is not installed is a clean, documented
   signal. `test/parser-unavailable.test.ts` proves the mapping.

5. **The patient-data posture holds for every format.** Every breadth `parse` emits the wrapped
   library's model on the **data channel** (the user's explicit request). Every other surface (the
   `inspect` summary, `validate` findings, per-record streaming errors, warnings) is **value-free**:
   counts, classification codes (an X12 transaction set id, a DICOM SOP Class UID, an NCPDP `NewRx`,
   a C-CDA section LOINC code), and index-only positional locators, never a field value. The
   PHI-leak suite covers the breadth fixtures that carry patient fields (`inspect` of a DICOM PN and
   an NCPDP patient name is proven value-free).

## Consequences

- **Positive.** The isolation rule is stated _in the manifest_: the breadth parsers are optional
  because the core does not need them. The wrapper boundary is one file a reviewer can read whole,
  and a ninth format is one adapter branch and one `OP_SUPPORT` row.
- **Negative / cost.** `optionalDependencies` install by **default**, so all six parsers are in the
  default install. The isolation is a **load** isolation (never loaded on another format's path)
  plus an install escape hatch (`--omit=optional`), not an install-time exclusion. A parser API
  change can break an adapter, so each bump runs the full suite.
- **Boundary.** This is the CLI only; the parsers stay zero-dependency and never gain a dependency
  because the CLI wraps them. `validate` for the breadth formats follows each parser: a message that
  parses is valid, and a deviation the parser recovered from is a warning (FHIR keeps its
  `validateResource` verdict). The CLI invents no stricter verdict of its own.
