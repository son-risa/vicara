// The deferral ledger (scripts/mutation_defer.mts) and the run record (packages/core/src/record.ts), checked with the
// same names as the contract test's checks that called the Python parts (P4, 2026-11-11). Runs with plain node (`node --test`).
// 持ち越しの台帳（scripts/mutation_defer.mts）と走行の記録（packages/core/src/record.ts）の試験。契約試験で Python の部品
// （mutation_defer.py・mutation_record.py）を呼んでいた検査を、同じ名前のまま TS の双子を呼ぶ形に移した（P4、2026-11-11）。依存なしの node で走る。
//
//   **The names are the contract test's names, letter for letter** (the promise cards and the mutation targets find checks by name),
//   and every test is top level (the contract test reads only top-level lines of the node --test output).
//   **名前は契約試験の検査の名前の字のまま**（約束カードと変異の的が名前で引く）。試験はすべて一番上の段に置く（契約試験は node --test の出力の
//   字下げの無い行だけを読む）。
//
//   Not moved (no TS twin) / 移さなかったもの（TS の双子が無い）:
//     - "走行の記録: **置き場と上限を mode ごとに分ける**": the folder per selection is written inline in the main of run-mutation.ts (in req-tools), not a function
//       / 選び方ごとの置き場は run-mutation.ts（req-tools）の main の中に直に書いてあり、関数が無い
//     - "走行の記録: **`MAYNAE_MUT_RECORD=0` で書かない**": the TS harness has no such switch / TS の器にこの摘みが無い
//
//   **Nothing is written under the real ~/.local/state**: MAYNAE_IDLE_STATE is set to a temporary folder before the import.
//   **本物の ~/.local/state に書かない**: 読み込みの前に MAYNAE_IDLE_STATE を一時の folder に向ける。
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = mkdtempSync(join(tmpdir(), "ratchet-dr-ts-"));
process.env.MAYNAE_IDLE_STATE = join(ROOT, "idle");
const md = await import("../scripts/mutation_defer.mts");
const rec = await import("../../../packages/core/src/record.ts");
after(() => rmSync(ROOT, { recursive: true, force: true }));

let seq = 0;
const tmp = (p: string): string => mkdtempSync(join(ROOT, `${p}-${++seq}-`));
/** The env for a child: no NODE_TEST_CONTEXT (a nested node would report to us) / 子の env（NODE_TEST_CONTEXT を外す） */
function childEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  for (const [k, v] of Object.entries(extra)) if (v === undefined) delete e[k];
  return e;
}
/** Run fn with MAYNAE_IDLE_STATE pointed at dir, then put it back / MAYNAE_IDLE_STATE を dir に向けて fn を呼び、後で戻す */
function withState<T>(dir: string, fn: () => T): T {
  const saved = process.env.MAYNAE_IDLE_STATE;
  process.env.MAYNAE_IDLE_STATE = dir;
  try { return fn(); } finally {
    if (saved === undefined) delete process.env.MAYNAE_IDLE_STATE; else process.env.MAYNAE_IDLE_STATE = saved;
  }
}

// ---------------------------------------------------------------- the deferral ledger / 持ち越しの台帳
//   Stacking and reading, the same inputs as the contract test / 積むと読む（契約試験と同じ入力）
const stacked = withState(tmp("md"), () => {
  md.add("b1", "c1", ["k1"], "w", 1);
  md.add("b1", "c2", ["k2", "k3"], "w", 2);
  md.add("b2", "c3", [], "w", 3);
  const rows = md.load().rows;
  //   Rows dropped at step 1 (commit / keys) also carry a time, or step 2 (the time) would drop them and hide step 1
  //   1 段目（commit・keys の形）で捨てる行にも時刻を持たせる（無いと 2 段目でも捨てられ、1 段目を外す的が赤くならない）
  writeFileSync(md.path(), JSON.stringify({ rows: ["x", { commit: 5, keys: [], at: 1 }, { commit: "c", keys: "x", at: 1 },
    { commit: "c", keys: ["k"], at: 1 }, { commit: "c", keys: ["k2"], at: "壊れた時刻" }, { commit: "c", keys: ["k3"], at: true },
    { commit: "c", keys: ["k4"] }] }));
  const bad = md.load();
  md.save({ rows });
  return { rows, bad };
});

