// The anchor gate's entry for the hook adapter (plugins/vicara/hooks/anchor-guard.mts, moved from .py on 2026-11-04; adapter A, 2026-10-07).
// 錨の門の、フックの口から呼ぶ入口（plugins/vicara/hooks/anchor-guard.mts。2026-11-04 に .py から移した。案 A、2026-10-07）。
//
//   stdin:  {"tool_name": ..., "tool_input": {...}, "transcript_path": "..."}   stdout: {"decision", "rule", "file"?}   exit 0
// Only the last 4 MB of the transcript are read (the user's last message is near the end; a long session's transcript is hundreds of MB).
// A failure exits non-zero, and the adapter closes (denies).
// 会話の記録は末尾の 4 MB だけ読む（利用者の最後の発言は末尾にある。長いセッションの記録は数百 MB になる）。落ちたら 0 でない終了値で、口は閉じる（止める）。
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { judge } from "../src/anchor-gate.ts";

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
    if (size > n) lines.shift();   // the first line may be cut ／ 先頭の行は途中で切れうる
  } catch { lines = []; }        // no transcript: nobody allowed it ／ 記録が無い: 誰も許していない
}
console.log(JSON.stringify(judge(String(d.tool_name ?? ""), (d.tool_input ?? {}) as Record<string, unknown>, lines)));
