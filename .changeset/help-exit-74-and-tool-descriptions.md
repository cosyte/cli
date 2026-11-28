---
"@cosyte/cli": patch
---

`cosyte --help` now lists exit code `74` (the output stream closed before the output was delivered), so the help names all eight exit codes the CLI can return.

The `cosyte-mcp` tool descriptions now match what the tools return. The `parse` description names every format it parses (HL7 v2, FHIR R4, X12, ASTM, NCPDP, and HL7 v2 in an MLLP frame), where it named only HL7 v2 and FHIR R4. The `convert` description says a conversion with an error-severity issue comes back as a verdict (`ok: true`, `status: "verdict"`, exit `1`) that still carries the Bundle, where it said `ok=false`.
