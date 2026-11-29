/**
 * The six breadth formats (x12 / astm / ccda / dicom / ncpdp / mllp) across the command
 * surface, plus multi-message/NDJSON streaming and shell completion. These exercise the **wrapper**:
 * does a supported (format, op) route to the right parser and shape output faithfully;
 * does an unsupported (format, op) fail value-free (never a fake); is every secondary surface value-free.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { run } from "../src/core/run.js";
import { EXIT } from "../src/core/exit-codes.js";
import type { RunDeps } from "../src/core/io.js";

const FIX = (name: string): Uint8Array =>
  readFileSync(fileURLToPath(new URL(`./__fixtures__/${name}`, import.meta.url)));

const enc = new TextEncoder();
const bytesDeps = (file: Uint8Array, stdin: Uint8Array = new Uint8Array()): RunDeps => ({
  readFile: () => Promise.resolve(file),
  readStdin: () => Promise.resolve(stdin),
});

const X12 = FIX("834.edi");
const ASTM = FIX("minimal.astm");
const NCPDP = FIX("newrx.xml");
const TELECOM = FIX("b1-claim.ncpdp");
const DICOM = FIX("sample.dcm");
const CCDA = enc.encode(
  `<?xml version="1.0"?><ClinicalDocument xmlns="urn:hl7-org:v3">` +
    `<templateId root="2.16.840.1.113883.10.20.22.1.2"/>` +
    `<code code="34133-9" codeSystem="2.16.840.1.113883.6.1"/>` +
    `<component><structuredBody><component><section>` +
    `<code code="48765-2" codeSystem="2.16.840.1.113883.6.1"/><title>Allergies</title>` +
    `</section></component></structuredBody></component></ClinicalDocument>`,
);

/** A VT/FS-framed MLLP frame wrapping the given HL7 payload text. */
const frame = (hl7: string): number[] => [0x0b, ...enc.encode(hl7), 0x1c, 0x0d];
const HL7_MSG = "MSH|^~\\&|A|B|C|D|20240101||ADT^A01|1|P|2.5\rPID|1||123^^^HOSP\r";
const MLLP = new Uint8Array([...frame(HL7_MSG), ...frame(HL7_MSG)]); // two frames

describe("x12: parse / inspect / fmt / validate", () => {
  it("parse emits the interchange model + exit 0, value-free stderr", async () => {
    const r = await run(["parse", "f.edi"], bytesDeps(X12));
    expect(r.exit).toBe(EXIT.OK);
    const env = JSON.parse(r.stdout) as { format: string; model: { groups: unknown[] } };
    expect(env.format).toBe("x12");
    expect(env.model.groups.length).toBeGreaterThan(0);
  });

  it("inspect summarises transaction-set ids value-free (834)", async () => {
    const r = await run(["inspect", "f.edi", "--json"], bytesDeps(X12));
    expect(r.exit).toBe(EXIT.OK);
    const s = JSON.parse(r.stdout) as { format: string; transactionSetIds: Record<string, number> };
    expect(s.format).toBe("x12");
    expect(s.transactionSetIds["834"]).toBeGreaterThan(0);
  });

  it("fmt re-serializes via the library serializer", async () => {
    const r = await run(["fmt", "f.edi"], bytesDeps(X12));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout.startsWith("ISA")).toBe(true);
  });

  it("validate returns a verdict (exit 0/1, never a data error on parseable input)", async () => {
    const r = await run(["validate", "f.edi", "--json"], bytesDeps(X12));
    expect([EXIT.OK, EXIT.INVALID]).toContain(r.exit);
    const v = JSON.parse(r.stdout) as { format: string; valid: boolean };
    expect(v.format).toBe("x12");
  });
});

