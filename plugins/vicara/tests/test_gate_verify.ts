// verify-guard's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-09). Two old sections: "verify-guard
// (shape A: fixed it and wrote 'it works' without running it)" and the SubagentStop part of the wiring section (count only in a body).
// The gate is called in the same process (its main, with stdout and stderr caught), not started as a child per payload. One check still
// starts it from outside, for the stdin / stdout mouth, and reads the reason so that a crash closing is not taken for the gate's decision.
// The names already start with "verify-guard: " and are kept, except "hooks/verify-guard.mts がある", which gets "verify-guard: " in front.
// The contract test runs this file and counts it as "TS の試験 test_gate_verify.ts: verify-guard: …".
// verify-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-09）。旧い節は 2 つ: 「verify-guard（形A: 直して『効く』と
// 書いたのに走らせていない）」と、配線の節の SubagentStop の部分（体では数えるだけ）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力・標準エラーを拾う）。標準入力・標準出力の口のために
// 1 件だけ外から起こし、落ちたときの閉じ方を門の判定と取り違えないよう、止めた理由の文面まで見る。
// 名前はもとから「verify-guard: 」で始まるので元のまま。「hooks/verify-guard.mts がある」だけ頭に「verify-guard: 」を足した。
// 契約試験はこの file を走らせ、「TS の試験 test_gate_verify.ts: verify-guard: …」として数える。
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "verify-guard.mts");

//   A folder of our own for the state, the ledger and HOME. The gate reads them on each call, so set them first
//   状態・台帳・HOME の、自分だけの置き場。門は呼ぶたびに読むので、先に置く
const wk = mkdtempSync(join(tmpdir(), "vg-wk-"));
const LOG = join(wk, "g.jsonl");
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
process.env.MAYNAE_GUARD_LOG = LOG;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_LANG = "ja";
process.env.HOME = join(wk, "home");
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(wk, { recursive: true, force: true }); });

//   **The gate sleeps without .ratchet/track.md** (findTrack), so the test lays its own declaration (the old section's lesson: the CI has
//   no .ratchet/, and the check went red only there). One place declares "paths: .", the other only names the work
//   **門は .ratchet/track.md が無いと寝る**（findTrack）。だから試験が自分で宣言を置く（旧い節の教訓: CI には .ratchet/ が無く、そこでだけ赤になった）。
//   1 つは「paths: .」を宣言し、もう 1 つは仕事の名だけを書く
const W1 = join(wk, "w1");
mkdirSync(join(W1, ".ratchet"), { recursive: true });
writeFileSync(join(W1, ".ratchet", "track.md"), "# 宣言している仕事: x\n\npaths:\n  .\n");
const W2 = join(wk, "w2");
mkdirSync(join(W2, ".ratchet"), { recursive: true });
writeFileSync(join(W2, ".ratchet", "track.md"), "# 宣言している仕事: 契約試験の払い出し\n");

type Main = (d: Record<string, unknown>) => void;
const { main } = await import(pathToFileURL(GATE).href) as { main: Main };

/** Call the gate in this process; what it printed. A throw fails the test (a throw is not a decision), and so does anything written to
 *  stderr (the old check wanted an empty stderr) / 門をこの process で呼ぶ。刷った文。投げたら試験が落ちる（投げたのは判定ではない）。
 *  stderr に何か書いても落ちる（旧い検査も stderr が空であることを求めた） */
function vg(d: Record<string, unknown>): string {
  let out = "", err = "";
  const write = process.stdout.write, ewrite = process.stderr.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((s: string | Uint8Array) => { err += String(s); return true; }) as typeof process.stderr.write;
  try { main(d); } finally { process.stdout.write = write; process.stderr.write = ewrite; }
  assert.equal(err, "", "stderr must stay empty / stderr は空のはず");
  return out;
}
const wrote = (pid: string, path: string) =>
  vg({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: W1, prompt_id: pid, tool_input: { file_path: path } });
const ran = (pid: string) =>
  vg({ hook_event_name: "PostToolUse", tool_name: "Bash", cwd: W1, prompt_id: pid, tool_input: { command: "pytest" } });
const endPayload = (pid: string, msg: string) => ({ hook_event_name: "Stop", cwd: W1, prompt_id: pid, last_assistant_message: msg });
const blocked = (pid: string, msg: string) => vg(endPayload(pid, msg)).includes('"block"');
const CLAIM = "これで弾かれるようになります。";