//   **Tidying is judged by version** (ratchetreview's review). A (main before the merge) → branch B → merge M; a dead branch C.
//   k1 was hit on A (must stay) / k2 was hit on M (goes) / gone is not in the ledger
//   **片づけは版で見る**（ratchetreview の査読）。A（マージ前の main）→ 枝に B → M（マージ）。捨てた枝 C。
//   k1 はマージ前の版 A で当てた（消えてはいけない）／ k2 はマージ後の版 M で当てた（消える）／ gone は台帳に無い鍵
const G = (() => {
  const g = tmp("mdg");
  const ge = childEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });
  const git = (args: string[], extra: Record<string, string> = {}): string =>
    spawnSync("git", ["-C", g, ...args], { env: { ...ge, ...extra }, encoding: "utf8" }).stdout.trim();
  spawnSync("git", ["init", "-q", "-b", "main", g], { env: ge });
  const commit = (f: string, m: string): string => { writeFileSync(join(g, f), f); git(["add", "-A"]); git(["commit", "-q", "-m", m]); return git(["rev-parse", "HEAD"]); };
  const A = commit("a", "A");
  git(["checkout", "-q", "-b", "pr"]);
  const B = commit("b", "B");
  git(["checkout", "-q", "main"]);
  git(["checkout", "-q", "-b", "dead"]);
  const Cc = commit("c", "C");
  git(["checkout", "-q", "main"]);
  const day = Math.trunc(Date.now() / 1000) - 86400;
  git(["merge", "-q", "--no-ff", "-m", "M", "pr"], { GIT_COMMITTER_DATE: `${day} +0000`, GIT_AUTHOR_DATE: `${day} +0000` });
  const Mm = git(["rev-parse", "HEAD"]);
  const gled = { k1: { at: 200, head: A }, k2: { at: 200, head: Mm } };
  const d = { rows: [{ branch: "pr", commit: B, keys: ["k1", "k2", "gone"], at: 100 }, { branch: "dead", commit: Cc, keys: ["k1"], at: 0 },
    { branch: "new", commit: Cc, keys: ["k1"], at: 10 ** 10 - 100 }] };
  const [afterD, done, ab] = md.settle(g, structuredClone(d), ["k1", "k2"], gled, Mm, 10 ** 10);
  return {
    day, afterD, done, ab,
    due: md.due_keys({ rows: [d.rows[0]] }, ["k1", "k2"], gled, g),
    all: md.due_keys({ rows: [{ commit: B, keys: "all", at: 100 }] }, ["k1", "k2", "k3"], gled, g),
    mt: md.merged_at(g, B, Mm),
    //   Only rows that reached main (the idle check uses it) / main に入った行だけを返す（点検の器が使う）
    mr: md.merged_rows(g, structuredClone(d), Mm).map((r) => r.branch),
  };
})();

test("持ち越しの台帳: **main に入った行だけを返す**（マージされていない枝・捨てた枝の行は、押しを止める理由にも、点検で当てる理由にもしない）", () => {
  assert.deepEqual(G.mr, ["pr"], `返した枝=${JSON.stringify(G.mr)}`);
});

test("持ち越しの台帳: **同じ枝の行は最新の 1 行に置き換え、空の持ち越しは積まない**（押し直しで孤児の行を作らない）", () => {
  const { rows } = stacked;
  assert.equal(rows.length, 1, `行=${JSON.stringify(rows)}`);
  assert.equal(rows[0].commit, "c2");
  assert.deepEqual(rows[0].keys, ["k2", "k3"]);
});

test("持ち越しの台帳: **形の合わない行は読むときに捨て、捨てた数を持つ**（1 行壊れただけで、押しの門も点検も止まらない。時刻が数でない行・時刻の欄が無い行も捨てる）", () => {
  const { bad } = stacked;
  assert.deepEqual(bad.rows.map((r) => (r && typeof r === "object" ? r.keys : r)), [["k"]], `読んだ=${JSON.stringify(bad)}`);
  assert.equal(bad.dropped, 6);
});