describe("astm: parse / inspect / fmt / validate", () => {
  it("parse emits the record model", async () => {
    const r = await run(["parse", "f.astm"], bytesDeps(ASTM));
    expect(r.exit).toBe(EXIT.OK);
    const env = JSON.parse(r.stdout) as { format: string; model: { records: unknown[] } };
    expect(env.format).toBe("astm");
    expect(env.model.records.length).toBeGreaterThan(0);
  });

  it("inspect summarises record types value-free", async () => {
    const r = await run(["inspect", "f.astm", "--json"], bytesDeps(ASTM));
    const s = JSON.parse(r.stdout) as { format: string; recordTypes: Record<string, number> };
    expect(s.format).toBe("astm");
    expect(s.recordTypes["H"]).toBe(1);
  });

  it("fmt round-trips through the record serializer", async () => {
    const r = await run(["fmt", "f.astm"], bytesDeps(ASTM));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout.startsWith("H")).toBe(true);
  });

  it("fmt writes the canonical delimiter set, not the one the input was read with", async () => {
    // The same two records with `!` as the field delimiter: fmt is the normalizer, so it must write
    // them back with `|`, exactly as the library's canonical form.
    const input = enc.encode("H!\\^&\rL!1!N\r");
    const r = await run(["fmt", "f.astm"], bytesDeps(input));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout).toBe("H|\\^&\rL|1|N\r\n");
  });

  it("validate returns a verdict", async () => {
    const r = await run(["validate", "f.astm"], bytesDeps(ASTM));
    expect([EXIT.OK, EXIT.INVALID]).toContain(r.exit);
  });
});

describe("ccda: inspect / fmt / validate; parse is deferred (no library JSON model)", () => {
  it("inspect reports document type + section LOINC codes (value-free)", async () => {
    const r = await run(["inspect", "c.xml", "--json"], bytesDeps(CCDA));
    const s = JSON.parse(r.stdout) as { format: string; sectionCodes: string[] };
    expect(s.format).toBe("ccda");
    expect(s.sectionCodes).toContain("48765-2");
  });

  it("fmt re-serializes to XML", async () => {
    const r = await run(["fmt", "c.xml"], bytesDeps(CCDA));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout).toContain("ClinicalDocument");
  });

  it("validate returns a verdict", async () => {
    const r = await run(["validate", "c.xml"], bytesDeps(CCDA));
    expect([EXIT.OK, EXIT.INVALID]).toContain(r.exit);
  });

  it("parse is a value-free CLI_FORMAT_UNSUPPORTED, never a fake JSON model", async () => {
    const r = await run(["parse", "c.xml"], bytesDeps(CCDA));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("CLI_FORMAT_UNSUPPORTED");
    expect(r.stdout).toBe("");
  });
});

describe("dicom: inspect / validate; parse & fmt deferred (binary model)", () => {
  it("inspect reports classification UIDs + element count (value-free)", async () => {
    const r = await run(["inspect", "s.dcm", "--json"], bytesDeps(DICOM));
    expect(r.exit).toBe(EXIT.OK);
    const s = JSON.parse(r.stdout) as { format: string; transferSyntaxUid: string | null };
    expect(s.format).toBe("dicom");
    expect(s.transferSyntaxUid).toBe("1.2.840.10008.1.2.1");
  });

  it("validate returns a verdict", async () => {
    const r = await run(["validate", "s.dcm"], bytesDeps(DICOM));
    expect([EXIT.OK, EXIT.INVALID]).toContain(r.exit);
  });

  it("parse and fmt are value-free CLI_FORMAT_UNSUPPORTED", async () => {
    for (const cmd of ["parse", "fmt"]) {
      const r = await run([cmd, "s.dcm"], bytesDeps(DICOM));
      expect(r.exit).toBe(EXIT.DATAERR);
      expect(r.stderr).toContain("CLI_FORMAT_UNSUPPORTED");
    }
  });
});

