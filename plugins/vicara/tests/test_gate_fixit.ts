// fixit-guard's checks, moved from the contract test (P4: the contract test into TypeScript, the first section, 2026-10-29).
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload: a child costs about
// 62 ms to start (the 10-28 measure). One check still starts it from outside, for the stdin / stdout mouth.
// The names are the contract test's names unchanged; the contract test runs this file and counts it as "TS の試験 test_gate_fixit.ts: …".
// fixit-guard の検査。契約試験から移した（P4: 契約試験を TypeScript に、最初の節、2026-10-29）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。子の起動は 1 回約 62 ms（10-28 の測り）。
// 標準入力・標準出力の口のために、1 件だけ外から起こす。
// 名前は契約試験の名前のまま。契約試験はこの file を走らせ、「TS の試験 test_gate_fixit.ts: …」として数える
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GATE = join(dirname(fileURLToPath(import.meta.url)), "..", "hooks", "fixit-guard.mts");

//   A declared work tree and a state folder of our own. The gate reads the folder from the environment on each call, so set it first
//   宣言のある作業木と、自分だけの状態の置き場。門は呼ぶたびに環境変数から置き場を読むので、先に置く
const wk = mkdtempSync(join(tmpdir(), "fg-wk-"));
mkdirSync(join(wk, ".ratchet"));
mkdirSync(join(wk, "tests"));
writeFileSync(join(wk, ".ratchet", "track.md"),
  "# 宣言している仕事: 試験を作る\n\npaths:\n  tests/\n\npreregistration:\n  tests/expected.md -> tests/results.md\n");
const st = mkdtempSync(join(tmpdir(), "fg-st-"));
process.env.XDG_STATE_HOME = st;
process.env.MAYNAE_STATE_DIR = join(st, "ratchet");
delete process.env.MAYNAE_GUARD_LOG;
after(() => { rmSync(wk, { recursive: true, force: true }); rmSync(st, { recursive: true, force: true }); });

const { main } = await import(GATE) as { main: (d: Record<string, unknown>) => void };

/** Call the gate in this process; whether it blocked, and what it printed / 門をこの process で呼ぶ。止めたかと、刷った文 */
function call(d: Record<string, unknown>): { blocked: boolean; out: string } {
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try { main(d); } finally { process.stdout.write = write; }
  return { blocked: out.includes('"block"'), out };
}
const wrote = (pid: string, path: string) =>
  call({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: wk, prompt_id: pid, tool_input: { file_path: path } });
const stop = (pid: string, msg: string) =>
  call({ hook_event_name: "Stop", cwd: wk, prompt_id: pid, last_assistant_message: msg });

const CASES: [string, string[], string, boolean, string][] = [
  ["r1", ["/x/docs/R.md"], "私の誤りです。3回目です。原則を書き足しました。", true, "**失敗を認めたのに文書しか直していない → 止める**"],
  ["r2", ["/x/hooks/g.py", "/x/docs/a.md"], "私の誤りです。フックにしました。", false, "機構を触っていれば通す"],
  ["r3", ["/x/docs/a.md"], "仕様を追記しました。", false, "**失敗を認めていなければ通す**（偽陽性を出さない）"],
  ["r4", ["/x/tests/test_a.py"], "見落としていました。試験を足しました。", false, "試験を触っていれば通す"],
  ["r5", ["/x/a.csv"], "私の誤りでした。", false, "文書でも機構でもないものは判断しない"],
  //   **Of the listed choices, the ones no test touches** (2026-09-13): `.adoc` in DOCS was used 0 times, so a mutation dropping it
  //   kept the contract test green (candidate N-101) / **列挙した選択肢のうち、試験が一度も触れていないもの**（2026-09-13）。
  //   `DOCS` の `.adoc` は 0 回で、落とす変異を当てても契約試験は緑のままだった（候補 N-101）
  ["r6", ["/x/docs/R.adoc"], "私の誤りです。原則を書き足しました。", true, "**`.adoc` の文書も、文書として数える**"],
  //   **A turn that wrote nothing is not judged** (skip/no_write), but the row stays as a denominator (family I-23)
  //   **何も書いていないターンは判じない**（skip/no_write）。分母として記録は残す（族 I-23）
  ["r7", [], "私の誤りでした。直しました。", false, "**何も書いていないターンは、判じない**"],
];

