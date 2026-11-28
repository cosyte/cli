---
"@cosyte/cli": patch
---

`cosyte parse` now closes its input file when the output pipe closes early (a `head` that has seen enough). Before, the file handle was left open, and on Node 26 the garbage collector could turn it into an uncaught error, so the run sometimes exited `1` with a platform error on stderr instead of `74` with `CLI_OUTPUT_WRITE_FAILED`.