describe("ncpdp: parse / inspect / fmt / validate (SCRIPT)", () => {
  it("parse emits the SCRIPT model", async () => {
    const r = await run(["parse", "rx.xml"], bytesDeps(NCPDP));
    expect(r.exit).toBe(EXIT.OK);
    const env = JSON.parse(r.stdout) as { format: string };
    expect(env.format).toBe("ncpdp");
  });

  it("inspect reports the SCRIPT message type value-free", async () => {
    const r = await run(["inspect", "rx.xml", "--json"], bytesDeps(NCPDP));
    const s = JSON.parse(r.stdout) as { format: string; standard: string; messageType: string };
    expect(s.standard).toBe("SCRIPT");
    expect(s.messageType).toBe("NewRx");
  });

  it("fmt re-serializes SCRIPT XML", async () => {
    const r = await run(["fmt", "rx.xml"], bytesDeps(NCPDP));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout).toContain("Message");
  });

  it("fmt writes one canonical form for inputs that differ only in markup", async () => {
    // Whitespace inside a tag changes the text but not the message, so both format alike.
    const spaced = enc.encode(
      Buffer.from(NCPDP).toString("utf8").replace("<Gender>F</Gender>", "<Gender >F</Gender >"),
    );
    const a = await run(["fmt", "rx.xml"], bytesDeps(NCPDP));
    const b = await run(["fmt", "rx.xml"], bytesDeps(spaced));
    expect(a.exit).toBe(EXIT.OK);
    expect(b.exit).toBe(EXIT.OK);
    expect(b.stdout).toBe(a.stdout);
  });

  it("validate returns a verdict", async () => {
    const r = await run(["validate", "rx.xml"], bytesDeps(NCPDP));
    expect([EXIT.OK, EXIT.INVALID]).toContain(r.exit);
  });
});

