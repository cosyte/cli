---
"@cosyte/cli": patch
---

The command now installs `@cosyte/astm`, `@cosyte/dicom`, `@cosyte/ncpdp`, `@cosyte/terminology` and `@cosyte/x12` at `^0.2.0`. No command, option, exit code or `CLI_*` code changes.

`cosyte fmt` still writes the canonical form for ASTM and NCPDP (Telecom and SCRIPT). Those parsers now write a message back as it was read by default, so `fmt` asks them for the canonical form explicitly.

A code the CLI passes through from a wrapped parser (in `validate` findings, in a `--json` warning list, or on stderr when an input cannot be parsed) is now that parser's 0.2 code. The renamed ones a caller is most likely to see are the empty-input codes (`ASTM_EMPTY_INPUT`, `NCPDP_SCRIPT_EMPTY_INPUT`, `NCPDP_TELECOM_EMPTY_INPUT`, `DICOM_EMPTY_INPUT`) and the DICOM fatal codes, which now start with `DICOM_` (`DICOM_NOT_PART_10`, `DICOM_INVALID_FILE_META`). A script that matched the earlier strings should match the new ones; each parser's changelog lists every rename.
