// The entry the hook plain-note calls (2026-10-20). Reads one JSON on stdin, writes one JSON on stdout. Never a gate: exit code 0.
// フック plain-note が呼ぶ入口（2026-10-20）。標準入力の JSON を 1 つ読み、JSON を 1 つ書く。門ではない（終了値 0）。
//
//   {"mode": "prompt", "text": "<利用者の発言>"}             → {"ask": true|false}
//   {"mode": "reply",  "text": "<最後の返事>"}               → {"drafts": N, "findings": [...]}
//   {"mode": "file",   "text": "<file の中身>", "path": "…"} → {"doc": true|false, "findings": [...]}
import { readFileSync } from "node:fs";
import { asksForText, checkReply, checkText, isDocFile, loadTable } from "../src/plain-check.ts";

const req = JSON.parse(readFileSync(0, "utf-8")) as { mode?: string; text?: string; path?: string };
const t = loadTable();
const text = String(req.text ?? "");
let out: unknown;
if (req.mode === "prompt") out = { ask: asksForText(text, t) };
else if (req.mode === "reply") out = checkReply(text, t);
else if (req.mode === "file") {
  const doc = isDocFile(String(req.path ?? ""));
  out = { doc, findings: doc ? checkText(text, "file", "unknown", t) : [] };
} else {
  console.error(`plain-check: unknown mode ${JSON.stringify(req.mode)}`);
  process.exit(2);
}
console.log(JSON.stringify(out));