describe("ncpdp: parse / inspect / fmt / validate (Telecom vD.0, a B1 billing claim)", () => {
  it("parse emits the Telecom model, detected without --format", async () => {
    const r = await run(["parse", "b1.ncpdp"], bytesDeps(TELECOM));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stderr).toBe("");
    const env = JSON.parse(r.stdout) as {
      format: string;
      model: { kind: string; header: { transactionCode: string }; transactions: unknown[] };
      warnings: unknown[];
    };
    expect(env.format).toBe("ncpdp");
    expect(env.model.kind).toBe("request");
    expect(env.model.header.transactionCode).toBe("B1");
    expect(env.model.transactions).toHaveLength(1);
    expect(env.warnings).toStrictEqual([]);
  });

  it("inspect reports the Telecom transaction code and counts value-free", async () => {
    const r = await run(["inspect", "b1.ncpdp", "--json"], bytesDeps(TELECOM));
    expect(r.exit).toBe(EXIT.OK);
    expect(JSON.parse(r.stdout)).toStrictEqual({
      format: "ncpdp",
      standard: "Telecom",
      kind: "request",
      transactionCode: "B1",
      version: "D0",
      transactionCount: 1,
      segmentCount: 4,
      segmentIds: { "01": 1, "03": 1, "04": 1, "07": 1 },
      warningCount: 0,
    });
  });

  it("inspect never leaks a patient or cardholder name, an id or the BIN", async () => {
    for (const argv of [
      ["inspect", "b1.ncpdp"],
      ["inspect", "b1.ncpdp", "--json"],
    ]) {
      const r = await run(argv, bytesDeps(TELECOM));
      expect(r.exit).toBe(EXIT.OK);
      for (const value of ["Reprodo", "Deterwood", "Exampla", "Testerson", "MBR", "999999"]) {
        expect(r.stdout).not.toContain(value);
        expect(r.stderr).not.toContain(value);
      }
      expect(r.stdout).toContain("B1");
    }
  });

  it("fmt re-serializes through the Telecom serializer (canonical input round-trips)", async () => {
    const r = await run(["fmt", "b1.ncpdp"], bytesDeps(TELECOM));
    expect(r.exit).toBe(EXIT.OK);
    // The fixture is the library's own canonical emit, so fmt reproduces it plus the trailing newline.
    expect(r.stdout).toBe(`${Buffer.from(TELECOM).toString("latin1")}\n`);
  });

  it("fmt normalizes a Telecom input that is not in canonical form", async () => {
    // An empty field separator before the AM04 segment separator: the canonical emit drops it, so fmt
    // must give back the fixture, not the input it read.
    const loose = Buffer.from(
      Buffer.from(TELECOM).toString("latin1").replace("\x1eAM04", "\x1c\x1eAM04"),
      "latin1",
    );
    expect(loose.equals(Buffer.from(TELECOM))).toBe(false);
    const r = await run(["fmt", "b1.ncpdp"], bytesDeps(loose));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout).toBe(`${Buffer.from(TELECOM).toString("latin1")}\n`);
  });

  it("validate returns a clean verdict", async () => {
    const r = await run(["validate", "b1.ncpdp", "--json"], bytesDeps(TELECOM));
    expect(r.exit).toBe(EXIT.OK);
    const v = JSON.parse(r.stdout) as { format: string; valid: boolean; findings: unknown[] };
    expect(v.format).toBe("ncpdp");
    expect(v.valid).toBe(true);
    expect(v.findings).toStrictEqual([]);
  });

  it("--format ncpdp handles Telecom and SCRIPT alike, on every op", async () => {
    for (const op of ["parse", "inspect", "fmt", "validate"]) {
      const telecom = await run([op, "f", "--format", "ncpdp"], bytesDeps(TELECOM));
      expect(telecom.exit, op).toBe(EXIT.OK);
      expect(telecom.stderr, op).not.toContain("NCPDP_SCRIPT_NOT_XML");
      const script = await run([op, "f", "--format", "ncpdp"], bytesDeps(NCPDP));
      expect(script.exit, op).toBe(EXIT.OK);
    }
  });

  it("an unparseable non-XML input under --format ncpdp is a value-free Telecom parse failure", async () => {
    const r = await run(
      ["parse", "f", "--format", "ncpdp"],
      bytesDeps(enc.encode("999999D0B1 short")),
    );
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("CLI_PARSE_FAILED");
    expect(r.stderr).toContain("NCPDP_TELECOM_");
    expect(r.stderr).not.toContain("999999");
  });

  it("inspect names an undecoded F6 header's transaction code (unknown), never a guess", async () => {
    const f6 = enc.encode("999999F6B1".padEnd(56, " "));
    const json = await run(["inspect", "f", "--format", "ncpdp", "--json"], bytesDeps(f6));
    expect(json.exit).toBe(EXIT.OK);
    const s = JSON.parse(json.stdout) as {
      standard: string;
      transactionCode: string | null;
      version: string;
      warningCount: number;
    };
    expect(s.standard).toBe("Telecom");
    expect(s.transactionCode).toBeNull();
    expect(s.version).toBe("F6");
    expect(s.warningCount).toBe(1);
    const text = await run(["inspect", "f", "--format", "ncpdp"], bytesDeps(f6));
    expect(text.stdout).toContain("transaction:  (unknown)");
  });

  it("reads SCRIPT behind long leading whitespace as SCRIPT, never as Telecom", async () => {
    const pad = (n: number, unit = " "): Uint8Array =>
      new Uint8Array([...enc.encode(unit.repeat(n)), ...NCPDP]);
    // 100 spaces, then 400 mixed whitespace bytes: both past the old 64-byte routing window and
    // still detected (the SCRIPT signature searches the 512-byte detection window). Then a BOM and
    // 600 spaces, past the detection window too, which only --format ncpdp reaches.
    const cases: { input: Uint8Array; extra: string[] }[] = [
      { input: pad(100), extra: [] },
      { input: pad(100, " \t\r\n"), extra: [] },
      { input: new Uint8Array([0xef, 0xbb, 0xbf, ...pad(600)]), extra: ["--format", "ncpdp"] },
    ];
    for (const { input, extra } of cases) {
      for (const op of ["parse", "inspect", "fmt", "validate"]) {
        const json = op === "fmt" ? [] : ["--json"];
        const r = await run([op, "rx.xml", ...extra, ...json], bytesDeps(input));
        const label = `${op} on ${String(input.length)} bytes`;
        expect(r.exit, label).toBe(EXIT.OK);
        expect(r.stderr, label).not.toContain("NCPDP_TELECOM_");
        if (op === "inspect") {
          const s = JSON.parse(r.stdout) as { standard: string; messageType: string };
          expect(s.standard).toBe("SCRIPT");
          expect(s.messageType).toBe("NewRx");
        }
        if (op === "fmt") expect(r.stdout).toContain("<Message");
      }
    }
  });

  it("an input of only a BOM and whitespace under --format ncpdp is a Telecom parse failure", async () => {
    const blank = new Uint8Array([0xef, 0xbb, 0xbf, 0x20, 0x0a, 0x09]);
    const r = await run(["parse", "f", "--format", "ncpdp"], bytesDeps(blank));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("NCPDP_TELECOM_");
  });

  it("does not detect a Telecom claim behind a UTF-8 BOM: nothing is skipped before its header", async () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...TELECOM]);
    for (const op of ["parse", "inspect", "fmt", "validate"]) {
      const r = await run([op, "b1.ncpdp"], bytesDeps(bom));
      expect(r.exit, op).toBe(EXIT.DATAERR);
      expect(r.stdout, op).toBe("");
      expect(r.stderr, op).toContain("CLI_FORMAT_UNDETECTED");
      expect(r.stderr, op).not.toContain("999999");
    }
  });

  it("inspect counts a segment with no segment id under (none)", async () => {
    const wire = enc.encode(`${"999999D0B1".padEnd(56, " ")}C41\x1cC52`);
    const r = await run(["inspect", "f", "--json"], bytesDeps(wire));
    expect(r.exit).toBe(EXIT.OK);
    const s = JSON.parse(r.stdout) as { segmentIds: Record<string, number>; warningCount: number };
    expect(s.segmentIds).toStrictEqual({ "(none)": 1 });
    expect(s.warningCount).toBeGreaterThan(0);
  });

  it("redact and convert refuse a Telecom claim the same way they refuse SCRIPT", async () => {
    for (const argv of [
      ["redact", "f"],
      ["convert", "f", "--to", "fhir"],
    ]) {
      const telecom = await run(argv, bytesDeps(TELECOM));
      const script = await run(argv, bytesDeps(NCPDP));
      expect(telecom.exit, argv[0]).toBe(script.exit);
      expect(telecom.stdout).toBe("");
      expect(telecom.stderr.split(":")[1]).toBe(script.stderr.split(":")[1]);
    }
  });
});

