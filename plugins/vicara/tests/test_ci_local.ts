// The local CI runner (scripts/ci_local.mts): the stamp's keys, the installed version in three states, the lag's words and counts, the
// forecast, the heartbeat, the per-stage temporary folder, the guard against overlapping runs, the declaration's names and the key (P4
// bundle E, 2026-11-11; moved from the contract test: the ci_local and stamp parts of
// "CI は、配布物の版を出力に刷る", 宣言の名前 (the runner's half), the ci_local overlap checks, passed_notes, the TMPDIR probe and
// "手元で CI を通してから押す"). The comparison with ci_local.py was dropped when ci_local.py was removed (the same day).
// 手元 CI の走らせ役（scripts/ci_local.mts）の試験: 印の鍵・配布物の版の 3 状態・遅れの文面と数・見込み・鼓動・段ごとの一時の置き場・重なりの番人・宣言の名前・
// 鍵（P4 の束 E、2026-11-11。契約試験から移した）。ci_local.py と同じ出力かの比べは、ci_local.py を消したとき（同じ日）に外した。
//
// **The real CI is never run here.** main runs against a tiny repo made in a temporary folder whose stages are made-up commands (a node
// script, an empty contract test, a fake run-mutation.ts). HOME, MAYNAE_STATE_DIR and XDG_STATE_HOME point into the temporary folder
// before the runner is imported, so nothing is written to the real state folder.
// **本物の CI はここで走らせない。**main は一時の folder に作った小さな repo と作り物の段に向ける。HOME・置き場は読み込む前に一時の folder へ向ける。
//
// Child processes never inherit NODE_TEST_CONTEXT (a nested node --test would report to this one and exit 0 on a failure).
// 子に NODE_TEST_CONTEXT を渡さない（入れ子の node --test が親へ報告し、失敗しても 0 で出るため）。
import { part } from "../../../packages/core/src/mutation-parts.ts";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = resolve(HERE, "..");
const REPO = resolve(PLUGIN, "..", "..");
const SRC = join(PLUGIN, "scripts", "ci_local.mts");
const SRC_TEXT = readFileSync(SRC, "utf-8");
/** The source without `//` comments (a comment must not satisfy an order check) / `//` の註を除いた本文（註で順序の検査が通らないように） */
const CODE = SRC_TEXT.split("\n").map((l) => l.replace(/^\s*\/\/.*$/u, "")).join("\n");

const BASE = realpathSync(mkdtempSync(join(tmpdir(), "ci-local-test-")));
after(() => rmSync(BASE, { recursive: true, force: true }));

const GIT_ENV = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@e", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@e", GIT_CONFIG_NOSYSTEM: "1" };
function childEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const e: Record<string, string | undefined> = { ...process.env, ...extra };
  delete e.NODE_TEST_CONTEXT;
  for (const [k, v] of Object.entries(e)) if (v === undefined) delete e[k];
  return e as NodeJS.ProcessEnv;
}
function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args],
    { cwd, encoding: "utf-8", env: childEnv(GIT_ENV) });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}
function put(p: string, text: string): void { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text, "utf-8"); }
const freshDir = (name: string): string => mkdtempSync(join(BASE, name + "-"));

// ---- The tiny repo: declared stages are made-up commands / 小さな repo（宣言の段は作り物） ----
const TINY = join(BASE, "tiny");
const STATE = join(BASE, "state");
const PROBE = join(BASE, "mut-probe.json");      // the fake run-mutation.ts writes what it saw here / 偽の run-mutation.ts が見たものを書く
const MARKS = join(BASE, "stage-marks.txt");     // the made-up stage appends its name here / 作り物の段が名前を足す
mkdirSync(STATE, { recursive: true });
const DECL_TEXT = JSON.stringify({ ci: {
  stages: [
    { name: "一つ目", cmd: ["node", "stage.mjs", "ok"] },
    { name: "落ちる段", cmd: ["node", "stage.mjs", "ng"] },
    { name: "残してある試験", kind: "tests", contract: ["node", "plugins/vicara/tests/run_contract.mts"] },
    { name: "変異試験", kind: "mutations" },
    { name: "生成物", kind: "no_pycache" },
  ],
  fast_env: { MAYNAE_MUT_SINCE: "origin/main" },
} }, null, 2) + "\n";
put(join(TINY, "ratchet.json"), DECL_TEXT);
put(join(TINY, "stage.mjs"), [
  'import { appendFileSync, existsSync, realpathSync } from "node:fs";',
  'if (process.env.CI_T_MARKS) appendFileSync(process.env.CI_T_MARKS, process.argv[2] + "\\n");',
  'console.log("段の出力 " + process.argv[2]);',
  'if (process.argv[2] === "ng") { console.error("わざと落ちた"); process.exitCode = 1; }',
  'if (process.env.CI_T_EDIT && process.argv[2] === "ok") appendFileSync("README.md", "edited during the run\\n");',
  //   Edit the original tree (not the folder the stage runs in) and leave where the stage ran / 元の木を書き換え、段が走った場所を残す
  'if (process.env.CI_T_EDIT_ROOT && process.argv[2] === "ok") appendFileSync(process.env.CI_T_EDIT_ROOT, "edited in the original\\n");',
  //   Whether the copy the stage runs in still reads the original's objects / 段が走る写しが、元の object を借りたままか
  'if (process.env.CI_T_BORROW && process.argv[2] === "ok") appendFileSync(process.env.CI_T_BORROW, (existsSync(".git/objects/info/alternates") ? "borrowed" : "own") + "\\n");',
  'if (process.env.CI_T_CWD && process.argv[2] === "ok") appendFileSync(process.env.CI_T_CWD, [process.cwd(), process.argv[1], realpathSync(process.argv[1])].join("\\t") + "\\n");',
].join("\n") + "\n");
put(join(TINY, "plugins", "vicara", "tests", "run_contract.mts"), 'console.log("  **必要な節だけを走らせる**: 短い台本 2 本 … 事前確認 9 秒");\nconsole.log("ふつうの行");\n'
  + 'if ((process.env.CI_T_FAIL ?? "").includes("contract")) process.exitCode = 1;\n');
put(join(TINY, "plugins", "vicara", "tests", "test_small.ts"), 'console.log("ts の試験");\nif ((process.env.CI_T_FAIL ?? "").includes("ts")) process.exitCode = 1;\n');
//   One small .py test, so that the loop over the .py tests is walked (2026-11-13: when test_contract.py left this tree, no test went
//   through that loop and emptying it stayed green) / 小さな .py の試験を 1 本。.py の試験の輪を通すため（見本から test_contract.py が
//   抜けたとき、この輪を通る試験が無くなり、輪を空にしても緑のままだった）
put(join(TINY, "plugins", "vicara", "tests", "test_small.py"), 'import os, sys\nprint("py の試験")\nif "py" in os.environ.get("CI_T_FAIL", ""): sys.exit(1)\n');
put(join(TINY, "plugins", "vicara", "tests", "mutations.json"), "[{}, {}, {}]\n");
//   The tools come from another repo, at the version mutation.yml names; a kept folder is used as it is /
//   道具は別の repo の物で、版は mutation.yml が名指す。置いてある folder はそのまま使う
const TOOLS = "a".repeat(40);
put(join(TINY, ".github", "workflows", "mutation.yml"), `env:\n  REQ_TOOLS: ${TOOLS}\n`);
put(join(BASE, "xdg", "vicara-req-tools", TOOLS, "mutation", "bin", "run-mutation.ts"), [
  'import { writeFileSync } from "node:fs";',
  "const e = process.env;",
  "if (e.CI_T_PROBE) writeFileSync(e.CI_T_PROBE, JSON.stringify({ argv: process.argv.slice(2), since: e.MAYNAE_MUT_SINCE ?? null,",
  "  jobs: e.MAYNAE_MUT_JOBS ?? null, unbuf: e.PYTHONUNBUFFERED ?? null, ntc: e.NODE_TEST_CONTEXT ?? null, lang: e.MAYNAE_LANG ?? null,",
  "  nobc: e.PYTHONDONTWRITEBYTECODE ?? null, tmp: e.TMPDIR ?? null }));",
  'console.log("変異 3 件");',
  'console.log("短い台本で確定した的 2 件");',
  'if ((e.CI_T_FAIL ?? "").includes("mut")) process.exitCode = 1;',
].join("\n") + "\n");
put(join(TINY, "plugins", "vicara", "hooks", "a.mts"), "// 1\n");
git(BASE, "init", "-q", "-b", "main", TINY);
git(TINY, "add", "-A");
git(TINY, "commit", "-q", "-m", "c1");
const C1 = git(TINY, "rev-parse", "HEAD");
put(join(TINY, "README.md"), "x\n");
git(TINY, "add", "-A");
git(TINY, "commit", "-q", "-m", "c2");
put(join(TINY, "plugins", "vicara", "hooks", "a.mts"), "// 2\n");
git(TINY, "add", "-A");
git(TINY, "commit", "-q", "-m", "c3");
const C3 = git(TINY, "rev-parse", "HEAD");
git(TINY, "update-ref", "refs/remotes/origin/main", C3);
//   Installed copies: behind (at C1), the same (at C3), there but not a git tree / 配布先: 遅れ（C1）・同じ（C3）・在るが git でない
const INST_BEHIND = join(BASE, "inst-behind"), INST_SAME = join(BASE, "inst-same"), INST_NOGIT = join(BASE, "inst-nogit");
git(BASE, "clone", "-q", TINY, INST_BEHIND);
git(INST_BEHIND, "checkout", "-q", C1);
git(BASE, "clone", "-q", TINY, INST_SAME);
mkdirSync(join(INST_NOGIT, "plugins", "vicara", "hooks"), { recursive: true });