test("verify-guard: hooks/verify-guard.mts がある", () => {
  assert.ok(existsSync(GATE));
});
//   **From outside, through the mouth** (stdin in, stdout out, started by node as Claude Code starts them). The reason is read: a crash
//   also blocks on Stop
//   **外から、口を通して**（標準入力から入れ、標準出力から出す。Claude Code と同じく node で起こす）。落ちても Stop では差し戻すので、理由を読む
test("verify-guard: **コードを直して「効く」と書いたが、走らせていない → 止める**", () => {
  wrote("v1", "/x/hooks/g.py");
  const r = spawnSync("node", [GATE], { input: JSON.stringify(endPayload("v1", CLAIM)), encoding: "utf-8", env: { ...process.env } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "", "stderr must stay empty / stderr は空のはず");
  const o = JSON.parse(r.stdout || "{}");
  assert.ok(o.decision === "block" && String(o.reason ?? "").includes("書いたあとに一度も走らせていない"), `stdout=${r.stdout.slice(0, 160)}`);
});
test("verify-guard: 書いたあとに走らせていれば通す", () => {
  wrote("v2", "/x/hooks/g.py"); ran("v2");
  assert.ok(!blocked("v2", CLAIM));
});
test("verify-guard: **走らせてから書いたのでは足りない**（順序を見る）", () => {
  ran("v3"); wrote("v3", "/x/hooks/g.py");
  assert.ok(blocked("v3", CLAIM));
});
test("verify-guard: **効果を主張していなければ通す**（偽陽性を出さない）", () => {
  wrote("v4", "/x/hooks/g.py");
  assert.ok(!blocked("v4", "フックを1本足しました。"));
});
test("verify-guard: 文書だけなら通す", () => {
  wrote("v5", "/x/docs/a.md");
  assert.ok(!blocked("v5", CLAIM));
});
test("verify-guard: 何も書いていなければ通す", () => {
  assert.ok(!blocked("v6", CLAIM));
});

// ---- In a body (SubagentStop): count only / 体（SubagentStop）では数えるだけ ----
//   Measured 2026-08-27 (two ledgers, 66,904 rows): verify was not wired to SubagentStop and had 0 rows, while a body's "fixed (checked)"
//   that the disk refutes had passed. **Not stopped, only counted** (bodies are cut off often; how wide a misfire would be is unknown)
//   実測（2026-08-27、台帳 2 箇所・66,904 行）: verify は SubagentStop に配線されておらず 0 行で、ディスクで反証できる体の「直しました（動作確認済み）」が
//   通っていた。**止めない。数えるだけ**（体は打ち切りが多く、誤爆の幅が読めない）
function turn(sid: string, seq: [string, string][], msg: string, ev: string): string {
  for (const [k, p] of seq) {
    vg({ hook_event_name: "PostToolUse", session_id: sid, cwd: W2, tool_name: k === "code" ? "Write" : "Bash",
      tool_input: k === "code" ? { file_path: p } : { command: p } });
  }
  return vg({ hook_event_name: ev, session_id: sid, cwd: W2, last_assistant_message: msg });
}
const rows = () => existsSync(LOG) ? readFileSync(LOG, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];

test("verify-guard: **主セッションでは止める**（書いて走らせていない）", () => {
  assert.ok(turn("T-vgs1", [["code", "a.py"]], "直しました。これで効きます", "Stop").includes("block"));
});
test("verify-guard: **体では止めない**（数えるだけ。誤爆の幅が読めない）", () => {
  assert.ok(!turn("T-vgs2", [["code", "a.py"]], "直しました。これで効きます", "SubagentStop").includes("block"));
});
//   Reads the row the check above left, so run alone it is red / 上の検査が残した行を読むので、この検査だけを選んで走らせると赤になる
test("verify-guard: **体でも台帳に残す**（0件が2通りに読めないように。族 I-23）", () => {
  const rs = rows();
  assert.ok(rs.some((x) => x.hook === "verify-guard" && x.decision === "pass" && x.rule === "unverified_subagent"),
    `残った決定=${JSON.stringify(rs.map((x) => [x.decision, x.rule]))}`);
});
test("verify-guard: **体で走らせていれば、記録も残さない**（偽陽性）", () => {
  assert.ok(!turn("T-vgs3", [["code", "a.py"], ["run", "python3 a.py"]], "直しました。これで効きます", "SubagentStop").includes("block"));
});