describe("mllp: de-framed to HL7, multi-frame is the streaming surface", () => {
  it("parse de-frames every frame → NDJSON records (one per frame)", async () => {
    const r = await run(["parse", "s.mllp"], bytesDeps(MLLP));
    expect(r.exit).toBe(EXIT.OK);
    const lines = r.stdout.trim().split("\n");
    expect(lines).toHaveLength(2);
    const rec0 = JSON.parse(String(lines[0])) as { record: number; format: string };
    expect(rec0.record).toBe(0);
    expect(rec0.format).toBe("hl7");
    expect(r.stderr).toContain("[mllp]");
  });

  it("inspect reports the frame count (value-free)", async () => {
    const r = await run(["inspect", "s.mllp", "--json"], bytesDeps(MLLP));
    const s = JSON.parse(r.stdout) as { format: string; frameCount: number };
    expect(s.format).toBe("mllp");
    expect(s.frameCount).toBe(2);
  });

  it("fmt is a value-free CLI_FORMAT_UNSUPPORTED", async () => {
    const r = await run(["fmt", "s.mllp"], bytesDeps(MLLP));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("CLI_FORMAT_UNSUPPORTED");
  });

  it("an MLLP stream with no complete frame is a data error, never a silent success", async () => {
    const r = await run(
      ["parse", "-", "--format", "mllp"],
      bytesDeps(new Uint8Array(), new Uint8Array([0x0b, 0x4d])),
    );
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("CLI_PARSE_FAILED");
  });
});