//   Point every state path into the temporary folder **before** importing (ROOT and DECL are read at import) /
//   置き場を一時の folder へ向けてから読み込む（ROOT と DECL は読み込みのときに決まる）
//   ci_local reads two parts of the mutation tool; asked for here, they come from the folder already kept / ci_local が読む変異試験の部品 2 つ。
//   置き場を移す前に読んでおき、取り直さない
part("runner"); part("record");
process.env.HOME = join(BASE, "home");
process.env.XDG_STATE_HOME = join(BASE, "xdg");
process.env.MAYNAE_STATE_DIR = STATE;
process.env.MAYNAE_CI_OVERLAP_LOG = join(STATE, "ci-overlap.jsonl");
process.env.MAYNAE_CI_ROOT = TINY;
process.env.CI_T_PROBE = PROBE;
process.env.CI_T_MARKS = MARKS;
delete process.env.MAYNAE_CI_OVERLAP;
delete process.env.MAYNAE_INSTALL_ROOT;
//   枠の置き場は XDG_STATE_HOME の下（一時の folder）。外の CI の札と置き場は受け継がない / the slot folder is under the temporary XDG_STATE_HOME
delete process.env.MAYNAE_SLOT_DIR;
delete process.env.MAYNAE_SLOT_HELD;
const CI = await import(pathToFileURL(SRC).href) as typeof import("../scripts/ci_local.mts");

/** Run main in this process with the printed lines caught / main をこの process で走らせ、刷られた行を受け取る */
async function runMain(argv: string[], installRoot: string): Promise<{ rc: number; lines: string[]; text: string }> {
  const lines: string[] = [];
  const say0 = CI.knobs.say, hb0 = CI.knobs.HEARTBEAT_S;
  for (const f of [PROBE, MARKS, CI.stampPath()]) if (existsSync(f)) unlinkSync(f);
  process.env.MAYNAE_INSTALL_ROOT = installRoot;
  //   The narrowing knobs of a CI run that runs this test (MAYNAE_MUT_SINCE comes from fast_env) are not this main's: without
  //   clearing them the plain run's mutation stage saw "origin/main" (2026-11-11, first local CI of p4-eg) /
  //   この試験を走らせている CI の絞りの摘み（fast_env の MAYNAE_MUT_SINCE）は、この main のものではない。消さないと素の回の変異の段が
  //   「origin/main」を見た
  const knobs0 = { since: process.env.MAYNAE_MUT_SINCE, jobs: process.env.MAYNAE_MUT_JOBS };
  delete process.env.MAYNAE_MUT_SINCE; delete process.env.MAYNAE_MUT_JOBS;
  CI.knobs.say = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
  CI.knobs.HEARTBEAT_S = 0;   // a beat after every line, so the beats can be read / 行ごとに鼓動を出し、読めるようにする
  try {
    const rc = await CI.main(argv);
    return { rc, lines, text: lines.join("\n") };
  } finally {
    CI.knobs.say = say0;
    CI.knobs.HEARTBEAT_S = hb0;
    delete process.env.MAYNAE_INSTALL_ROOT;
    if (knobs0.since !== undefined) process.env.MAYNAE_MUT_SINCE = knobs0.since;
    if (knobs0.jobs !== undefined) process.env.MAYNAE_MUT_JOBS = knobs0.jobs;
  }
}
const readStamp = (): Record<string, unknown> => JSON.parse(readFileSync(CI.stampPath(), "utf-8"));

// ======== The lag: words and counts / 遅れの文面と数 ========

test("**進言の文面を作る役が、器として在る**（枝の中の f-string ではない）", () => {
  assert.equal(typeof CI.driftTail, "function");
});

test("**門が動いた回は、commit の数と実体の数を両方言う**", () => {
  assert.equal(CI.driftTail(30, 2, 19, 23), "。うち**門（hooks）に関わるのは 2 本**　→ **更新の値打ちが在る**（**実体は 23 本中 19 本が差し替わる**）");
});

test("**門が動いていない回は、実体の内訳を添えない**（分母を主役にしない）", () => {
  assert.equal(CI.driftTail(27, 0, 0, 23), "。うち**門（hooks）に関わるのは 0 本**　→ **急がない**（門は動いていない）");
});

test("**数えられなかった回は、何も言わない**（既定に落ちない）", () => {
  assert.equal(CI.driftTail(30, null, null, null), "");
  assert.equal(CI.driftTail(0, 0, 0, 0), "");
});

test("**4つの数を、決まった形の命令から引いている**（遅れ・門・差し替え・全数）・分母は後の版の木を丸ごと・分子は 2 点間で変わった実体", () => {
  const seen: string[][] = [];
  const fake = (cmd: string[]): string => {
    seen.push(cmd);
    if (cmd[1] === "rev-list") return cmd.includes("--") ? "2\n" : "30\n";
    if (cmd[1] === "diff") return Array.from({ length: 19 }, (_, i) => `f${i}`).join("\n") + "\n";
    if (cmd[1] === "ls-tree") return Array.from({ length: 23 }, (_, i) => `g${i}`).join("\n") + "\n";
    return "";
  };
  assert.deepEqual(CI.gateCounts("AAA", "BBB", "/nowhere", fake), [30, 2, 19, 23]);
  //   **分母は、あとの版の木を丸ごと数えている**（差分ではなく全数）
  assert.equal(seen.filter((c) => c[0] === "git" && c[1] === "ls-tree" && c.includes("-r")
    && c.slice(-3).join(" ") === "BBB -- plugins/vicara/hooks").length, 1, JSON.stringify(seen));
  //   **分子は、2 点間で名前が変わった実体を数えている**
  assert.equal(seen.filter((c) => c.slice(0, 3).join(" ") === "git diff --name-only"
    && c.slice(-4).join(" ") === "AAA BBB -- plugins/vicara/hooks").length, 1, JSON.stringify(seen));
  //   Counting that fails gives null, not a default / 数えられなければ null（既定に落ちない）
  assert.deepEqual(CI.gateCounts("AAA", "BBB", "/nowhere", () => ""), [null, null, 0, 0]);
});

test("gateCounts は本物の git で、遅れ・門・差し替え・全数を数える（小さな repo の C1..C3）", () => {
  assert.deepEqual(CI.gateCounts(C1, C3, TINY), [2, 1, 1, 1]);
});

// ======== The forecast / 見込み ========

test("**見込みが実測に合う**（2026-09-21: 的 213 × 契約 104 秒 ÷ 8 並列 → **実測 80 分**）", () => {
  const fc = CI.mutationForecast(213, 104, 8);
  assert.ok(fc !== null && fc / 60 >= 70 && fc / 60 <= 90, String(fc));
});

test("**式の形が正しい**（的が倍なら倍、並列が半分なら倍）", () => {
  const a = CI.mutationForecast(426, 104, 8)!, b = CI.mutationForecast(213, 104, 8)!, c = CI.mutationForecast(214, 104, 4)!;
  assert.ok(Math.abs(a / b - 2) < 1e-9);
  assert.ok(Math.abs(c / CI.mutationForecast(214, 104, 8)! - 2) < 1e-9);
});

test("**材料が欠けたら、見込みを出さない**（推測で埋めない。**例外も破れ**）", () => {
  const miss = [[null, 104, 8], [213, null, 8], [213, 104, null], [0, 104, 8], [213, 0, 8], [213, 104, 0]] as const;
  for (const [t, s, j] of miss) assert.equal(CI.mutationForecast(t, s, j), null, `${t} ${s} ${j}`);
});

// ======== The heartbeat / 鼓動 ========

const PROBE_JS = 'console.log(process.env.PYTHONUNBUFFERED ?? "None"); console.log("ええ");';

test("鼓動: rc は変わらない・PYTHONUNBUFFERED を流すときだけ渡す（両方向）・段の名と子の最新の行を出す", async () => {
  const say0 = CI.knobs.say, hb0 = CI.knobs.HEARTBEAT_S, pu0 = process.env.PYTHONUNBUFFERED;
  delete process.env.PYTHONUNBUFFERED;
  const beats: string[] = [];
  try {
    CI.knobs.say = (...a: unknown[]) => { beats.push(a.map(String).join(" ")); };
    CI.knobs.HEARTBEAT_S = 0;
    const [rcB, outB] = await CI.run([process.execPath, "-e", PROBE_JS], null, null, "試し");
    const beat1 = [...beats];
    CI.knobs.HEARTBEAT_S = 1e9;
    const [rcQ, outQ] = await CI.run([process.execPath, "-e", PROBE_JS]);
    //   **鼓動を出しても、段の rc は変わらない**
    assert.equal(rcB, 0); assert.equal(rcQ, 0);
    //   ★ **流すときは `PYTHONUNBUFFERED` を子に渡す**（渡さないと終わるまで 1 行も来ない）。**両方向を見る**
    assert.deepEqual(outB.split("\n").slice(0, 1), ["1"]);
    assert.deepEqual(outQ.split("\n").slice(0, 1), ["None"]);
    //   **鼓動が、段の名と、子の最新の行を出す**
    assert.ok(beat1.length > 0 && beat1.every((x) => x.includes("試し")) && beat1[beat1.length - 1].includes("ええ"), JSON.stringify(beat1));
  } finally {
    CI.knobs.say = say0; CI.knobs.HEARTBEAT_S = hb0;
    if (pu0 !== undefined) process.env.PYTHONUNBUFFERED = pu0;
  }
});

