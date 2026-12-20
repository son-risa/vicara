// The standing allow's lines from before the transcript's tail (src/standing-scan.ts, 2026-11-22)
// 会話の記録の末尾より前にある、期限つきの許しの行（src/standing-scan.ts、2026-11-22）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { indexPathOf, standingLinesBefore } from "../src/standing-scan.ts";

const t0 = Date.now();
const iso = (n: number) => new Date(t0 + n * 86_400_000).toISOString();
const ymd = (n: number) => { const t = new Date(t0 + n * 86_400_000); return [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")].join("-"); };
const allowLine = (text: string) => JSON.stringify({ type: "user", timestamp: iso(-1), message: { role: "user", content: text }, origin: { kind: "human" }, promptSource: "typed" });
const asst = (text: string) => JSON.stringify({ type: "assistant", timestamp: iso(-1), message: { role: "assistant", content: [{ type: "text", text }] } });
//   About 1 KB of filler per line, which mentions "until" without the allow / 1 行約 1 KB の詰め物。allow 無しの until を含む
const filler = (n: number) => Array.from({ length: n }, (_, i) => asst(`待つ until 終わる ${i} ` + "x".repeat(950))).join("\n") + "\n";

test("**末尾より前の許しの行: 頭の行も、切れ目にまたがる行も拾い、控えを使った 2 回目も同じ。伸びた記録でも拾い続ける**", () => {
  const dir = mkdtempSync(join(tmpdir(), "standing-scan-"));
  try {
    const tp = join(dir, "t.jsonl"), idx = join(dir, "idx", "i.json");
    const A = allowLine(`allow PROMISE until ${ymd(3)}`);
    writeFileSync(tp, A + "\n" + filler(200));
    const tailStart = 150_000;
    const first = standingLinesBefore(tp, tailStart, idx);
    const second = standingLinesBefore(tp, tailStart, idx);
    const saved = JSON.parse(readFileSync(idx, "utf-8"));
    //   A line crossing tailStart / tailStart にまたがる行
    const B = allowLine(`allow PROMISE until ${ymd(4)}`);
    const dir2 = join(dir, "c.jsonl");
    const head = filler(10);
    writeFileSync(dir2, head + B + "\n" + filler(5));
    const cross = standingLinesBefore(dir2, Buffer.byteLength(head) + 10, join(dir, "idx", "c.json"));
    //   The transcript grows: the allow stays found / 記録が伸びても拾い続ける
    appendFileSync(tp, filler(300));
    const grown = standingLinesBefore(tp, 400_000, idx);
    assert.ok(first.length === 1 && first[0] === A && second.length === 1 && second[0] === A && saved.scanned > 0 && saved.scanned <= tailStart
      && cross.length === 1 && cross[0] === B && grown.length === 1 && grown[0] === A,
      JSON.stringify({ first: first.length, second: second.length, scanned: saved.scanned, cross: cross.length, grown: grown.length }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("**末尾より前の許しの行: 偽った控えは記録の本物の行しか指せない（行の途中・形の無い行・末尾の中は読まない）。控えが壊れていればなめ直す**", () => {
  const dir = mkdtempSync(join(tmpdir(), "standing-scan-"));
  try {
    const tp = join(dir, "t.jsonl"), idx = join(dir, "i.json");
    const A = allowLine(`allow PROMISE until ${ymd(3)}`);
    const pre = filler(3);
    writeFileSync(tp, pre + A + "\n" + filler(200));
    const a = Buffer.byteLength(pre), n = Buffer.byteLength(A);
    const st = JSON.parse(JSON.stringify({ ino: 0, scanned: 0, offs: [] }));
    //   Learn the inode from a real run, then forge / 本物の走行で inode を知ってから偽る
    standingLinesBefore(tp, 150_000, idx);
    const ino = JSON.parse(readFileSync(idx, "utf-8")).ino;
    const forge = (offs: [number, number][]) => { writeFileSync(idx, JSON.stringify({ ...st, ino, scanned: 150_000, offs })); return standingLinesBefore(tp, 150_000, idx); };
    const mid = forge([[a + 5, n - 5]]);                 // the middle of a line / 行の途中
    const plain = forge([[0, Buffer.byteLength(asst("x"))]]);   // a line without the pattern / 形の無い行
    const short = forge([[a, n - 1]]);                   // not the whole line / 丸ごとでない
    const real = forge([[a, n]]);                        // the real line / 本物の行
    const hidden = forge([]);                            // hiding closes / 隠すのは閉じる向き
    writeFileSync(idx, "{broken");
    const rescanned = standingLinesBefore(tp, 150_000, idx);
    assert.ok(mid.length === 0 && plain.length === 0 && short.length === 0 && real.length === 1 && real[0] === A && hidden.length === 0
      && rescanned.length === 1 && rescanned[0] === A, JSON.stringify({ mid, plain, short, real: real.length, hidden, rescanned: rescanned.length }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("**末尾より前の許しの行: 引用された許しが 64 本を超えても本物を落とさず、全角で打った許しも拾い、置かれた一時 file のリンクは辿らない**", () => {
  const dir = mkdtempSync(join(tmpdir(), "standing-scan-"));
  try {
    const tp = join(dir, "t.jsonl"), idxDir = join(dir, "idx"), idx = join(idxDir, "i.json");
    const A = allowLine(`allow PROMISE until ${ymd(3)}`);
    const F = allowLine(`allow PROMISE ｕｎｔｉｌ ${ymd(2)}`);
    const quoted = Array.from({ length: 100 }, (_, i) => asst(`引用 ${i}: allow PROMISE until ${ymd(5)}`)).join("\n") + "\n";
    writeFileSync(tp, A + "\n" + F + "\n" + quoted + filler(200));
    //   A planted link where the index's temporary file would go / 控えの一時 file の置き場に置かれたリンク
    const victim = join(dir, "victim.txt");
    writeFileSync(victim, "keep\n");
    mkdirSync(idxDir);
    symlinkSync(victim, idx + "." + process.pid + ".tmp");
    const got = standingLinesBefore(tp, 250_000, idx);
    const kept = readFileSync(victim, "utf-8") === "keep\n";
    assert.ok(got.length === 2 && got[0] === A && got[1] === F && kept, JSON.stringify({ n: got.length, kept }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("**末尾より前の許しの行: 1 塊（8 MB）より長い行の後ろの許しも拾う**", () => {
  const dir = mkdtempSync(join(tmpdir(), "standing-scan-"));
  try {
    const tp = join(dir, "t.jsonl");
    const A = allowLine(`allow PROMISE until ${ymd(3)}`);
    writeFileSync(tp, asst("y".repeat(9 * 1024 * 1024)) + "\n" + A + "\n" + filler(50));
    const got = standingLinesBefore(tp, 9 * 1024 * 1024 + 20_000, join(dir, "i.json"));
    assert.ok(got.length === 1 && got[0] === A, String(got.length));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("**芯の入口: 4 MB より前に打った期限つきの許しでも、引退させる Edit を通す（許しの無い記録では止める）**", () => {
  const dir = mkdtempSync(join(tmpdir(), "standing-bin-"));
  try {
    const L = join(dir, ".ratchet-ledger", "promises.json");
    mkdirSync(join(dir, ".ratchet-ledger"));
    writeFileSync(L, JSON.stringify({ _schema: 2, "PRM-1": { text: "秘密の file を読む命令は止める", state: "active", kind: "own" } }, null, 1));
    const later = filler(4600) + JSON.stringify({ type: "user", timestamp: iso(0), message: { role: "user", content: "進めて" }, origin: { kind: "human" }, promptSource: "typed" }) + "\n";
    const run = (tp: string) => {
      const r = spawnSync(process.execPath, [join(import.meta.dirname, "..", "bin", "promise-gate.ts")], {
        input: JSON.stringify({ tool_name: "Edit", tool_input: { file_path: L, old_string: '"state": "active"', new_string: '"state": "retired"' }, transcript_path: tp }),
        encoding: "utf-8",
      });
      return JSON.parse(r.stdout || "{}") as { decision?: string; standing?: string };
    };
    const withAllow = join(dir, "a.jsonl"), without = join(dir, "b.jsonl");
    writeFileSync(withAllow, allowLine(`allow PROMISE until ${ymd(3)}`) + "\n" + later);
    writeFileSync(without, allowLine("進めてください") + "\n" + later);
    const a = run(withAllow), b = run(without);
    for (const p of [withAllow, without]) { const i = indexPathOf(p); if (existsSync(i)) rmSync(i); }
    assert.ok(a.decision === "pass" && a.standing === ymd(3) && b.decision === "deny", JSON.stringify([a, b]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