describe("streaming: --ndjson multi-record parse with per-record isolation", () => {
  const A = '{"resourceType":"Patient","id":"a"}';
  const B = '{"resourceType":"Observation","id":"b","status":"final","code":{}}';

  it("parses each non-empty line as a record → NDJSON out, exit 0", async () => {
    const r = await run(["parse", "f.ndjson", "--ndjson"], bytesDeps(enc.encode(`${A}\n${B}\n`)));
    expect(r.exit).toBe(EXIT.OK);
    const lines = r.stdout.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect((JSON.parse(String(lines[1])) as { record: number }).record).toBe(1);
    expect(r.stderr).toContain("[ndjson]");
  });

  it("isolates a failing record (value-free error line) and exits 65", async () => {
    const bad = "this is not json";
    const r = await run(
      ["parse", "f.ndjson", "--ndjson", "--format", "fhir"],
      bytesDeps(enc.encode(`${A}\n${bad}\n`)),
    );
    expect(r.exit).toBe(EXIT.DATAERR);
    const lines = r.stdout.trim().split("\n");
    const rec1 = JSON.parse(String(lines[1])) as {
      record: number;
      error?: string;
      model?: unknown;
    };
    expect(rec1.error).toBeDefined();
    expect(rec1.model).toBeUndefined();
    // The offending bytes never appear on stderr.
    expect(r.stderr).not.toContain("not json");
  });
});

describe("inspect: the human (non-JSON) render for every breadth format", () => {
  const cases: { name: string; bytes: Uint8Array; needles: string[] }[] = [
    { name: "x12", bytes: X12, needles: ["format:", "groups:", "transaction sets:", "834"] },
    { name: "astm", bytes: ASTM, needles: ["format:", "message kind:", "records:"] },
    {
      name: "ccda",
      bytes: CCDA,
      needles: ["format:", "document type:", "section codes:", "48765-2"],
    },
    { name: "dicom", bytes: DICOM, needles: ["format:", "sop class uid:", "elements:"] },
    { name: "ncpdp", bytes: NCPDP, needles: ["format:", "SCRIPT", "message type:", "NewRx"] },
    {
      name: "ncpdp telecom",
      bytes: TELECOM,
      needles: ["format:", "Telecom", "transaction:", "B1", "segments:", "07: 1"],
    },
    { name: "mllp", bytes: MLLP, needles: ["format:", "frames:"] },
  ];
  for (const c of cases) {
    it(`renders ${c.name} as value-free text`, async () => {
      const r = await run(["inspect", `f.${c.name}`], bytesDeps(c.bytes));
      expect(r.exit).toBe(EXIT.OK);
      for (const n of c.needles) expect(r.stdout).toContain(n);
    });
  }
});

