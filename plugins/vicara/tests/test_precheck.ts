// Tests of scripts/precheck.mts: the short checks before the local CI / 手元 CI の前の短い検査をまとめて走らせる道具の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TABLE } from "./run_contract.mts";

const TOOL = join(dirname(dirname(fileURLToPath(import.meta.url))), "scripts", "precheck.mts");
const REPO = join(dirname(TOOL), "..", "..", "..");
const red = (word: string): string => `console.log("not ok 1 - ${word}"); process.exitCode = 1;\n`;

/** A small repo with a declaration, a stage and tests; runs the tool there / 宣言・段・試験の在る小さい木で道具を走らせる */
function go(files: Record<string, string>, stages: unknown[], secs: Record<string, number>, args: string[] = []): { rc: number | null; out: string } {
  const d = mkdtempSync(join(tmpdir(), "precheck-test-"));
  try {
    mkdirSync(join(d, "tests")); mkdirSync(join(d, "st"));
    for (const [n, body] of Object.entries(files)) { mkdirSync(dirname(join(d, n)), { recursive: true }); writeFileSync(join(d, n), body); }
    writeFileSync(join(d, "ratchet.json"), JSON.stringify({ ci_local: { stages } }));
    writeFileSync(join(d, "st", "ci-local.json"), JSON.stringify({ "秒": secs }));
    const env: NodeJS.ProcessEnv = { ...process.env, MAYNAE_CI_ROOT: d, MAYNAE_STATE_DIR: join(d, "st"), GIT_AUTHOR_NAME: "someone", GIT_COMMITTER_NAME: "someone", XDG_STATE_HOME: join(d, "st") };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync("node", [TOOL, ...args], { cwd: d, env, encoding: "utf-8" });
    return { rc: r.status, out: r.stdout + r.stderr };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
const STAGES = [{ name: "短い段", cmd: ["node", "stage.js"] }, { name: "残してある試験", kind: "tests", contract: ["node", "bundle.js"] },
  { name: "変異試験", kind: "mutations" }, { name: "生成物", kind: "no_pycache" }];

test("precheck: 赤が 1 本出ても止まらず、段の赤も試験の赤も全部並べて rc 1", () => {
  const r = go({ "stage.js": red("stage-red"), "tests/test_a.js": red("a-red"), "tests/test_b.js": "", "tests/test_c.js": red("c-red") }, STAGES, {}, ["--jobs", "1"]);
  assert.equal(r.rc, 1, r.out);
  for (const w of ["stage-red", "a-red", "c-red"]) assert.ok(r.out.includes(w), `${w} が無い: ${r.out}`);
  assert.ok(r.out.includes("4 本中 1 本が緑、赤 3 本"), r.out);
});

test("precheck: req-tools を使う CI の段を、workflow の命令と版で走らせる。1 つが赤でも次を走らせ、読めなければ名指す", () => {
  const yml = (first: string): string => ["jobs:", "  test:", "    steps:", "      - name: other", "        run: |", "          echo OTHER", "",
    "      - name: one", "        if: x", first, '          echo "V=$REQ_TOOLS B=$GITHUB_BASE_REF" > "$RUNNER_TEMP/req-tools"', "          echo one-red", "          false", "          echo AFTER",
    "        env:", "          REQ_TOOLS: abc123", "", "      # a note / 註", "      - name: two", "        run: |", '          cat "$RUNNER_TEMP/req-tools"', "          echo two-ran", ""].join("\n");
  const at = ".github/workflows/check-skills.yml";
  const r = go({ "stage.js": "", [at]: yml("        run: |") }, STAGES, {});
  assert.equal(r.rc, 1, r.out);
  assert.ok(r.out.includes("CI の段 2 つ、REQ_TOOLS=abc123）（rc=1）"), r.out);
  //   The second step ran after the red one, and read what the first left / 赤の後も 2 つ目が走り、1 つ目が残した物を読んだ
  for (const w of ["one-red", "V=abc123 B=main", "two-ran"]) assert.ok(r.out.includes(w), `${w} が無い: ${r.out}`);
  for (const w of ["OTHER", "AFTER"]) assert.ok(!r.out.includes(w), `${w} が在る: ${r.out}`);
  //   No workflow, and steps in a form not read: no commands, a version that is not plain, one more step whose variable has no value, a second version /
  //   workflow が無い木と、読めない書き方の段: 命令が無い・版が素の字でない・値の無い変数を使う 3 つ目の段・段ごとに違う版
  const w = yml("        run: |"), third = (x: string): string => `${w}      - name: three\n        run: |\n          node $RUNNER_TEMP/req-tools/${x}\n`;
  for (const bad of [null, yml("        run: >"), w.replace("abc123", "abc123 # v1"), w.replace("abc123", "${{ env.V }}"), third("$NOPE"), `${third("x.ts")}        env:\n          REQ_TOOLS: def456\n`]) {
    const n = go({ "stage.js": "", ...(bad === null ? {} : { [at]: bad }) }, STAGES, {});
    assert.equal(n.rc, 0, n.out);
    assert.ok(/走らせていない物: [^\n]*req-tools を使う CI の段。workflow から読めなかった/u.test(n.out), n.out);
  }
  //   A step without quotes around the path is one of them too / 道に引用符の無い段も、その 1 つ
  assert.ok(go({ "stage.js": "", [at]: third("x.ts") }, STAGES, {}, ["--list"]).out.includes("CI の段 3 つ、"));
  //   The workflow of this repo is read: both steps, with a full version / この repo の workflow から、2 つの段と版が読める
  const real = spawnSync("node", [TOOL, "--list"], { env: { ...process.env, MAYNAE_CI_ROOT: REPO, NODE_TEST_CONTEXT: undefined }, encoding: "utf-8" });
  assert.match(real.stdout, /要件の表と追従（req-tools を使う CI の段 2 つ、REQ_TOOLS=[0-9a-f]{8}）/u, real.stderr);
});

test("precheck: 日本語の名の段が 2 つ赤でも、赤の全文は別々の file に残す", () => {
  const two = [{ name: "短い段", cmd: ["node", "stage.js"] }, { name: "長い段", cmd: ["node", "other.js"] }, STAGES[1]];
  const r = go({ "stage.js": red("stage-red"), "other.js": red("other-red") }, two, {});
  const logs = [...r.out.matchAll(/全文: (\S+)/gu)].map((m) => m[1]);
  assert.equal(logs.length, 2, r.out);
  assert.equal(new Set(logs).size, 2, r.out);
});

test("precheck: 前の記録で長かった試験は走らせず、走らせていない物として名指す", () => {
  const r = go({ "stage.js": "", "tests/test_long.js": red("long-red"), "tests/test_new.js": "" }, STAGES, { "tests/test_long.js": 301 });
  assert.equal(r.rc, 0, r.out);
  const last = r.out.split("\n").filter((x) => x.startsWith("走らせていない物")).join("");
  for (const w of ["tests/test_long.js", "変異試験", "契約試験の束ね", "生成物"]) assert.ok(last.includes(w), `${w} を名指していない: ${r.out}`);
  assert.ok(r.out.includes("2 本中 2 本が緑"), r.out);
});

test("precheck: 呼ぶ側の作者の変数と状態の置き場を、試験に渡さない", () => {
  const body = `if (process.env.GIT_AUTHOR_NAME || process.env.GIT_COMMITTER_NAME || [process.env.MAYNAE_STATE_DIR, process.env.XDG_STATE_HOME].some((x) => x.endsWith("/st"))) { console.log("not ok 1 - leaked"); process.exitCode = 1; }\n`;
  const r = go({ "stage.js": "", "tests/test_env.js": body }, STAGES, {});
  assert.equal(r.rc, 0, r.out);
  //   The run alone must not hide a leak of the first run / 単独の走らせ直しが、1 回目の漏れを隠さない
  assert.ok(!r.out.includes("並べたときだけ赤"), r.out);
});

test("precheck: 知らない引数と、正の整数でない値は rc 2 で、何も走らせない", () => {
  for (const a of [["--job", "2"], ["--jobs", "0"], ["--jobs"]]) {
    const r = go({ "stage.js": red("ran") }, STAGES, {}, a);
    assert.equal(r.rc, 2, `${a.join(" ")}: ${r.out}`);
    assert.ok(!r.out.includes("ran"), r.out);
  }
});

test("precheck: 並べたときだけの赤は、単独で走らせ直し、赤に数えずに名指す。単独でも赤なら赤のまま", () => {
  //   red the first time, green the second: the mark is left beside the test / 1 回目は赤、2 回目は緑。印を試験の隣に残す
  const once = `const fs = require("node:fs"); const m = __dirname + "/mark"; if (!fs.existsSync(m)) { fs.writeFileSync(m, ""); console.log("not ok 1 - first"); process.exitCode = 1; }\n`;
  const r = go({ "stage.js": "", "tests/test_once.js": once }, STAGES, {});
  assert.equal(r.rc, 0, r.out);
  assert.ok(/並べたときだけ赤[^\n]*tests\/test_once\.js/u.test(r.out) && r.out.includes("赤 0 本"), r.out);
  const r2 = go({ "stage.js": "", "tests/test_once.js": once, "tests/test_a.js": red("a-red") }, STAGES, {});
  assert.equal(r2.rc, 1, r2.out);
  assert.ok(r2.out.includes("赤 1 本") && r2.out.includes("a-red"), r2.out);
  //   Red only in a clean state place: the run alone gets a clean one too / まっさらな置き場でだけ赤。走らせ直しの置き場もまっさら
  const clean = `const fs = require("node:fs"); const m = process.env.MAYNAE_STATE_DIR + "/seen"; if (!fs.existsSync(m)) { fs.writeFileSync(m, ""); console.log("not ok 1 - clean-red"); process.exitCode = 1; }\n`;
  const r3 = go({ "stage.js": "", "tests/test_clean.js": clean }, STAGES, {});
  assert.equal(r3.rc, 1, r3.out);
});

const say = (...names: string[]): string => names.map((n) => `console.log("✔ ${n} (1ms)");`).join("\n") + "\n";
/** The files of a tree whose table and ledger are small, read with the real functions / 表と台帳だけが小さい木の file。読む関数は本物 */
function ledger(rows: unknown[], targets: string[], promises: unknown, binds: unknown): Record<string, string> {
  const real = (f: string): string => JSON.stringify(join(REPO, f));
  return {
    "plugins/vicara/tests/run_contract.mts": `export { rowNames, rowsFor, dupNames } from ${real("plugins/vicara/tests/run_contract.mts")};\nexport const TABLE = ${JSON.stringify(rows)};\nconst check = (..._: unknown[]): void => {};\ncheck(true, "機構", "**束ね役が自分で刷る検査**（1 件）");\n`,
    "packages/core/bin/ledger-fit.ts": `export { looseTests, readBinds } from ${real("packages/core/bin/ledger-fit.ts")};\n`,
    "plugins/vicara/tests/mutations.json": JSON.stringify(targets.map((t) => ({ expect_red: t }))),
    ".vicara/ledger/promises.json": JSON.stringify(promises), ".vicara/ledger/test_binds.json": JSON.stringify(binds),
    ".vicara/ledger/tests.json": JSON.stringify(Object.fromEntries(targets.map((t, i) => [`TST-${i}`, { name: t }]))),
    ".vicara/ledger/mutations.json": JSON.stringify(targets.map((_, i) => ({ expect_red: [`TST-${i}`] }))),
  };
}
//   ledger-fit knows the headings of the real table, so A borrows one / ledger-fit は本物の表の見出しを知っているので、A はその 1 つを借りる
const A = { files: ["tests/test_a.js"], umb: TABLE.find((r) => r.each)!.umb, each: "test_a.js" }, B = { files: ["tests/test_b.js"], umb: "**b の試験が通る**" },
  W = { files: ["tests/test_w.js"], umb: TABLE.filter((r) => r.each)[1].umb, each: "test_wiring.ts" };

test("precheck: 走った試験の名を的・約束・結びと照らし、合わない物を名指す。数えるだけで rc は 0 のまま", () => {
  const h = "TS の試験 test_a.js: ";
  const files = { "stage.js": "", "tests/test_a.js": say("one", "two", "**bold**", "free", "tied"), "tests/test_b.js": "", "tests/test_w.js": say("在らない旗: x → 通す") };
  const good = ledger([A, B, W], [h + "one", h + "**bold**", "**b の試験が通る**", "**束ね役が自分で刷る検査**"],
    { _why: "x", "PRM-1": { state: "active", check: h + "two" }, "PRM-2": { state: "retired", check: "gone" }, "PRM-3": { state: "active", check: h + "bold" } },
    { binds: { "PRM-1": [h + "tied"] }, apart: { why: [h + "free"] } });
  const ok = go({ ...files, ...good }, STAGES, {});
  assert.equal(ok.rc, 0, ok.out);
  assert.match(ok.out, /的の名 4 種、合わない物 0 件（OS で名が変わる試験は、約束への届きを見ていない）\n/u);
  const bad = go({ ...files, ...ledger([A, B], [h + "one", h + "bold", h + "t"],
    { "PRM-1": { state: "active", check: h + "gone" } }, { binds: { "PRM-1": [h + "nobody"] }, apart: {} }) }, STAGES, {});
  assert.equal(bad.rc, 0, bad.out);
  for (const w of [`mutations.json の expect_red: 0 本に当たる（1 本でない）: ${h}bold`, `mutations.json の expect_red: 2 本に当たる（1 本でない）: ${h}t`,
    `promises.json の PRM-1: 0 本に当たる（1 本でない）: ${h}gone`, `1 行）: ${h}free`, "test_binds.json: PRM-1: no such test ran"]) assert.ok(bad.out.includes(w), `${w} が無い: ${bad.out}`);
  //   A ledger that cannot be read is said, and does not turn the runs red / 読めない台帳は、そう言うだけで赤にしない
  const broken = go({ ...files, ...good, ".vicara/ledger/promises.json": "{" }, STAGES, {});
  assert.equal(broken.rc, 0, broken.out);
  assert.ok(broken.out.includes("照らしはできなかった"), broken.out);
  const none = go({ "stage.js": "" }, STAGES, {});
  assert.ok(none.rc === 0 && none.out.includes("照らしはしていない"), none.out);
});

test("precheck: 赤の file と走らせなかった file の名は照らさず、照らしていない数を言う", () => {
  const files = ledger([A, B], ["TS の試験 test_a.js: one", "**束ね役が自分で刷る検査**", "a の題の無い名"], { "PRM-1": { state: "active", check: "b の試験が通る" } }, { binds: { "PRM-1": ["x"] }, apart: {} });
  const r = go({ ...files, "stage.js": "", "tests/test_a.js": red("a-red"), "tests/test_b.js": "" }, STAGES, { "tests/test_b.js": 301 });
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /合わない物 1 件（[^）]+）（赤か走らせていない 2 行の試験は照らしていない）/u);
  //   No row can print this name, read or not / どの行も刷れない名は、読んでいなくても名指す
  assert.ok(r.out.includes("mutations.json の expect_red: 0 本に当たる（1 本でない）: a の題の無い名"), r.out);
  //   Red side by side after one name, green alone with two: the names come from the run alone / 並べた回は名を 1 つ刷って赤、単独では 2 つ刷って緑。名は単独の回から
  const once = `const fs = require("node:fs"); const m = __dirname + "/mark"; ${say("one")} if (!fs.existsSync(m)) { fs.writeFileSync(m, ""); process.exitCode = 1; } else { ${say("two")} }\n`;
  const h = "TS の試験 test_a.js: ";
  const r2 = go({ ...ledger([A], [h + "one", h + "two", "**束ね役が自分で刷る検査**"], {}, { binds: {}, apart: {} }), "stage.js": "", "tests/test_a.js": once }, STAGES, {});
  assert.ok(r2.out.includes("並べたときだけ赤") && /合わない物 0 件/u.test(r2.out), r2.out);
});
