---
"@cosyte/cli": patch
---

The command now installs `@cosyte/astm`, `@cosyte/dicom`, `@cosyte/ncpdp`, `@cosyte/terminology` and `@cosyte/x12` at `^0.2.0`. No command, option, exit code or `CLI_*` code changes.

`cosyte fmt` still writes the canonical form for ASTM and NCPDP (Telecom and SCRIPT). Those parsers now write a message back as it was read by default, so `fmt` asks them for the canonical form explicitly.

A code the CLI passes through from a wrapped parser, in parentheses after `CLI_PARSE_FAILED` on stderr when an input cannot be parsed, is now that parser's 0.2 code. The exit code (`65`) and the `CLI_*` code do not change. The renamed codes are:

- `EMPTY_INPUT` from ASTM is now `ASTM_EMPTY_INPUT`.
- `EMPTY_INPUT` from NCPDP is now `NCPDP_SCRIPT_EMPTY_INPUT` (SCRIPT) or `NCPDP_TELECOM_EMPTY_INPUT` (Telecom).
- `EMPTY_INPUT` from DICOM is now `DICOM_EMPTY_INPUT`.
- `NOT_DICOM_PART_10` is now `DICOM_NOT_PART_10`.
- `INVALID_FILE_META` is now `DICOM_INVALID_FILE_META`.
- `UNSUPPORTED_TRANSFER_SYNTAX` from DICOM is now `DICOM_UNSUPPORTED_TRANSFER_SYNTAX`.

A script that matched one of the earlier strings should match the new one.