test("★ **子が黙っていても鼓動が出る**（行の到着でなく、時計で出す）・**黙る子でも、出力はちゃんとためている**", async () => {
  const say0 = CI.knobs.say, hb0 = CI.knobs.HEARTBEAT_S;
  const silent: string[] = [];
  try {
    CI.knobs.say = (...a: unknown[]) => { silent.push(a.map(String).join(" ")); };
    CI.knobs.HEARTBEAT_S = 0.3;
    const [rc, out] = await CI.run([process.execPath, "-e", 'setTimeout(() => console.log("おそい"), 1200)'], null, null, "黙る子");
    assert.equal(rc, 0);
    assert.ok(silent.length >= 2 && silent.some((x) => x.includes("まだ 1 行も出ていません")), JSON.stringify(silent));
    assert.equal(out.trim(), "おそい");
  } finally { CI.knobs.say = say0; CI.knobs.HEARTBEAT_S = hb0; }
});

test("**流しても、ためる出力は減らない**（失敗時の全文が痩せない）", async () => {
  const say0 = CI.knobs.say, hb0 = CI.knobs.HEARTBEAT_S;
  const js = 'console.log("あ".repeat(3)); console.error("い".repeat(4)); process.exitCode = 0;';
  try {
    CI.knobs.say = () => {};
    CI.knobs.HEARTBEAT_S = 0;
    const [rc1, o1] = await CI.run([process.execPath, "-e", js], null, null, "試し2");
    CI.knobs.HEARTBEAT_S = 1e9;
    const [rc2, o2] = await CI.run([process.execPath, "-e", js]);
    assert.equal(rc1, 0); assert.equal(rc2, 0);
    assert.equal(o1.length, o2.length);
    assert.ok(o1.includes("あああ") && o1.includes("いいいい"), o1);
  } finally { CI.knobs.say = say0; CI.knobs.HEARTBEAT_S = hb0; }
});

test("段の子に NODE_TEST_CONTEXT を渡さない（入れ子の node --test が失敗を 0 で返す形を塞ぐ）・MAYNAE_LANG は既定 ja", async () => {
  const old = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = "child-v8";
  try {
    const [, out] = await CI.run([process.execPath, "-e", 'console.log((process.env.NODE_TEST_CONTEXT ?? "なし") + " " + process.env.MAYNAE_LANG)'],
      { MAYNAE_LANG: undefined } as never);
    assert.equal(out.trim(), "なし ja");
  } finally {
    if (old === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = old;
  }
});

// ======== The per-stage temporary folder / 段ごとの一時の置き場 ========

test("**手元の CI の段は、専用の一時の置き場を渡し、段が終わったら消す**（試験の残りものを $TMPDIR に溜めない）", async () => {
  const js = 'const fs = require("node:fs"), os = require("node:os"), p = require("node:path");'
    + 'const d = fs.mkdtempSync(p.join(os.tmpdir(), "probe-")); fs.writeFileSync(p.join(d, "f"), "x"); console.log("PROBE=" + d);';
  const [rc, out] = await CI.run([process.execPath, "-e", js]);
  const path = out.split("\n").find((x) => x.startsWith("PROBE="))?.slice("PROBE=".length) ?? "";
  assert.equal(rc, 0);
  assert.ok(path.includes("ratchet-ci-tmp-"), path);
  assert.equal(existsSync(path), false, path);
});

// ======== Lines shown even for a passed stage / 通った段でも写す行 ========

test("**CI: 通った変異試験の段でも、短い台本と事前確認の行を画面に写す**（通った段は全文を残さない）", () => {
  const got = CI.passedNotes("  変異 3 件\n  **必要な節だけを走らせる**: 短い台本 2 本 … 事前確認 9 秒\n  短い台本で確定した的 1 件\n  3 件 / 失敗 0");
  assert.equal(got.length, 2, JSON.stringify(got));
  assert.deepEqual(CI.passedNotes(null), []);
});

// ======== The installed copy / 配布物 ========

test("**配布物の置き場は、有効になっている ratchet を選ぶ**（止めた置き場が先頭に残っても読まない。見本 4 通り）", () => {
  const mk = { old: { installLocation: "/x/old" }, new: { installLocation: "/x/new" }, other: { installLocation: "/x/o" } };
  const has = (loc: string): boolean => loc === "/x/old" || loc === "/x/new";
  const cases: [Record<string, boolean>, string | null][] = [
    [{ "vicara@old": false, "vicara@new": true }, "/x/new"],   // 止めた方が先頭でも、有効な方
    [{ "vicara@old": true }, "/x/old"],
    [{ "vicara@old": false, "vicara@new": false }, null],      // 印は在るのに有効が無い → 先頭に落ちない
    [{}, "/x/old"],                                               // 印が読めない → 前と同じく先頭
  ];
  const bad = cases.filter(([e, w]) => CI.pickInstall(mk, e, has) !== w).map(([e, w]) => [e, w, CI.pickInstall(mk, e, has)]);
  assert.deepEqual(bad, []);
});

test("**`配布` と `配布_不明` が食い違わない**（3 通りの台で）・**版が読めない 2 つの理由が、互いに見分けられる**", () => {
  const ok = freshDir("di-ok"), no = freshDir("di-no"), ng = freshDir("di-ng");
  mkdirSync(join(ok, "plugins", "vicara", "hooks"), { recursive: true });
  mkdirSync(join(ng, "plugins", "vicara", "hooks"), { recursive: true });
  git(ok, "init", "-q");
  git(ok, "commit", "-q", "--allow-empty", "-m", "x");
  const out: [string | null, string | null][] = [];
  try {
    for (const e of [ok, no, ng]) { process.env.MAYNAE_INSTALL_ROOT = e; out.push(CI.distributedSha()); }
  } finally { delete process.env.MAYNAE_INSTALL_ROOT; }
  assert.ok(out.every((r) => Array.isArray(r) && r.length === 2 && (r[1] === null) === (r[0] !== null)), JSON.stringify(out));
  assert.equal(new Set(out.map((r) => r[1])).size, 3, JSON.stringify(out));
  assert.match(out[0][0] ?? "", /^[0-9a-f]{40}$/u);
});

test("installRoot: MAYNAE_INSTALL_ROOT が無ければ ~/.claude の known_marketplaces.json と enabledPlugins から選ぶ・壊れた file は「仕組み」", () => {
  const home0 = process.env.HOME;
  const home = freshDir("home");
  const loc = join(home, "mk");
  mkdirSync(join(loc, "plugins", "vicara", "hooks"), { recursive: true });
  try {
    process.env.HOME = home;
    assert.equal(CI.installRoot(), null);   // no file: null / file が無ければ null
    put(join(home, ".claude", "plugins", "known_marketplaces.json"), JSON.stringify({ m: { installLocation: loc } }));
    put(join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "vicara@m": true } }));
    assert.equal(CI.installRoot(), loc);
    put(join(home, ".claude", "plugins", "known_marketplaces.json"), "{壊れた");
    assert.deepEqual(CI.distributedSha(), [null, "仕組み"]);
  } finally { process.env.HOME = home0; }
});

// ======== main against the tiny repo / 小さな repo で main を通す ========