test("持ち越しの台帳: **置き場の式は 1 か所**（持ち越しの台帳と push-guard が同じ置き場を見る。点検の器は TS の試験が見る）", () => {
  //   push-guard's idleStateDir and the ledger's idle_state_dir, run as a child under 4 values of MAYNAE_IDLE_STATE (set, unset, empty,
  //   starting with `~`). The default path is compared as a string too (both share one formula by import, so comparing them alone
  //   cannot turn red), and the ledger must not hold the formula itself
  //   変数が在る・無い・空・`~` で始まるの 4 通りで子として動かす。既定の道は字でも比べる（import で式を共有するので、2 つを比べるだけでは
  //   赤にならない）。台帳が式を自分で持たないことも見る
  const home = tmp("md-home"), dir = tmp("md-dir");
  const both = (val: string | undefined): [string, string] => JSON.parse(spawnSync(process.execPath, ["--input-type=module", "-e",
    "const a = await import(process.argv[2]); const b = await import(process.argv[3]); "
    + "process.stdout.write(JSON.stringify([a.idleStateDir(), b.idle_state_dir()]))", "_",
    pathToFileURL(join(PLUGIN, "hooks", "defer-guard.mts")).href, pathToFileURL(join(PLUGIN, "scripts", "mutation_defer.mts")).href],
  { env: childEnv({ HOME: home, MAYNAE_IDLE_STATE: val }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 }).stdout);
  const def = join(home, ".local", "state", "ratchet-idle");
  const want = [dir, def, def, join(home, "idle-x")];
  const got = [dir, undefined, "", "~/idle-x"].map(both);
  assert.deepEqual(got, want.map((w) => [w, w]), `push-guard.mts と台帳（TS）: ${JSON.stringify(got)}`);
  assert.equal(withState(dir, () => md.path()), join(dir, "deferred.json"));
  assert.ok(!readFileSync(join(PLUGIN, "scripts", "mutation_defer.mts"), "utf8").includes("MAYNAE_IDLE_STATE"), "台帳が式を自分で持たない");
});

test("持ち越しの台帳: **main に入った行は、その中身を含む版で当てた鍵と台帳に無い鍵を外し、マージされない行は 30 日で捨てる**", () => {
  assert.deepEqual(G.afterD.rows.map((r) => r.branch), ["pr", "new"], `残り=${JSON.stringify(G.afterD)} ／ 消した=${JSON.stringify(G.done)}`);
  assert.deepEqual(G.afterD.rows[0].keys, ["k1"]);
  assert.equal(G.ab, 1);
});

test("持ち越しの台帳: **マージ前の版で当てた結果では、持ち越しを当て終えたことにしない**（マージされた中身が一度も当たらないまま消えない。ratchetreview の査読）", () => {
  assert.deepEqual([...G.due], ["k1"], `先に当てる=${JSON.stringify([...G.due])}`);
  assert.deepEqual([...G.all].sort(), ["k1", "k3"]);
});

test("持ち越しの台帳: **main に入った時刻を、マージの commit から取る**（長く開いていた PR を、マージした瞬間に古すぎると読まない）", () => {
  assert.ok(G.mt !== null && Math.abs(G.mt - G.day) < 5, `入った時刻=${G.mt} ／ マージ=${G.day}`);
});

// ---------------------------------------------------------------- the run record / 走行の記録
//   One run with two targets (red, not_red), in the shape the mutation tool of req-tools writes ／
//   的 2 本（red・not_red）の 1 走行。req-tools の変異試験の道具が書く形
const started = new Date(Date.now() - 2000);
const row = (key: string, result: "red" | "not_red") => ({
  key, file: "hooks/g.py", test: "test_contract.py", expect_red: "甲", expect_red_ids: ["c1"], result, sliced: false, seconds: 1, checks: 10, rc: 1,
  broke: true, collateral: [], collateral_ids: [], collateral_n: 0, landed: true, hit: true, exact: false,
});
const R: Record<string, any> = {
  schema: "run-record/1", started_at: started.toISOString(), finished_at: new Date().toISOString(), seconds: 2, status: "done", head: "h".repeat(40),
  dirty: false, mode: "generic", since: null, jobs: 3, slice: true, selection: "full", anchors: "held", early_marked: true, python: "node v24",
  manifest: 2, selected: 2, base: {}, failures: 1, failed: [], targets: [row("k1", "red"), row("k2", "not_red")],
};
const T0 = R.targets[0];

test("走行の記録: **1 走行を 1 file に、約束の形（run-record/1）で書く**", () => {
  const name = rec.recordName(started.getTime() / 1000, R.head, 4242);
  assert.match(name, /^\d{8}T\d{6}Z-hhhhhhhhhhhh-4242\.json$/, `名前=${name}`);
  assert.equal(rec.recordName(started.getTime() / 1000, null, 1).split("-")[1], "dirty");
  assert.deepEqual(rec.problems(R, "ja"), [], `形の食い違い=${JSON.stringify(rec.problems(R, "ja"))}`);
  assert.ok(R.seconds >= 0);
  assert.equal(R.schema, "run-record/1");
});

test("走行の記録: **形の約束に合わない記録（決まった語でない status・result）を見分ける**", () => {
  const bad = { ...R, status: "まだ", targets: [{ ...T0, result: "赤" }] };
  const p = rec.problems(bad, "ja");
  assert.ok(p.length >= 2, `食い違い=${JSON.stringify(p)}`);
  assert.ok(p.some((x) => x.includes("status")) && p.some((x) => x.includes("result")), `食い違い=${JSON.stringify(p)}`);
});

test("走行の記録: **赤で子がシグナルで終わったのに打ち切りの印が無い記録を、約束に合わないと見る**", () => {
  const kill = { ...R, targets: [{ ...T0, result: "red", rc: -9, broke: false }] };
  const p = rec.problems(kill, "ja");
  assert.ok(p.some((x) => x.includes("打ち切りの印")), `食い違い=${JSON.stringify(p)}`);
  //   With the mark, the same row is fine / 印があれば同じ行は合う
  assert.deepEqual(rec.problems({ ...R, targets: [{ ...T0, result: "red", rc: -9, broke: true }, R.targets[1]] }, "ja"), []);
});

test("走行の記録: **古い記録は上限を超えたら古い順に消す**（置き場が膨らまない）", () => {
  const names = [rec.recordName(Date.now() / 1000, "h".repeat(40), 1), ...[0, 1, 2, 3, 4].map((i) => `0000-old-${i}.json`)];
  const gone = new Set(rec.pruneList(names, 3));
  const left = names.filter((n) => !gone.has(n)).sort();
  assert.equal(left.length, 3, `残り=${JSON.stringify(left)}`);
  assert.equal(left[left.length - 1], [...left].sort().at(-1));
  assert.ok(left.includes(names[0]), `新しい記録が残る: ${JSON.stringify(left)}`);
});

