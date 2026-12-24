// Tests of scripts/precheck.mts: the short checks before the local CI / 手元 CI の前の短い検査をまとめて走らせる道具の試験
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOL = join(dirname(dirname(fileURLToPath(import.meta.url))), "scripts", "precheck.mts");
const red = (word: string): string => `console.log("not ok 1 - ${word}"); process.exitCode = 1;\n`;

/** A small repo with a declaration, a stage and tests; runs the tool there / 宣言・段・試験の在る小さい木で道具を走らせる */
function go(files: Record<string, string>, stages: unknown[], secs: Record<string, number>, args: string[] = []): { rc: number | null; out: string } {
  const d = mkdtempSync(join(tmpdir(), "precheck-test-"));
  try {
    mkdirSync(join(d, "tests")); mkdirSync(join(d, "st"));
    for (const [n, body] of Object.entries(files)) writeFileSync(join(d, n), body);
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