test("main: 段を全部走らせ、落ちた段の全文を file に落とし、印を書き、配布物の遅れ（数と文面）と見込みと鼓動を刷る", async () => {
  const r = await runMain(["--json"], INST_BEHIND);
  assert.equal(r.rc, 1, r.text);   // 落ちる段が 1 つ
  //   The made-up stages ran, in order / 作り物の段が順に走った
  assert.equal(readFileSync(MARKS, "utf-8"), "ok\nng\n");
  assert.ok(r.lines.some((l) => /^ {2}✓ 一つ目 {20}rc=0 /u.test(l)), r.text);
  assert.ok(r.lines.some((l) => /^ {2}\*\*✗\*\* 落ちる段 {19}rc=1/u.test(l)), r.text);
  assert.ok(r.text.includes("わざと落ちた"), r.text);
  const dump = r.lines.find((l) => l.includes("**全文**（切っていない）: "))?.split(": ").pop() ?? "";
  //   only [A-Za-z0-9_.-] stay, and the pid is in the name (2026-12-15: two runs at once) / 残すのは英数と _ . - だけ。名に PID（2 本同時）
  assert.equal(dirname(dump), STATE, r.text);
  assert.match(basename(dump), /^ci-[0-9]+-____\.log$/u, r.text);
  assert.ok(readFileSync(dump, "utf-8").includes("わざと落ちた"));
  //   **通った変異試験の段でも … 短い台本の行を写す**: the passed contract run's line is shown / 通った契約試験の走りの行が写る
  assert.ok(r.lines.includes("      **必要な節だけを走らせる**: 短い台本 2 本 … 事前確認 9 秒"), r.text);
  assert.ok(!r.lines.includes("      ふつうの行"), r.text);   // only those lines, not the whole output / その行だけ。全文は写さない
  //   **The .py tests are run too**: the small one's line is printed, before the contract run's / .py の試験も走らせる（小さな 1 本の行を、
  //   契約試験の走りの行より前に刷る）
  const pyAt = r.lines.findIndex((l) => /^ {2}✓ plugins\/vicara\/tests\/test_small\.py +rc=0 /u.test(l));
  const contractAt = r.lines.findIndex((l) => /^ {2}✓ plugins\/vicara\/tests\/run_contract\.mts +rc=0 /u.test(l));
  assert.ok(pyAt >= 0 && contractAt > pyAt, r.text);
  //   **…and the passed mutation stage's line too** (PRM-32, 2026-11-11) / 通った変異試験の段の行も写る
  assert.ok(r.lines.includes("      短い台本で確定した的 2 件"), r.text);
  assert.ok(!r.lines.includes("      変異 3 件"), r.text);
  //   **`main` が、進言の器を実際に呼んでいる**: the lag in numbers and in words / 遅れを数と文面で刷る
  assert.ok(r.lines.includes(`  配布物: **${C1.slice(0, 12)}**（\`origin/main\` ${C3.slice(0, 12)} と違う。**2 commit 遅れ**`
    + "。うち**門（hooks）に関わるのは 1 本**　→ **更新の値打ちが在る**（**実体は 1 本中 1 本が差し替わる**））。**止めない。追随は利用者の判断**"), r.text);
  //   **見込みを、実際に刷っている** / 見込みを刷る
  assert.ok(r.lines.some((l) => /^ {4}\*\*見込み: 約 \d+ 分\*\*（的 3 × 契約試験 \d+秒 ÷ 並列 4 × 1\.7）$/u.test(l)), r.text);
  //   **段を走らせる所で、鼓動を渡している**: the contract test and the mutation stage beat / 契約試験と変異試験の段が鼓動を出す
  assert.ok(r.lines.some((l) => l.startsWith("      … run_contract.mts ")), r.text);
  assert.ok(r.lines.some((l) => l.startsWith("      … run-mutation ") && l.includes("変異 3 件")), r.text);
  //   The mutation stage: the TS entry with --production, PYTHONUNBUFFERED, no NODE_TEST_CONTEXT, its own TMPDIR /
  //   変異の段: TS の入口を --production で・PYTHONUNBUFFERED・NODE_TEST_CONTEXT なし・専用の TMPDIR
  const mp = JSON.parse(readFileSync(PROBE, "utf-8"));
  //   --repo is the start-of-run copy, not the tree (2026-11-21) / --repo は木でなく走り始めの写し
  assert.equal(mp.argv.length, 3); assert.equal(mp.argv[0], "--repo"); assert.equal(mp.argv[2], "--production");
  assert.notEqual(mp.argv[1], TINY); assert.ok(/\/mut-[^/]+\/r$/u.test(mp.argv[1]), mp.argv[1]);
  assert.equal(mp.since, null); assert.equal(mp.jobs, null); assert.equal(mp.unbuf, "1"); assert.equal(mp.ntc, null);
  assert.equal(mp.lang, "ja"); assert.equal(mp.nobc, "1");
  assert.ok(String(mp.tmp).includes("ratchet-ci-tmp-"), mp.tmp);
  assert.ok(r.text.includes("\n  **7段 / 落ちた 1段**") || r.lines.includes("\n  **7段 / 落ちた 1段**"), r.text);
  assert.ok(r.lines.includes("  **押さないこと。** CI で同じものが落ちる"), r.text);
  //   --json prints the steps / --json は段ごとの結果を出す
  const js = JSON.parse(r.lines[r.lines.length - 1]);
  assert.equal(js.length, 7);
  assert.deepEqual(Object.keys(js[0]), ["段", "rc", "通った", "秒", "尾"]);
  //   **ci_local が印に書く鍵が、期待する鍵と一致する** / 印の鍵
  const st = readStamp();
  assert.deepEqual(Object.keys(st).sort(), ["at", "fast", "key", "ok", "落ちた", "段", "秒", "機械前", "機械差", "機械後", "配布", "配布_不明"].sort());
  assert.equal(st.ok, false); assert.equal(st["落ちた"], 1); assert.equal(st["段"], 7); assert.equal(st.fast, false);
  assert.equal(st["配布"], C1); assert.equal(st["配布_不明"], null);
  assert.equal(st.key, CI.contentKey(TINY));
  //   **The same stamp under the content key** (push-guard 0.31.1 reads it first) / **同じ印を中身の鍵の名でも置く**
  assert.deepEqual(JSON.parse(readFileSync(join(dirname(CI.stampPath()), "ci-local", `${st.key}.json`), "utf-8")), st);
});