describe("streaming, per-record isolation + quiet on multi-record", () => {
  it("an MLLP stream with one unparseable frame isolates it and exits 65", async () => {
    const stream = new Uint8Array([...frame(HL7_MSG), ...frame("NOT AN HL7 MESSAGE")]);
    const r = await run(["parse", "s.mllp"], bytesDeps(stream));
    expect(r.exit).toBe(EXIT.DATAERR);
    const lines = r.stdout.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect((JSON.parse(String(lines[0])) as { model?: unknown }).model).toBeDefined();
    expect((JSON.parse(String(lines[1])) as { error?: string }).error).toBeDefined();
    expect(r.stderr).not.toContain("NOT AN HL7");
  });

  it("--quiet suppresses the multi-record stderr summary", async () => {
    const r = await run(["parse", "s.mllp", "--quiet"], bytesDeps(MLLP));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stderr).toBe("");
  });

  it("a truncated trailing MLLP frame is a data error (65), never a silent-dropped message", async () => {
    // One complete frame, then a VT that opens a second message with no closing FS/CR: the streaming
    // de-framer would buffer and silently drop it. It must be a value-free data error, not exit 0.
    //
    // Records are emitted as they are parsed, so the frame that DID complete has already reached the
    // data channel by the time the truncation is detected at end of stream. That partial stream is
    // never presented as complete: the exit code carries the failure, and only the exit code can.
    const truncated = new Uint8Array([...frame(HL7_MSG), 0x0b, ...enc.encode("MSH|^~\\&|C|D\r")]);
    const r = await run(["parse", "s.mllp"], bytesDeps(truncated));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.exit).not.toBe(EXIT.OK);
    expect(r.stderr).toContain("CLI_PARSE_FAILED");
    expect(r.stdout.trim().split("\n")).toHaveLength(1); // the one complete frame, and no more
    expect(r.stderr).not.toContain("MSH");
  });

  it("inspect rejects a truncated MLLP stream too (never a fake frame count + exit 0)", async () => {
    const truncated = new Uint8Array([...frame(HL7_MSG), 0x0b, ...enc.encode("MSH|^~\\&|C")]);
    const r = await run(["inspect", "s.mllp"], bytesDeps(truncated));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("CLI_PARSE_FAILED");
  });

  it("a final frame closed by FS with no CR is truncated too, never a dropped message", async () => {
    // The end-of-block pair is FS then CR. A stream that stops right after the FS leaves the reader
    // waiting for the CR, and it delivers that frame to no callback. Before this was caught, `parse`
    // printed only the first record and `inspect` counted one frame, both with exit 0.
    const unclosed = new Uint8Array([...frame(HL7_MSG), 0x0b, ...enc.encode(HL7_MSG), 0x1c]);
    const parsed = await run(["parse", "s.mllp"], bytesDeps(unclosed));
    expect(parsed.exit).toBe(EXIT.DATAERR);
    expect(parsed.stderr).toContain("CLI_PARSE_FAILED");
    expect(parsed.stderr).toContain("truncated MLLP stream");
    expect(parsed.stdout.trim().split("\n")).toHaveLength(1); // the one complete frame, and no more
    expect(parsed.stderr).not.toContain("MSH");

    const inspected = await run(["inspect", "s.mllp"], bytesDeps(unclosed));
    expect(inspected.exit).toBe(EXIT.DATAERR);
    expect(inspected.stderr).toContain("truncated MLLP stream");
    expect(inspected.stdout).toBe("");
  });

  it("a lone frame closed by FS with no CR is reported as truncated, not as no frame at all", async () => {
    const r = await run(
      ["parse", "-", "--format", "mllp"],
      bytesDeps(new Uint8Array(), new Uint8Array([0x0b, 0x1c])),
    );
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("truncated MLLP stream");
  });

  it("a stray FS that closes no frame is a framing error on parse and inspect alike, never 'truncated'", async () => {
    // No frame is open at the final FS in any of these, so "truncated" would name the wrong fault.
    // `parse` and `inspect` read the same bytes and must name the same one: the reader's own code.
    const strays: [string, Uint8Array][] = [
      ["a complete frame, then one more FS", new Uint8Array([...frame(HL7_MSG), 0x1c])],
      ["a lone FS", new Uint8Array([0x1c])],
      [
        "a complete frame, then bytes outside any frame ending in FS",
        new Uint8Array([...frame(HL7_MSG), ...enc.encode("ZZ"), 0x1c]),
      ],
    ];
    for (const [name, bytes] of strays) {
      for (const command of ["parse", "inspect"]) {
        const r = await run([command, "-", "--format", "mllp"], bytesDeps(new Uint8Array(), bytes));
        expect(r.exit, `${command}: ${name}`).toBe(EXIT.DATAERR);
        expect(r.stderr, `${command}: ${name}`).toContain(
          "CLI_PARSE_FAILED: the mllp parser rejected the input (MLLP_MISSING_LEADING_VT)",
        );
        expect(r.stderr, `${command}: ${name}`).not.toContain("truncated");
        expect(r.stderr, `${command}: ${name}`).not.toContain("MSH");
      }
    }
  });

  it("a frame's FS as the last byte, with no CR, is truncated on parse and inspect alike", async () => {
    const unclosed = new Uint8Array([0x0b, ...enc.encode(HL7_MSG), 0x1c]);
    for (const command of ["parse", "inspect"]) {
      const r = await run(
        [command, "-", "--format", "mllp"],
        bytesDeps(new Uint8Array(), unclosed),
      );
      expect(r.exit, command).toBe(EXIT.DATAERR);
      expect(r.stderr, command).toContain("CLI_PARSE_FAILED: truncated MLLP stream");
      expect(r.stdout, command).toBe("");
    }
  });

  it("a malformed MLLP frame (FS without CR) is a value-free data error, no partial emit", async () => {
    // VT + MSH + FS but no trailing CR → the de-framer rejects the stream (strict framing).
    const bad = new Uint8Array([0x0b, 0x4d, 0x53, 0x48, 0x1c, 0x0b, 0x4d, 0x53, 0x48, 0x1c, 0x0d]);
    const r = await run(["parse", "s.mllp"], bytesDeps(bad));
    expect(r.exit).toBe(EXIT.DATAERR);
    expect(r.stderr).toContain("CLI_PARSE_FAILED");
    expect(r.stdout).toBe("");
  });
});

