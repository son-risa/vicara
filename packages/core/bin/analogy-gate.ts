// The analogy gate's entry for the hook adapter (plugins/vicara/hooks/analogy-guard.mts; G8-4, 2026-10-13〜14).
// 人が選ぶ門の、フックの口から呼ぶ入口（plugins/vicara/hooks/analogy-guard.mts。G8-4、2026-10-13〜14）。
//
//   stdin:  {"tool_name": ..., "tool_input": {...}, "transcript_path": "..."}   stdout: {"decision", "rule", "file"?, "cards"?, "short"?, "ledger"?}   exit 0
// The cards ledger's path comes from MAYNAE_CARDS, and the user's not-to-use list's from MAYNAE_NOUSE (G8-4d), both made absolute against the current directory. Only the last 4 MB of the transcript are read, as the
// promise gate's entry. A failure exits non-zero, and the adapter closes (denies).
// 台帳の道は MAYNAE_CARDS から、使わないと決める置き場の道は MAYNAE_NOUSE から受ける（G8-4d。どちらもいまの場所を基に絶対の道にする）。会話の記録は末尾の 4 MB だけ読む（約束の門の入口と同じ）。
// 落ちたら 0 でない終了値で、口は閉じる（止める）。
import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { judge } from "../src/analogy-gate.ts";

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
//   A file that does not exist reads as null (a new file); any other read error throws, and the core decides what that means
//   無い file は null（新しい file）。ほかの読めない形は投げて、意味は芯が決める
const read = (p: string): string | null => {
  try { return readFileSync(p, "utf-8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
};
const where = process.env.MAYNAE_CARDS ?? "";
const nouse = process.env.MAYNAE_NOUSE ?? "";
console.log(JSON.stringify(judge(String(d.tool_name ?? ""), (d.tool_input ?? {}) as Record<string, unknown>, lines, read, where ? resolve(where) : "",
  nouse ? resolve(nouse) : "")));