for (const [pid, files, msg, want, why] of CASES) {
  test(`fixit-guard: ${why}`, () => {
    for (const f of files) wrote(pid, f);
    const r = stop(pid, msg);
    assert.equal(r.blocked, want, `stdout=${r.out.slice(0, 100)}`);
  });
}

/** The gate's rows in the state folder / 状態の置き場にある、この門の行 */
function rows(): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".jsonl"))
        for (const l of readFileSync(p, "utf-8").split("\n")) { try { if (l) out.push(JSON.parse(l)); } catch { /* skip / 飛ばす */ } }
    }
  };
  walk(join(st, "ratchet"));
  return out.filter((x) => x.hook === "fixit-guard");
}

//   **The denominator row exists** (2026-09-13): note/touched counts the turns that touched a mechanism. Not needed to judge,
//   but needed later for "how many of how many". r2 touched a mechanism, so the row must be there
//   **分母の行が在ること**（2026-09-13）。note/touched は機構を触ったターンを数える。判定には要らないが「何回のうち何回か」に要る。
//   r2 は機構を触ったターンなので、この行が無ければならない
test("fixit-guard: **機構を触ったターンを、分母として数える**（判定には要らないが、「何回のうち何回か」を引くのに要る）", () => {
  const all = rows();
  assert.ok(all.some((x) => x.rule === "touched"), `note/touched の行が台帳に無い。台帳の行 ${all.length} 件`);
});

//   **A turn that wrote nothing leaves only the no_write row** (2026-09-13). The decision cannot show it (dropping the early return
//   keeps block/pass); the row count does: going on adds a no_admit or other row. r7 is the only such turn, so no_write is 1,
//   and no_admit 1 (r3) and other 2 (r5 writes the pair) come from the other turns. The counts follow the 7 cases above, so run alone this is red
//   **何も書いていないターンは、no_write の 1 行だけを残す**（2026-09-13）。判定では見えない（早い return を消しても block/pass は同じ）。
//   行の数で見る: 降りずに進むと no_admit か other がもう 1 行付く。r7 だけがそのターンなので no_write は 1。
//   no_admit 1（r3）と other 2（r5 が組で書く）はほかのターンから。上の 7 件を先に走らせた後の数なので、この検査だけを選んで走らせると赤になる
test("fixit-guard: **何も書いていないターンは、台帳に 1 行だけ残す**（降りずに進むと、`no_admit` か `other` がもう 1 行付く）", () => {
  const n = (rule: string) => rows().filter((x) => x.rule === rule).length;
  assert.deepEqual({ no_write: n("no_write"), no_admit: n("no_admit"), other: n("other") }, { no_write: 1, no_admit: 1, other: 2 });
});

//   **From outside, through the mouth** (stdin in, stdout out, started by node as Claude Code starts it). The cases above call main;
//   this one checks the part they skip
//   **外から、口を通して**（標準入力から入れ、標準出力から出す。Claude Code と同じく node で起こす）。上の検査は main を呼ぶので、飛ばした所をここで見る
test("fixit-guard: 外から起こしても（標準入力・標準出力の口）、文書しか直していないターンを止める", () => {
  const env = { ...process.env };
  const run = (d: Record<string, unknown>) =>
    spawnSync("node", [GATE], { input: JSON.stringify(d), encoding: "utf-8", env });
  run({ hook_event_name: "PostToolUse", tool_name: "Write", cwd: wk, prompt_id: "o1", tool_input: { file_path: "/x/docs/R.md" } });
  const r = run({ hook_event_name: "Stop", cwd: wk, prompt_id: "o1", last_assistant_message: "私の誤りです。原則を書き足しました。" });
  assert.equal(r.status, 0, r.stderr);
  //   The reason names the file: a crash also blocks on Stop, so "block" alone would not tell the gate from the crash closing
  //   理由に file の名がある: 落ちても Stop では block を出すので、block だけでは門の判定と落ちたときの閉じ方を見分けられない
  assert.ok(r.stdout.includes('"block"') && r.stdout.includes("/x/docs/R.md"), `stdout=${r.stdout.slice(0, 100)}`);
});