describe("inspect is value-free for the PHI-bearing breadth formats", () => {
  it("ncpdp inspect never leaks the patient/prescriber name onto stdout", async () => {
    const r = await run(["inspect", "rx.xml"], bytesDeps(NCPDP));
    expect(r.exit).toBe(EXIT.OK);
    for (const name of ["Testpatient", "Avery", "Testprescriber", "Jordan"]) {
      expect(r.stdout).not.toContain(name);
      expect(r.stderr).not.toContain(name);
    }
    // But it DID classify the message (so the test is not vacuous).
    expect(r.stdout).toContain("NewRx");
  });

  it("dicom inspect never leaks the patient name onto stdout", async () => {
    const r = await run(["inspect", "s.dcm"], bytesDeps(DICOM));
    expect(r.exit).toBe(EXIT.OK);
    expect(r.stdout).not.toContain("DOE");
    expect(r.stdout).not.toContain("JANE");
    // But it DID surface the classification UID.
    expect(r.stdout).toContain("1.2.840.10008");
  });
});

describe("completion: a static, value-free script per shell", () => {
  for (const shell of ["bash", "zsh", "fish"]) {
    it(`emits a ${shell} completion script (exit 0)`, async () => {
      const r = await run(["completion", shell], bytesDeps(new Uint8Array()));
      expect(r.exit).toBe(EXIT.OK);
      expect(r.stdout).toContain("cosyte");
      expect(r.stdout).toContain("parse");
    });
  }

  it("a missing shell is a usage error (2)", async () => {
    const r = await run(["completion"], bytesDeps(new Uint8Array()));
    expect(r.exit).toBe(EXIT.USAGE);
  });

  it("an unknown shell is a usage error (2)", async () => {
    const r = await run(["completion", "powershell"], bytesDeps(new Uint8Array()));
    expect(r.exit).toBe(EXIT.USAGE);
    expect(r.stderr).toContain("CLI_USAGE");
  });
});