test("手元 CI: 変異試験の道具を取れなければ、段を 1 つも走らせず、理由を刷って終了値 1 で終わる（印も残さない）", () => {
  //   An empty place for the tools, and a git that finds no github.com: nothing is asked of the network / 道具の置き場は空で、git は github.com に
  //   届かない。網には何も尋ねない
  const st = freshDir("no-tools"), marks = join(st, "marks.txt");
  const r = spawnSync(process.execPath, [SRC], { cwd: TINY, encoding: "utf-8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"],
    env: childEnv({ XDG_STATE_HOME: join(st, "xdg"), MAYNAE_STATE_DIR: join(st, "state"), CI_T_MARKS: marks, MAYNAE_INSTALL_ROOT: INST_SAME,
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.file://${st}/none/.insteadOf`, GIT_CONFIG_VALUE_0: "https://github.com/" }) });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /走り始めの写しを作れなかった[^\n]*段は走らせない[^\n]*could not be fetched/u);
  assert.equal(existsSync(marks), false, "段が走った");
  const left = existsSync(join(st, "state")) ? readdirSync(join(st, "state"), { recursive: true }).map(String).filter((f) => /ci-local/u.test(f)) : [];
  assert.deepEqual(left, [], "印が残った");
});

test("手元 CI: 段が走る写しは自分の object を持つ（元の repo の object を借りたままにしない）", async () => {
  const log = join(BASE, "stage-borrow.txt");
  process.env.CI_T_BORROW = log;
  try {
    const r = await runMain([], INST_SAME);
    assert.equal(existsSync(log) ? readFileSync(log, "utf-8") : r.text, "own\n");
  } finally { delete process.env.CI_T_BORROW; }
});

test("linkedDirs: 写しに道を張るのは、木の無視された node_modules（入れ子も）だけ。追跡下や無視されない dir・ほかの無視された dir は張らない", () => {
  const d = freshDir("linked");
  git(BASE, "init", "-q", d);
  put(join(d, ".gitignore"), "node_modules/\ncache/\n");
  put(join(d, "node_modules", "a", "x.js"), "1\n");
  put(join(d, "packages", "core", "node_modules", "b", "y.js"), "1\n");
  put(join(d, "cache", "z.txt"), "1\n");
  put(join(d, "src", "node_modules.txt"), "1\n");
  assert.deepEqual(CI.linkedDirs(d).sort(), ["node_modules", "packages/core/node_modules"]);
  assert.deepEqual(CI.linkedDirs(join(BASE, "no-such-tree")), []);
});

test("main: 段は走り始めの写しで走る。走行中に元の木を書き換えても段は変わらず、印の鍵は走り始めの中身・写しは終わりに消える", async () => {
  const readme = join(TINY, "README.md");
  const before = readFileSync(readme, "utf-8");
  const keyBefore = CI.contentKey(TINY);
  const cwdLog = join(BASE, "stage-cwd.txt");
  if (existsSync(cwdLog)) unlinkSync(cwdLog);
  process.env.CI_T_EDIT_ROOT = readme;
  process.env.CI_T_CWD = cwdLog;
  //   The temp folder is reached through a link on every machine (macOS's /var is one; Linux's /tmp is not) /
  //   一時の置き場を、どの機械でもリンク越しにする（macOS の /var はリンク、Linux の /tmp は違う）
  const realTmp = join(BASE, "real-tmp"), linkTmp = join(BASE, "link-tmp");
  mkdirSync(realTmp, { recursive: true });
  if (!existsSync(linkTmp)) symlinkSync(realTmp, linkTmp);
  const tmp0 = process.env.TMPDIR;
  process.env.TMPDIR = linkTmp;
  try {
    const r = await runMain([], INST_SAME);
    if (tmp0 === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = tmp0;
    assert.ok(!r.text.includes("走行中に中身が変わらない"), r.text);
    assert.ok(r.text.includes("**7段 / 落ちた 1段**"), r.text);
    assert.notEqual(CI.contentKey(TINY), keyBefore, "元の木は書き換わった（試験の前提）");
    const st = readStamp();
    assert.equal(st.key, keyBefore, "印の鍵は走り始めの中身");
    const [ran, argv1, real1] = readFileSync(cwdLog, "utf-8").trim().split("\t");
    //   The stage's tool is named by its real path (a tool comparing argv[1] with import.meta.url runs nothing under /var) /
    //   段の道具は実体の道で渡る（argv[1] と import.meta.url を比べる道具は /var の道では何もしない）
    assert.equal(argv1, real1, "段の道具の道が実体の道でない");
    assert.equal(dirname(argv1), ran, `段の道具が写しの外にある: ${argv1}`);
    assert.ok(ran !== TINY && ran !== realpathSync(TINY), `段は木の上で走った: ${ran}`);
    assert.ok(/\/mut-[^/]+\/r$/u.test(ran), ran);
    assert.ok(!existsSync(ran), `写しが残った: ${ran}`);
  } finally {
    if (tmp0 === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = tmp0;
    delete process.env.CI_T_EDIT_ROOT;
    delete process.env.CI_T_CWD;
    writeFileSync(readme, before);
  }
});

test("main: 段の並びは写しの ratchet.json から読む（器を読み込んだ後の書き換えも、試す中身と同じ段で走る）", async () => {
  const declP = join(TINY, "ratchet.json");
  const before = readFileSync(declP, "utf-8");
  const d = JSON.parse(before);
  d.ci.stages.unshift({ name: "足した段", cmd: ["node", "stage.mjs", "added"] });
  writeFileSync(declP, JSON.stringify(d, null, 2) + "\n");
  try {
    const r = await runMain([], INST_SAME);
    assert.ok(r.lines.some((l) => l.includes("足した段")), r.text);
    assert.ok(readFileSync(MARKS, "utf-8").split("\n").includes("added"), "足した段が走っていない");
  } finally {
    writeFileSync(declP, before);
  }
});

test("main: 段「生成物」は写しだけでなく元の木の __pycache__ も見つける（写しは __pycache__ を写さない）", async () => {
  const pc = join(TINY, "plugins", "__pycache__");
  mkdirSync(pc, { recursive: true });
  try {
    const r = await runMain([], INST_SAME);
    assert.ok(r.lines.some((l) => l.includes("生成物") && l.includes("__pycache__ 1件")), r.text);
    const js = (await runMain(["--json"], INST_SAME)).lines;
    assert.ok(js.join("\n").includes("（元の木）plugins/__pycache__"), js.join("\n").slice(-800));
  } finally {
    rmSync(pc, { recursive: true, force: true });
  }
});

test("main: 走っている間に追跡下の file が変わった回は、落ちた段を 1 つ足し、通った印を付けない（始めと終わりの中身の鍵を比べる）", async () => {
  const readme = join(TINY, "README.md");
  const before = readFileSync(readme, "utf-8");
  process.env.CI_T_EDIT = "1";
  try {
    const r = await runMain([], INST_SAME);
    assert.equal(r.rc, 1, r.text);
    assert.ok(r.lines.some((l) => l.startsWith("  **✗** 走行中に中身が変わらない") && l.includes("始めと終わりで中身の鍵が違う")), r.text);
    assert.ok(r.text.includes("**8段 / 落ちた 2段**"), r.text);
    const st = readStamp();
    assert.equal(st.ok, false); assert.equal(st["落ちた"], 2);
    assert.equal(st.key, CI.contentKey(TINY), "印の鍵は終わりの中身");
  } finally {
    delete process.env.CI_T_EDIT;
    writeFileSync(readme, before);
  }
});

test("main --fast --jobs 3: 絞ったと言い、見込みは出さない（的の数を None にする）・fast_env と並列数を変異の段に渡す・配布物は同じ", async () => {
  const r = await runMain(["--fast", "--jobs", "3"], INST_SAME);
  assert.equal(r.rc, 1, r.text);
  assert.ok(r.lines.includes("    （変異試験は `origin/main` との差分に**絞っている**）"), r.text);
  assert.ok(r.lines.includes("    **見込みは出さない** —— **絞っているので、絞り後の的の数はここでは分からない**（`narrow` が決める）"), r.text);
  assert.ok(!r.text.includes("**見込み: 約"), r.text);
  const mp = JSON.parse(readFileSync(PROBE, "utf-8"));
  assert.equal(mp.since, "origin/main"); assert.equal(mp.jobs, "3");
  assert.ok(r.lines.includes(`  配布物: ${C3.slice(0, 12)}（\`origin/main\` と同じ）`), r.text);
  const st = readStamp();
  assert.equal(st.fast, true); assert.equal(st["配布"], C3); assert.equal(st["配布_不明"], null);
});

test("main: 的の数が読めなければ「見込みは出せない」と別の文面で言う・配布先が git でなければ「版が読めない（理由: 版）」", async () => {
  const mj = join(TINY, "plugins", "vicara", "tests", "mutations.json");
  const keep = readFileSync(mj, "utf-8");
  unlinkSync(mj);
  try {
    const r = await runMain([], INST_NOGIT);
    assert.ok(r.lines.some((l) => /^ {4}\*\*見込みは出せない\*\*（的 None ／ 契約試験の秒 \d+\.\d+）$/u.test(l)), r.text);
    assert.ok(r.lines.includes("  配布物: **版が読めない**（理由: 版）"), r.text);
    const st = readStamp();
    assert.equal(st["配布"], null); assert.equal(st["配布_不明"], "版");
  } finally { writeFileSync(mj, keep, "utf-8"); }
});

test("main: 配布の仕組みが読めなければ「版が読めない（理由: 仕組み）」", async () => {
  const r = await runMain(["--list"], join(BASE, "nowhere"));   // --list: no stage / 段は走らない
  assert.equal(r.rc, 0);
  process.env.MAYNAE_INSTALL_ROOT = join(BASE, "nowhere");
  try { assert.deepEqual(CI.distributedSha(), [null, "仕組み"]); } finally { delete process.env.MAYNAE_INSTALL_ROOT; }
});

test("**配布物の版を、3 つの状態すべてで刷る**（違う／同じ／版が読めない）: 刷る所が本文に 3 箇所・遅れの数は 1 箇所", () => {
  assert.equal(CODE.split("say(`  配布物: ").length - 1, 3);
  assert.equal(CODE.split("commit 遅れ**`").length - 1, 1);
});

test("main: 他の過程の印が生きていれば、段を 1 つも走らせずに 3 で止まる（番人は段より前・同じ過程の中）", async () => {
  const mark = join(STATE, "mutation-run-test-live.txt");
  writeFileSync(mark, `${TINY}\n1\n`, "utf-8");
  try {
    const r = await runMain([], INST_SAME);
    assert.equal(r.rc, 3, r.text);
    assert.equal(existsSync(MARKS), false, "段が走った");
    assert.equal(existsSync(CI.stampPath()), false, "印が書かれた");
    assert.ok(r.lines.includes("**他の過程の変異走行の印が生きている。重ねない。**"), r.text);
    //   The age may print as "-0" when the mark's mtime is a hair ahead of the clock (Python prints the same) / mtime が時計より僅かに先なら "-0" と出る（Python も同じ）
    assert.ok(r.lines.some((l) => l.startsWith(`  印: ${TINY}（`) && /（-?0分前から、\*\*PID 1\*\*）/u.test(l)), r.text);
  } finally { unlinkSync(mark); }
});

// ======== The guard against overlapping runs, through --check-overlap / 重なりの番人（--check-overlap で） ========

type Row = Record<string, unknown>;
const logRows = (p: string): Row[] => (existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
function ciOv(pid: number | null, extra: Record<string, string> = {}, markName = "mutation-run-test.txt"): { rc: number; rows: Row[]; left: string[]; d: string } {
  const d = freshDir("ciov");
  if (pid !== null) writeFileSync(join(d, markName), `${TINY}\n${pid}\n`, "utf-8");
  const lg = join(d, "g.jsonl");
  const r = spawnSync(process.execPath, [SRC, "--check-overlap"], { encoding: "utf-8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"],
    env: childEnv({ MAYNAE_STATE_DIR: d, MAYNAE_CI_OVERLAP_LOG: lg, MAYNAE_CI_OVERLAP: undefined, MAYNAE_CI_ROOT: TINY, ...extra }) });
  return { rc: r.status ?? -1, rows: logRows(lg), left: readdirSync(d).filter((f) => f.startsWith("mutation-run")), d };
}

test("ci_local: **他の過程の印が生きていれば走らせない**（rc=3）・**止めた事実が自分の台帳に残る**", () => {
  const r = ciOv(1);
  assert.equal(r.rc, 3);
  assert.ok(r.rows.some((x) => x.hook === "ci_local" && x.decision === "deny" && x.rule === "ci_overlap"
    && x.x_mark_pid === "1" && typeof x.x_mark_age_min === "number"), JSON.stringify(r.rows));
});

test("ci_local: **`MAYNAE_CI_OVERLAP=1` で通り、使った事実が自分の台帳に残る**（allow の作法）", () => {
  const r = ciOv(1, { MAYNAE_CI_OVERLAP: "1" });
  assert.equal(r.rc, 0);
  assert.ok(r.rows.some((x) => x.rule === "ci_overlap_allowed" && x.decision === "pass"), JSON.stringify(r.rows));
});

test("ci_local: **死んだ印（PID が居ない）では止めない**（見捨てられた走行で永久に止まらない）", () => {
  assert.equal(ciOv(999999).rc, 0);
});

test("ci_local: **印が無ければ通る —— 通した道にも1行（`pass/ci_overlap_clear`＋置き場）**・**自分の印が立った事実が台帳に写る**・**抜けるとき自分の印を消す**", () => {
  const r = ciOv(null);
  assert.equal(r.rc, 0);
  assert.ok(r.rows.some((x) => x.rule === "ci_overlap_clear" && x.decision === "pass" && x.x_state_dir && x.x_state_env === true
    && x.x_own_mark === true && x.hook === "ci_local" && x.event === "ci_local"), JSON.stringify(r.rows));
  assert.deepEqual(r.left, []);
});

test("ci_local: **置き場が見えなければ、止めずに `note/ci_overlap_unjudged` で数える**", () => {
  const d = freshDir("ciov-nodir");
  const missing = join(d, "missing"), lg = join(missing, "ci-overlap.jsonl");
  const r = spawnSync(process.execPath, [SRC, "--check-overlap"], { encoding: "utf-8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"],
    env: childEnv({ MAYNAE_STATE_DIR: missing, MAYNAE_CI_OVERLAP_LOG: lg, MAYNAE_CI_OVERLAP: undefined, MAYNAE_CI_ROOT: TINY }) });
  const rows = logRows(lg);
  assert.equal(r.status, 0);
  assert.ok(rows.some((x) => x.rule === "ci_overlap_unjudged" && x.decision === "note" && x.x_state_env === true), JSON.stringify(rows));
});

test("ci_local: **同じ木の別の過程の印で止まり、止めた側が相手の印を消さない**（自分の印だけ消す）", () => {
  const key = createHash("sha256").update(realpathSync(TINY)).digest("hex").slice(0, 12);
  const other = `mutation-run-ci-${key}.txt`;
  const r = ciOv(1, {}, other);
  assert.equal(r.rc, 3);
  assert.deepEqual(r.left, [other]);
});

test("ci_local: **枠の札を持つ別の CI の印では止めない**・札の無い CI の印と、CI でない変異の印では今までどおり止める（2026-12-15）", () => {
  const key = createHash("sha256").update(realpathSync(TINY)).digest("hex").slice(0, 12);
  const ci = `mutation-run-ci-${key}-1.txt`;
  const slots = freshDir("ciov-slots");
  //   pid 1 は生きている（他人の過程なので EPERM）/ pid 1 is alive (EPERM: another owner's)
  writeFileSync(join(slots, `1-1.json`), JSON.stringify({ pid: 1, host: hostname(), name: "other ci", weight: 1, made: Date.now(), cwd: "/" }));
  const held = ciOv(1, { MAYNAE_SLOT_DIR: slots }, ci);
  assert.equal(held.rc, 0, JSON.stringify(held.rows));
  assert.ok(held.rows.some((x) => x.rule === "ci_overlap_clear" && x.x_slot_skipped === 1), JSON.stringify(held.rows));
  assert.equal(ciOv(1, { MAYNAE_SLOT_DIR: freshDir("ciov-noslot") }, ci).rc, 3);   // 札が無い / no ticket
  assert.equal(ciOv(1, { MAYNAE_SLOT_DIR: slots }, "mutation-run-test.txt").rc, 3);   // CI でない印 / not a CI mark
});

test("ci_local: 走行の置き場の片づけは runs/ を本物へ写し、選び方ごとの上限で古い記録を消し、置き場を消す（2026-12-15、査読 F2・F5）", () => {
  const rs = freshDir("finish-rs"), real = freshDir("finish-real");
  mkdirSync(join(rs, "state", "runs", "generic", "k"), { recursive: true });
  writeFileSync(join(rs, "state", "runs", "generic", "k", "20991231T000000Z-new-1.json"), "{}");
  mkdirSync(join(real, "runs", "generic", "k"), { recursive: true });
  //   上限（k は 100）ちょうどの既存の記録。写した 1 本で 101 本になり、最古の 1 本が消える / exactly the cap before the copy
  for (let i = 0; i < 100; i++) writeFileSync(join(real, "runs", "generic", "k", `2026010${i < 10 ? "1" : "2"}T${String(i).padStart(6, "0")}Z-old-${i}.json`), "{}");
  assert.equal(CI.finishRunState(rs, real), "");
  const left = readdirSync(join(real, "runs", "generic", "k")).sort();
  assert.equal(left.length, 100);
  assert.ok(left.includes("20991231T000000Z-new-1.json"));
  assert.ok(!left.includes("20260101T000000Z-old-0.json"));
  assert.ok(!existsSync(rs));
});

test("ci_local: 死んだ pid の走行の置き場だけ掃く（生きた pid・別の名前は残す。査読 F3）", () => {
  const d = freshDir("sweep");
  for (const n of ["ci-state-999999999-aaa", `ci-state-${process.pid}-bbb`, "ci-state-xyz", "other-1-ccc"]) mkdirSync(join(d, n));
  assert.equal(CI.sweepRunStates(d), 1);
  assert.deepEqual(readdirSync(d).sort(), [`ci-state-${process.pid}-bbb`, "ci-state-xyz", "other-1-ccc"].sort());
  assert.ok(CODE.includes("mkdtempSync(pyJoin(tmpdir(), `${RUN_STATE_PREFIX}${process.pid}-`))"));
  //   合図の受け手は札を取る前に付ける / the signal handlers come before the ticket
  assert.ok(CODE.indexOf("process.on(sig, onSig)") < CODE.indexOf("await takeSlot()"));
});

test("ci_local: 枠の札はこの機械の物だけ数える（別の機械の札は、pid が重なっても飛ばさない。査読 F4）", async () => {
  const slots = freshDir("slotpids");
  writeFileSync(join(slots, "1-1.json"), JSON.stringify({ pid: 1, host: hostname(), name: "here", weight: 1, made: Date.now(), cwd: "/" }));
  writeFileSync(join(slots, "2-2.json"), JSON.stringify({ pid: 424242, host: "other-host.invalid", name: "there", weight: 1, made: 2, cwd: "/" }));
  process.env.MAYNAE_SLOT_DIR = slots;
  try {
    assert.deepEqual([...await CI.slotPids()].sort(), ["1"]);
  } finally { delete process.env.MAYNAE_SLOT_DIR; }
});

test("ci_local: **段には走行ごとの状態の置き場を渡す**（走行の外では何も足さない）", () => {
  assert.deepEqual(CI.runStateEnv(), {});
  assert.ok(CODE.includes("runIn(cmd, { ...runStateEnv(), ...(env || {}), TMPDIR: tmp + sep }"));
  //   控えは状態の置き場の外（中に置くと隔離の検査が「貫通」と読む。12-15 の CI で 2 回赤）/ the compile cache is outside the state folder
  assert.ok(CODE.includes('MAYNAE_STATE_DIR: pyJoin(RUN_STATE, "state")') && CODE.includes('NODE_COMPILE_CACHE: pyJoin(RUN_STATE, "node-compile-cache")'));
  const take = CODE.indexOf("await takeSlot()"), ov = CODE.indexOf("const ov = await overlapGuard(ROOT)"), made = CODE.indexOf('RUN_STATE = mkdtempSync(');
  assert.ok(take > 0 && take < ov && ov < made, `${take} ${ov} ${made}`);
});

test("ci_local: **番人は段が1つも走る前・同じ過程の中に在る**・**自分の印を、他の印を見る前に立てる**（本文の順）", () => {
  const ov = CODE.indexOf("const ov = await overlapGuard(ROOT)"), steps = CODE.indexOf("const steps: Step[] = []");
  assert.ok(ov > 0 && ov < steps, `${ov} ${steps}`);
  const own = CODE.indexOf("const own = ownMarkStart(root, st)"), pick = CODE.indexOf("rg.mutationPick(root, process.pid, ");
  assert.ok(own > 0 && own < pick, `${own} ${pick}`);
});

test("ci_local: **自分の印の名は run-guard の glob に当たる**・**自分の印の名に PID が入る**（立てた印を run-guard が実際に見る）", async () => {
  const d = freshDir("own-mark");
  const p = CI.ownMarkStart(TINY, d);
  try {
    assert.ok(p !== null);
    assert.ok(new RegExp(`^mutation-run-ci-[0-9a-f]{12}-${process.pid}\\.txt$`, "u").test(p!.split("/").pop()!), p!);
    assert.equal(readFileSync(p!, "utf-8"), `${TINY}\n${process.pid}\n`);
    const rgSrc = readFileSync(join(PLUGIN, "hooks", "run-guard.mts"), "utf-8");
    const g = /MUT_GLOB = join\(STATE, "([^"]+)"\)/u.exec(rgSrc);
    assert.ok(g, "run-guard の MUT_GLOB が読めない");
    const rg = await import(pathToFileURL(join(PLUGIN, "hooks", "run-guard.mts")).href);
    //   Another process looking (skipPid ≠ ours) sees our mark; we ourselves do not / 他の過程からは見え、自分からは見えない
    const seen = rg.mutationPick(TINY, 999999, join(d, g![1]));
    assert.ok(seen && seen[2] === String(process.pid), JSON.stringify(seen));
    assert.equal(rg.mutationPick(TINY, process.pid, join(d, g![1])), null);
  } finally { CI.ownMarkEnd(p); }
  assert.deepEqual(readdirSync(d), []);
});

// ======== The declaration's names / 宣言の名前 ========

test("**宣言の名前**: 走らせ役は maynae.json だけの木も読み、ratchet.json と両方ある木では落ちる", () => {
  const d = freshDir("cfgname");
  put(join(d, "maynae.json"), '{"ci": {"stages": [{"name": "x", "kind": "no_pycache"}]}}\n');
  assert.equal(CI.findRoot(d), d);
  assert.equal(CI.findRoot(join(d)), d);
  assert.equal(CI.loadDecl(d).ci.stages[0].name, "x");
  put(join(d, "ratchet.json"), '{"ci": {"stages": [{"name": "y", "kind": "no_pycache"}]}}\n');
  assert.throws(() => CI.loadDecl(d), (e: Error) => e instanceof CI.SystemExit && e.message.includes("両方"));
  assert.deepEqual([...CI.CONFIG_NAMES], ["maynae.json", "ratchet.json"]);
});

//   The stages may sit under "ci_local" (2026-12-20, the owner's decision): push-guard (maynae's code) asks for this runner's stamp only where
//   the settings have "ci". Moved here from test_ci_declaration.ts, which the mutation runner's bundle does not run (no TS row) /
//   段は "ci_local" に置いてもよい（2026-12-20、オーナーの決め）: push-guard（maynae のコード）は設定に "ci" が在る所でだけ印を求める。
//   変異の走らせ役の束が走らせない test_ci_declaration.ts（台本の表に行が無い）からここへ移した
test("**段を \"ci_local\" に置いた木: 走らせ役は段を読み、\"ci\" と両方あれば落ちる**（2026-12-20）", () => {
  const d = freshDir("cilocal");
  put(join(d, "ratchet.json"), '{"ci_local": {"stages": [{"name": "下見", "kind": "no_pycache"}]}}\n');
  assert.equal(CI.loadDecl(d).ci.stages[0].name, "下見");
  const both = freshDir("cilocal-both");
  put(join(both, "ratchet.json"), JSON.stringify({ ci: { stages: [{ name: "x", kind: "no_pycache" }] }, ci_local: { stages: [{ name: "y", kind: "no_pycache" }] } }));
  assert.throws(() => CI.loadDecl(both), (e: Error) => e instanceof CI.SystemExit && e.message.includes("ci と ci_local が両方ある"));
});

test("**vicara の宣言は段を \"ci\" でなく \"ci_local\" に置く**（push-guard は手元の CI の印を求めず、走らせ役は同じ段を走らせる。2026-12-20）", () => {
  const dj = JSON.parse(readFileSync(join(REPO, "ratchet.json"), "utf-8"));
  assert.ok(!Object.hasOwn(dj, "ci") && Array.isArray(dj.ci_local?.stages) && dj.ci_local.stages.length > 0,
    `ci=${Object.hasOwn(dj, "ci")} ／ ci_local の段=${dj.ci_local?.stages?.length}`);
});

test("宣言の contract が命令の形でなければ落ちる（空や壊れた形を「走らせない」と読まない）。命令の形なら通す", () => {
  const decl = (c: string): string => `{"ci": {"stages": [{"name": "試験", "kind": "tests", "contract": ${c}}]}}`;
  for (const c of ["[]", '["node"]', '"node x.mts"', "null", '["node", 3]', '["node", ""]']) {
    const d = freshDir("decl");
    put(join(d, "ratchet.json"), decl(c));
    assert.throws(() => CI.loadDecl(d), (e: Error) => e instanceof CI.SystemExit && e.message.includes("段 試験 の contract が命令の形でない"), c);
  }
  const d = freshDir("decl");
  put(join(d, "ratchet.json"), decl('["node", "x.mts"]'));
  assert.deepEqual(CI.loadDecl(d).ci.stages[0].contract, ["node", "x.mts"]);
});

test("宣言の形が違えば落ちる（推測で補わない）: 段が無い・name が無い・cmd も kind も無い", () => {
  const cases: [string, string][] = [
    ['{"ci": {}}', "ci.stages が無い"],
    ['{"ci": {"stages": [{"kind": "tests"}]}}', "段に name が無い"],
    ['{"ci": {"stages": [{"name": "z"}]}}', "段 z に cmd も kind も無い"],
  ];
  for (const [text, want] of cases) {
    const d = freshDir("decl");
    put(join(d, "ratchet.json"), text);
    assert.throws(() => CI.loadDecl(d), (e: Error) => e instanceof CI.SystemExit && e.message.includes(want), text);
  }
});

// ======== The key / 鍵 ========

function ciKey(cwd: string, want: string | undefined): { rc: number; out: string; err: string } {
  const r = spawnSync(process.execPath, [SRC, "--key"], { cwd, encoding: "utf-8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"],
    env: childEnv({ MAYNAE_CI_ROOT: want, MAYNAE_STATE_DIR: freshDir("key-st") }) });
  return { rc: r.status ?? -1, out: r.stdout, err: r.stderr };
}

test("--key: 頼まれた木と使う木が違えば答えない（無い道・file・宣言の無い木）・下の folder は木の鍵・どの木の鍵かを stderr で言う", () => {
  const key = CI.contentKey(TINY);
  const sub = ciKey(BASE, join(TINY, "plugins"));
  assert.equal(sub.rc, 0, sub.out + sub.err);
  assert.equal(sub.out, key + "\n");
  assert.equal(sub.err, `[ci_local] 鍵はこの木の中身です: ${TINY}\n`);
  const none = ciKey(BASE, join(BASE, "no-such"));
  assert.equal(none.rc, 1); assert.ok(none.out.startsWith("その道は木でない: "), none.out);
  const file = ciKey(BASE, join(TINY, "stage.mjs"));
  assert.equal(file.rc, 1); assert.ok(file.out.startsWith("その道は木でない: "), file.out);
  const bare = freshDir("bare");
  const other = ciKey(BASE, bare);
  assert.equal(other.rc, 1); assert.ok(other.out.startsWith("別の木を指している: "), other.out);
  //   No env: the cwd decides, never the tool's own tree / 環境変数が無ければ cwd で決め、器自身の木へ黙って落ちない
  const noenv = ciKey(bare, undefined);
  assert.equal(noenv.rc, 1, noenv.out); assert.ok(noenv.out.startsWith("別の木を指している: "), noenv.out);
});

test("**印は中身で照合する**（コミットしてもしなくても同じ中身なら同じ印。中身が変われば変わる）", () => {
  const d = join(freshDir("keyrepo"), "r");
  git(BASE, "init", "-q", d);
  put(join(d, "a.txt"), "1\n");
  git(d, "add", "-A");
  git(d, "commit", "-q", "-m", "x");
  const k1 = CI.contentKey(d);
  put(join(d, "a.txt"), "2\n");
  const k2 = CI.contentKey(d);
  git(d, "commit", "-q", "-am", "y");
  const k3 = CI.contentKey(d);
  assert.match(k1 ?? "", /^[0-9a-f]{64}$/u);
  assert.notEqual(k1, k2);
  assert.equal(k2, k3);
  assert.match(SRC_TEXT, /from "\.\.\/\.\.\/\.\.\/packages\/core\/src\/content-key\.ts"/u);   // **5 本目を作らない** / no fifth copy
});

// ======== The mirror of CI / CI の写し ========

test("**CI の写しが手元にある**・**CI の段の宣言が repo 直下に在る**・**`preflight.mts` と別物だと、器自身に書いてある**", () => {
  assert.ok(existsSync(SRC));
  assert.ok(existsSync(join(REPO, "ratchet.json")) || existsSync(join(REPO, "maynae.json")));
  assert.ok(SRC_TEXT.includes("preflight.mts") && SRC_TEXT.includes("別物"));
});

test("**CI の段が写しにも在る**（--check-invocations・--self-check・check_platforms.mts・__pycache__・MAYNAE_MUT_SINCE）", () => {
  //   The step itself on both sides, not the word: comments of both files held the words too (2026-12-25) /
  //   字でなく、両方の段そのものを見る。字は両方の註にも在り、段を消しても緑だった（2026-12-25）
  const wf = readFileSync(join(REPO, ".github", "workflows", "check-skills.yml"), "utf-8").split("\n").filter((l) => !/^\s*#/u.test(l)).join("\n");
  const dj = JSON.parse(readFileSync(existsSync(join(REPO, "maynae.json")) ? join(REPO, "maynae.json") : join(REPO, "ratchet.json"), "utf-8"));
  const decl = (dj.ci ?? dj.ci_local) as { stages: { cmd?: string[]; kind?: string }[]; fast_env?: Record<string, string> };
  const runs = (w: string): boolean => decl.stages.some((s) => (s.cmd ?? []).some((c) => c === w || c.endsWith(`/${w}`)));
  assert.deepEqual({
    "--check-invocations": [/^\s+--check-invocations \S/mu.test(wf), runs("--check-invocations")],
    "--self-check": [/^\s+node \S+check_skill\.mts --self-check$/mu.test(wf), runs("--self-check")],
    "check_platforms.mts": [/^\s+node \S+check_platforms\.mts$/mu.test(wf), runs("check_platforms.mts")],
    "__pycache__": [/find \. -name '__pycache__'/u.test(wf), decl.stages.some((s) => s.kind === "no_pycache")],
    "MAYNAE_MUT_SINCE": [/^\s+MAYNAE_MUT_SINCE: \S/mu.test(wf), Boolean(decl.fast_env?.MAYNAE_MUT_SINCE)],
  }, { "--check-invocations": [true, true], "--self-check": [true, true], "check_platforms.mts": [true, true], "__pycache__": [true, true], "MAYNAE_MUT_SINCE": [true, true] });
});

test("**本物の宣言と workflow が、契約試験の束ね役を名指しで走らせている**（宣言の contract は実在する file・workflow は同じ命令に `|| fail=1`）", () => {
  //   The bundler run_contract.mts is not a test_* file, so no loop finds it by name: these two lines are the only way it runs on its
  //   own (2026-11-13, P4 stage 3-6: removing either, or `|| true`, stayed green) / 束ね役は test_* の名前でないので、どの輪も名前では
  //   拾わない。単独で走るのは、この名指しの 2 行だけ（どちらを外しても、`|| true` に替えても緑のままだった）
  const declP = existsSync(join(REPO, "maynae.json")) ? join(REPO, "maynae.json") : join(REPO, "ratchet.json");
  const dj = JSON.parse(readFileSync(declP, "utf-8"));   // the stages sit under ci_local since 2026-12-20 / 2026-12-20 から段は ci_local の下
  const stages = (dj.ci ?? dj.ci_local).stages as { name?: string; kind?: string; contract?: unknown }[];
  const tests = stages.filter((s) => s.kind === "tests");
  assert.equal(tests.length, 1, JSON.stringify(tests.map((s) => s.name)));
  const c = tests[0].contract;
  assert.ok(Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === "string") && c[0] === "node",
    `段「${tests[0].name}」の contract: ${JSON.stringify(c)}`);
  const [cmd, path] = c as string[];
  assert.ok(existsSync(join(REPO, path)), `contract が名指す file が無い: ${path}`);
  //   The workflow: the same command as a line of its own, and its failure reaches `fail` / workflow: 同じ命令が 1 行で在り、落ちたら fail に届く
  const wf = readFileSync(join(REPO, ".github", "workflows", "check-skills.yml"), "utf-8").split("\n").map((l) => l.trim());
  const runs = wf.filter((l) => !l.startsWith("#") && !l.startsWith("echo ") && l.includes(path));
  //   Its output is also kept for ledger-fit.ts; test_ledger_fit.ts holds the pipefail / 出力は ledger-fit.ts にも渡す。pipefail は test_ledger_fit.ts が見る
  assert.deepEqual(runs, [`${cmd} ${path} | tee "$RUNNER_TEMP/contract.txt" || fail=1`]);
});

// ======== push-guard copies the installed version from the stamp / push-guard は印の配布物の版を写す ========

test("**印を読んだ段は、必ず配布物の版と、その不明の理由を写す**（段の名前を書かずに縛る）", () => {
  const src = readFileSync(join(PLUGIN, "vendor", "maynae", "hooks", "push-guard.mts"), "utf-8");   // maynae's file since 2026-12-04 / 2026-12-04 から maynae の file
  const recs: [number, string][] = [];
  for (const m of src.matchAll(/\brecord\(d, /gu)) {
    let dep = 0, i = m.index! + "record".length;
    for (; i < src.length; i++) {
      dep += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0;
      if (dep === 0) break;
    }
    recs.push([src.slice(0, m.index!).split("\n").length, src.slice(m.index!, i + 1)]);
  }
  //   A key as an object key, quotes and colon included ("配布_不明": does not contain "配布":) / 鍵は引用符と : ごと
  const reads = recs.filter(([, b]) => b.includes("pyGet(st, ") && !b.includes("st === null")).map(([n]) => n);
  const hasV = recs.filter(([, b]) => b.includes('"配布":')).map(([n]) => n);
  const hasW = recs.filter(([, b]) => b.includes('"配布_不明":')).map(([n]) => n);
  assert.ok(reads.length > 0, "印を読む段が 0");
  assert.deepEqual(reads, hasV);
  assert.deepEqual(reads, hasW);
});

// ======== The arguments / 引数 ========

test("引数: 誤りは 2・選択肢は一意な頭だけでよい・--jobs は整数", () => {
  assert.throws(() => CI.parseArgs(["--jobs", "x"]), CI.ArgError);
  assert.throws(() => CI.parseArgs(["--bogus"]), CI.ArgError);
  assert.throws(() => CI.parseArgs(["--j"]), CI.ArgError);   // --jobs / --json
  assert.equal(CI.parseArgs(["--k"]).key, true);
  assert.equal(CI.parseArgs(["--jobs=5"]).jobs, 5);
  assert.equal(CI.parseArgs(["--check"]).check_overlap, true);
  const r = spawnSync(process.execPath, [SRC, "--bogus"], { encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], env: childEnv({ MAYNAE_CI_ROOT: TINY }) });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /error: unrecognized arguments: --bogus/u);
});

// 2026-11-17 の改名の後 1 版だけ受けた旧い名前（`ratchet@`・plugins/ratchet）は、0.65.41 で外した。戻っていないことを見る
test("**改名の受け口を外した後: 有効の印 `ratchet@` の写しは選ばない**", () => {
  //   並びは vicara が先: 受け口が戻れば ratchet@ の印で /old を選ぶので、1 本目で見分けられる（査読の指摘）
  const mk = { vicara: { installLocation: "/new" }, ratchet: { installLocation: "/old" } };
  const has = (): boolean => true;
  assert.equal(CI.pickInstall(mk, { "ratchet@ratchet": true }, has), "/new");   // vicara@ の印が無い → 印が読めないときの先頭から（前からの決まり）
  assert.equal(CI.pickInstall(mk, { "ratchet@ratchet": true, "vicara@vicara": false }, has), null);
  assert.equal(CI.pickInstall(mk, { "ratchet@ratchet": true, "vicara@vicara": true }, has), "/new");
});

test("**改名の受け口を外した後: 写しの門の folder は plugins/vicara だけ**（plugins/ratchet しか無くても見ない）", () => {
  const d = mkdtempSync(join(tmpdir(), "hooksdir-"));
  try {
    mkdirSync(join(d, "plugins", "ratchet", "hooks"), { recursive: true });
    assert.equal(CI.hooksDir(d), join(d, "plugins", "vicara", "hooks"));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

//   **Each of the four loops counts its own failure** (2026-11-29, TODO 段3-6 の査読 3): the tiny repo's contract run, .py test, TS test
//   and mutation stage passed every time, so deleting any `if (!good) ng++;` stayed green. Here all four fail, one stage passes
//   ("一つ目") and one always fails ("落ちる段"), so the count is 5 of 7 only if every loop counts /
//   **4 つの輪がそれぞれ落ちを数える**: 見本の束ね役・.py・TS・変異の段は必ず通っていたので、`if (!good) ng++;` を消しても緑だった。
//   ここでは 4 つを落とし、「落ちる段」と合わせて 7 段中 5 段が落ちたと数えるのは、どの輪も数えたときだけ
test("main: **束ね役・.py の試験・TS の試験・変異の段のどれが落ちても、落ちた段に数え、rc 1 で終わる**（4 か所それぞれ）", async () => {
  const f0 = process.env.CI_T_FAIL;
  process.env.CI_T_FAIL = "contract,py,ts,mut";
  try {
    const r = await runMain(["--json"], INST_SAME);
    assert.equal(r.rc, 1, r.text);
    for (const re of [/^ {2}\*\*✗\*\* plugins\/vicara\/tests\/run_contract\.mts +rc=1 /u, /^ {2}\*\*✗\*\* plugins\/vicara\/tests\/test_small\.py +rc=1 /u,
      /^ {2}\*\*✗\*\* plugins\/vicara\/tests\/test_small\.ts +rc=1 /u, /^ {2}\*\*✗\*\* 変異試験 +rc=1 /u]) {
      assert.ok(r.lines.some((l) => re.test(l)), re.source + "\n" + r.text);
    }
    assert.ok(r.text.includes("\n  **7段 / 落ちた 5段**") || r.lines.includes("\n  **7段 / 落ちた 5段**"), r.text);
    assert.equal(readStamp()["落ちた"], 5);
  } finally {
    if (f0 === undefined) delete process.env.CI_T_FAIL; else process.env.CI_T_FAIL = f0;
  }
});

test("眠りの時刻: kern.sleeptime の sec を読む・読めない所は null・始めより前の眠りは数えない", () => {
  const at = (n: number) => () => `{ sec = ${n}, usec = 713046 } Mon Dec 14 13:00:07 2026`;
  assert.equal(CI.lastSleepSec(at(1797220807)), 1797220807);
  assert.equal(CI.lastSleepSec(() => null), null);
  assert.equal(CI.lastSleepSec(() => "unknown oid"), null);
  assert.equal(CI.sleptSince(1797220800, at(1797220807)), 1797220807);
  assert.equal(CI.sleptSince(1797220808, at(1797220807)), null);
  assert.equal(CI.sleptSince(0, () => null), null);
});

test("main: **走行中に眠った回は「走行中に眠らない」の段が 1 つ増えて落ち、印は ok: false**（作り物の repo にはいつも落ちる段が 1 つある）", async () => {
  const r0 = CI.sleepProbe.read;
  try {
    CI.sleepProbe.read = () => "{ sec = 1000, usec = 0 } Thu Jan  1 09:16:40 1970";
    const g = await runMain([], INST_SAME);
    assert.ok(!g.text.includes("走行中に眠らない"), g.text);
    const base = readStamp()["落ちた"] as number;
    CI.sleepProbe.read = () => `{ sec = ${Math.floor(Date.now() / 1000) + 5}, usec = 0 } later`;
    const r = await runMain([], INST_SAME);
    assert.equal(r.rc, 1, r.text);
    assert.ok(r.lines.some((l) => /^ {2}\*\*✗\*\* 走行中に眠らない +.*に機械が眠った/u.test(l)), r.text);
    const st = readStamp();
    assert.equal(st.ok, false);
    assert.equal(st["落ちた"], base + 1);
  } finally {
    CI.sleepProbe.read = r0;
  }
});

test("main: **段を走らせる前に、眠らせない仕掛けを起こす**（caffeinate -w で自分と一緒に終わる）", () => {
  const i = CODE.indexOf("keepAwake();"), j = CODE.indexOf("decl.ci.fast_env");
  assert.ok(i > 0 && j > i, "keepAwake は段より前");
  assert.match(CODE, /spawn\("caffeinate", \["-i", "-s", "-w", String\(process\.pid\)\]/u);
});

test("machine: **Mac の外では iostat を呼ばない**（Linux の `iostat -d -c 1` は止まらず、毎回 15 秒待った）", () => {
  const d = Object.getOwnPropertyDescriptor(process, "platform")!;
  try {
    Object.defineProperty(process, "platform", { value: "linux" });
    const t0 = Date.now();
    const m = CI.machine();
    assert.ok(!("disk_tps" in m), JSON.stringify(m));
    assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
  } finally {
    Object.defineProperty(process, "platform", d);
  }
});
