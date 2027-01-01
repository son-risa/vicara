// The status line entry of vicara (packages/core/bin/usage-line.ts): it runs maynae's measuring part as it is, with vicara's state directory.
// vicara の status line の入口（packages/core/bin/usage-line.ts）: maynae の測る部分を、vicara の状態の置き場で、そのまま走らせる。
//   What is measured and how is tested in maynae (tests/test_usage_line.ts) / 何をどう測るかの試験は maynae に在る（tests/test_usage_line.ts）
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "usage-line.ts");
const RESETS = Math.round(Date.now() / 1000) + 3 * 86400;
const input = (cost: number, pct = 70) => JSON.stringify({
  session_id: "T-state", cost: { total_cost_usd: cost }, rate_limits: { seven_day: { used_percentage: pct, resets_at: RESETS } } });

const inTemp = (f: (st: string) => void): void => {
  const st = mkdtempSync(join(tmpdir(), "status-line-"));
  try { f(st); } finally { rmSync(st, { recursive: true, force: true }); }
};
/** No MAYNAE_STATE_DIR: the state goes under st / 置き場の変数なし。状態は st の下 */
const bare = (st: string): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...process.env, MAYNAE_LANG: "ja", HOME: st, XDG_STATE_HOME: st, MAYNAE_GUARD_LOG: join(st, "guard.jsonl") };
  delete env.MAYNAE_STATE_DIR;
  delete env.MAYNAE_USAGE_NOW;
  return env;
};
const run = (env: NodeJS.ProcessEnv, body: string, bin = BIN) => spawnSync(process.execPath, [bin], { input: body, encoding: "utf8", env });
const ago = (ms: number): string => new Date(Date.now() - ms).toISOString();

test("状態行の入口は maynae の測る部分で 1 行を出し、行と最新の値を vicara の置き場に残す", () => inTemp((st) => {
  const env = bare(st);
  const a = run({ ...env, MAYNAE_USAGE_NOW: ago(120_000) }, input(1));
  assert.deepEqual([a.status, a.stdout], [0, "7日 70%\n"]);
  run({ ...env, MAYNAE_USAGE_NOW: ago(60_000) }, input(2, 71));
  const dir = join(st, "ratchet", "usage");
  assert.equal(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")).seven, 71);
  const rows = readdirSync(dir).filter((n) => n.startsWith("rate-")).flatMap((n) => readFileSync(join(dir, n), "utf8").trim().split("\n"));
  assert.equal(rows.length, 2);
  //   The rows are kept in one place only / 行を残すのは 1 か所だけ
  assert.deepEqual(readdirSync(join(st, "maynae", "usage")), ["latest.json"]);
}));

test("状態行の入口は、置き場の変数が在ればそこだけに残す", () => inTemp((st) => {
  const env = { ...bare(st), MAYNAE_STATE_DIR: join(st, "mine") };
  run({ ...env, MAYNAE_USAGE_NOW: ago(120_000) }, input(1));
  run({ ...env, MAYNAE_USAGE_NOW: ago(60_000) }, input(2));
  assert.ok(existsSync(join(st, "mine", "usage", "latest.json")));
  assert.deepEqual(readdirSync(st), ["mine"]);
}));

test("入口: 置き場の変数が無くても、状態行の値が maynae の門 usage-note の知らせに届く", () => inTemp((st) => {
  const env = bare(st);
  for (const [cost, ms] of [[1, 120_000], [2, 60_000]]) run({ ...env, MAYNAE_USAGE_NOW: ago(ms) }, input(cost));
  const entry = join(dirname(BIN), "..", "..", "..", "plugins", "vicara", "hooks", "dispatch.mts");
  const r = spawnSync(process.execPath, [entry], {
    input: JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "T-state", cwd: st, prompt: "こんにちは" }), encoding: "utf8", env, cwd: st });
  assert.match(r.stdout, /70%/u);
}));

test("状態行の入口は決して落ちない（測る部分が無い木・壊れた入力・書けない置き場でも 1 行を出して 0 で終わる）", () => inTemp((st) => {
  const bin = join(st, "tree", "packages", "core", "bin", "usage-line.ts");
  mkdirSync(dirname(bin), { recursive: true });
  copyFileSync(BIN, bin);
  const gone = run(bare(st), input(1), bin);
  assert.deepEqual([gone.status, gone.stdout], [0, "usage ―\n"]);
  const broken = run(bare(st), "{not json");
  assert.deepEqual([broken.status, broken.stdout], [0, "使用率 ―\n"]);
  const shut = run({ ...bare(st), XDG_STATE_HOME: "/dev/null/x" }, input(1));
  assert.deepEqual([shut.status, shut.stdout], [0, "7日 70%\n"]);
  //   The value is kept but the copy cannot be put / 値は残せたが、写しを置けない
  writeFileSync(join(st, "maynae"), "");
  for (const [cost, ms] of [[1, 120_000], [2, 60_000]]) {
    const r = run({ ...bare(st), MAYNAE_USAGE_NOW: ago(ms) }, input(cost));
    assert.deepEqual([r.status, r.stdout], [0, "7日 70%\n"]);
  }
  assert.ok(existsSync(join(st, "ratchet", "usage", "latest.json")));
}));
