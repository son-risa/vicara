// The promise gate's entry for the hook adapter (plugins/vicara/hooks/promise-guard.mts, moved from .py on 2026-11-04; adapter A, G2-2, 2026-10-09).
// 約束の門の、フックの口から呼ぶ入口（plugins/vicara/hooks/promise-guard.mts。2026-11-04 に .py から移した。案 A、G2-2、2026-10-09）。
//
//   stdin:  {"tool_name": ..., "tool_input": {...}, "transcript_path": "..."}   stdout: {"decision", "rule", "file"?, "promises"?}   exit 0
// Only the last 4 MB of the transcript are read, as the anchor gate's entry. The ledger's current text is read from the call's own path.
// A failure exits non-zero, and the adapter closes (denies).
// 会話の記録は末尾の 4 MB だけ読む（錨の門の入口と同じ）。台帳の今の中身は、呼び出しの道そのものから読む。落ちたら 0 でない終了値で、口は閉じる（止める）。
import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { judge } from "../src/promise-gate.ts";
import { standingLinesBefore } from "../src/standing-scan.ts";

const TAIL = 4 * 1024 * 1024;
const chunks: Buffer[] = [];
for await (const c of process.stdin) chunks.push(c as Buffer);
const d = JSON.parse(Buffer.concat(chunks).toString("utf-8") || "{}");
let lines: string[] = [];
const tp = typeof d.transcript_path === "string" ? d.transcript_path : "";
if (tp) {
  try {
    const size = statSync(tp).size;
    const n = Math.min(size, TAIL);
    const fd = openSync(tp, "r");
    const buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    closeSync(fd);
    lines = buf.toString("utf-8").split("\n");
    if (size > n) {
      lines.shift();   // the first line may be cut ／ 先頭の行は途中で切れうる
      //   The standing allow's lines from before the tail (2026-11-22) / 末尾より前の、期限つきの許しの行（2026-11-22）
      lines = [...standingLinesBefore(tp, size - n), ...lines];
    }
  } catch { lines = []; }        // no transcript: nobody allowed it ／ 記録が無い: 誰も許していない
}
//   A file that does not exist reads as null (a new ledger); any other read error throws, and the adapter closes
//   無い file は null（新しい台帳）。ほかの読めない形は投げて、口が閉じる
const read = (p: string): string | null => {
  try { return readFileSync(p, "utf-8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
};
console.log(JSON.stringify(judge(String(d.tool_name ?? ""), (d.tool_input ?? {}) as Record<string, unknown>, lines, read)));
