// The promise gate's entry for the hook adapter (plugins/vicara/hooks/promise-guard.mts, moved from .py on 2026-11-04; adapter A, G2-2, 2026-10-09).
// 約束の門の、フックの口から呼ぶ入口（plugins/vicara/hooks/promise-guard.mts。2026-11-04 に .py から移した。案 A、G2-2、2026-10-09）。
//
//   stdin:  {"tool_name": ..., "tool_input": {...}, "transcript_path": "..."}   stdout: {"decision", "rule", "file"?, "promises"?}   exit 0
// Only the last 4 MB of the transcript are read, as the anchor gate's entry. The ledger's current text is read from the call's own path.
// A failure exits non-zero, and the adapter closes (denies).
// 会話の記録は末尾の 4 MB だけ読む（錨の門の入口と同じ）。台帳の今の中身は、呼び出しの道そのものから読む。落ちたら 0 でない終了値で、口は閉じる（止める）。
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { judge, type GitOpt } from "../src/promise-gate.ts";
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
//   git for case A (an upstream commit that removed the tests): a failure, a missing git or a slow answer reads as null, and the gate falls back
//   to asking for the word / 案 A（試験を消した上流の commit）の git。落ちた・git が無い・遅いは null で、門は語を求める元の形に戻る
//   One budget for all the calls (review A7): the adapter stops the core at 15 s and dispatch at 10 s, so case A gives up after 6 s
//   全部の呼び出しで 1 つの持ち時間（査読 A7）: 口は芯を 15 秒、dispatch は 10 秒で切るので、案 A は 6 秒であきらめる
const GIT_BUDGET_MS = 6_000, started = Date.now();
//   `outside`: a folder outside any repo and a config holding only the user's credential lines, so no repo or user setting (insteadOf,
//   sshCommand, proxy, sslVerify) applies, while a private repo can still be read (review B1) /
//   `outside`: repo の外の folder と、利用者の資格の行だけを持つ設定。repo や利用者の設定（insteadOf・sshCommand・proxy・sslVerify）を
//   効かせず、非公開の repo も読めるようにする（査読 B1）
let clean: { dir: string; cfg: string } | null = null;
const run = (cwd: string, args: string[], left: number, env: Record<string, string>, opt: GitOpt = {}) =>
  spawnSync("git", args, { cwd, encoding: opt.binary ? "latin1" : "utf-8", input: opt.input, timeout: Math.min(3_000, left),
    maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env } });   // never wait for a password / パスワードを待たない
const git = (root: string, args: string[], opt: GitOpt = {}): string | null => {
  const left = () => GIT_BUDGET_MS - (Date.now() - started);
  if (left() <= 0) return null;
  let r;
  if (opt.outside) {
    if (clean === null) {
      const dir = mkdtempSync(join(tmpdir(), "promise-gate-git-")), cfg = join(dir, "config");
      const cred = run(dir, ["config", "--global", "--get-regexp", "^credential\\."], left(), {}).stdout ?? "";
      for (const line of cred.split("\n").filter(Boolean)) {
        const i = line.indexOf(" ");
        if (i > 0) run(dir, ["config", "-f", cfg, "--add", line.slice(0, i), line.slice(i + 1)], left(), {});
      }
      clean = { dir, cfg };
    }
    if (left() <= 0) return null;
    r = run(clean.dir, args, left(), { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: clean.cfg, GIT_CEILING_DIRECTORIES: tmpdir() }, opt);
  } else r = run(root, ["-C", root, ...args], left(), {}, opt);
  return !r.error && (r.status === 0 || (r.status !== null && (opt.ok ?? []).includes(r.status))) ? r.stdout : null;
};
try {
  console.log(JSON.stringify(judge(String(d.tool_name ?? ""), (d.tool_input ?? {}) as Record<string, unknown>, lines, read, git)));
} finally {
  //   `clean` is set inside the git closure, which the type check cannot follow / `clean` は git の閉包の中で入るので、型の検査は追えない
  const c = clean as { dir: string; cfg: string } | null;
  if (c) rmSync(c.dir, { recursive: true, force: true });
}
