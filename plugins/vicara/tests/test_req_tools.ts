// The mutation tools vicara runs come from req-tools, at the one version mutation.yml names (scripts/req_tools.mts) /
// vicara が走らせる変異試験の道具は req-tools の物で、版は mutation.yml が名指す 1 つ（scripts/req_tools.mts）
//
// No network and no real state folder: a small repo made here stands in for req-tools / 網も本物の置き場も使わない。ここで作る小さな repo が req-tools の代わり
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { part } from "../../../packages/core/src/mutation-parts.ts";
import { RUNNER, toolsDir, version } from "../scripts/req_tools.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = mkdtempSync(join(tmpdir(), "req-tools-"));
after(() => rmSync(BASE, { recursive: true, force: true }));
const git = (dir: string, ...a: string[]): string => {
  const r = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
};
/** A stand-in for req-tools with two commits: one that has the tool, and a later one / req-tools の代わり。道具の在る commit と、その後の commit */
const FROM = join(BASE, "from");
mkdirSync(join(FROM, dirname(RUNNER)), { recursive: true });
git(FROM, "init", "-q"); git(FROM, "config", "uploadpack.allowAnySHA1InWant", "true");
writeFileSync(join(FROM, "README.md"), "no tool yet\n"); git(FROM, "add", "."); git(FROM, "commit", "-qm", "0");
const WITHOUT = git(FROM, "rev-parse", "HEAD");
writeFileSync(join(FROM, RUNNER), "// first\n"); git(FROM, "add", "."); git(FROM, "commit", "-qm", "1");
const FIRST = git(FROM, "rev-parse", "HEAD");
writeFileSync(join(FROM, RUNNER), "// second\n"); git(FROM, "commit", "-qam", "2");
let n = 0;
/** A tree whose mutation.yml names this version / mutation.yml がこの版を名指す木 */
const tree = (line: string): string => {
  const d = join(BASE, `tree-${++n}`);
  mkdirSync(join(d, ".github", "workflows"), { recursive: true });
  writeFileSync(join(d, ".github", "workflows", "mutation.yml"), `name: x\nenv:\n${line}\njobs: {}\n`);
  return d;
};
const at = (sha: string): string => tree(`  REQ_TOOLS: ${sha}`);

test("req_tools: 道具は mutation.yml が名指す版で、新しい版が在ってもその版を取る", () => {
  const state = join(BASE, "s1"), dir = toolsDir(at(FIRST), FROM, state);
  assert.equal(dir, join(state, FIRST));
  assert.equal(readFileSync(join(dir, RUNNER), "utf-8"), "// first\n");
});
test("req_tools: 置いてある版は取り直さず、版が替われば別の folder に取る", () => {
  const state = join(BASE, "s2"), dir = toolsDir(at(FIRST), FROM, state);
  assert.equal(toolsDir(at(FIRST), join(BASE, "nowhere"), state), dir, "取り先が無くても、置いてある物を使う");
  assert.throws(() => toolsDir(at("b".repeat(40)), FROM, state), /could not be fetched/u, "前の版で済ませない");
});
test("req_tools: 取れない・道具が無い版なら投げ、作りかけの folder を残さない", () => {
  const state = join(BASE, "s3");
  assert.throws(() => toolsDir(at(FIRST), join(BASE, "nowhere"), state), /could not be fetched/u);
  assert.throws(() => toolsDir(at(WITHOUT), FROM, state), /has no/u);
  assert.deepEqual(readdirSync(state), []);
});
test("req_tools: 置いてある folder から道具だけが消えていれば、取り直して入れ替える", () => {
  const state = join(BASE, "s4"), dir = toolsDir(at(FIRST), FROM, state);
  rmSync(join(dir, RUNNER)); writeFileSync(join(dir, "left.txt"), "x");
  assert.equal(toolsDir(at(FIRST), FROM, state), dir);
  assert.deepEqual([existsSync(join(dir, RUNNER)), existsSync(join(dir, "left.txt")), readdirSync(state).length], [true, false, 1]);
});
test("req_tools: 変異試験の部品は、渡した木の mutation.yml が名指す版から読み、版が替われば替わった版の物を使う", () => {
  const xdg = join(BASE, "parts"), saved = process.env.XDG_STATE_HOME;
  const put = (sha: string, word: string): void => {
    const d = join(xdg, "vicara-req-tools", sha);
    mkdirSync(join(d, dirname(RUNNER)), { recursive: true }); mkdirSync(join(d, "mutation", "src"), { recursive: true });
    writeFileSync(join(d, RUNNER), ""); writeFileSync(join(d, "mutation", "src", "ledger.ts"), `export const mutKey = (m: unknown): string => "${word}";\n`);
  };
  put("c".repeat(40), "first"); put("d".repeat(40), "second");
  process.env.XDG_STATE_HOME = xdg;
  try {
    const t = at("c".repeat(40));
    assert.equal(part("ledger", t).mutKey({}), "first");
    assert.equal(part("ledger", at("d".repeat(40))).mutKey({}), "second");
    writeFileSync(join(t, ".github", "workflows", "mutation.yml"), `env:\n  REQ_TOOLS: ${"d".repeat(40)}\n`);
    assert.equal(part("ledger", t).mutKey({}), "second", "同じ木でも、版が替わったら読み直す");
  } finally { if (saved === undefined) delete process.env.XDG_STATE_HOME; else process.env.XDG_STATE_HOME = saved; }
});
test("req_tools: 版が 40 桁の commit で書かれていなければ投げる（枝の名や短い番号で済ませない）", () => {
  for (const line of ["  REQ_TOOLS: main", `  REQ_TOOLS: ${FIRST.slice(0, 12)}`, "  OTHER: x"]) assert.throws(() => version(tree(line)), /no commit of req-tools/u, line);
});
test("req_tools: この repo の mutation.yml から版を読め、命令として呼ぶと folder を刷る", () => {
  const root = join(HERE, "..", "..", ".."), sha = version(root), xdg = join(BASE, "xdg"), dir = join(xdg, "vicara-req-tools", sha);
  mkdirSync(join(dir, dirname(RUNNER)), { recursive: true }); writeFileSync(join(dir, RUNNER), "");
  const env = { ...process.env, XDG_STATE_HOME: xdg }; delete (env as NodeJS.ProcessEnv).NODE_TEST_CONTEXT;
  const r = spawnSync("node", [join(HERE, "..", "scripts", "req_tools.mts")], { encoding: "utf-8", env });
  assert.equal(r.stdout, `${dir}\n`, r.stderr); assert.ok(existsSync(join(r.stdout.trim(), RUNNER)));
});
