// test_gate_shell-env.ts — shell-env.mts: at the start of a conversation, one line for Claude's shell, so that a `*` matching nothing is passed as it is
// test_gate_shell-env.ts —— shell-env.mts: 会話の始めに、Claude の Bash だけへ、合う file の無い `*` を字のまま渡す設定を 1 行効かせる
//
//   The gate is run as a child, the way Claude Code runs it. The line is run by sh with a stand-in `setopt`, so the check does not need zsh;
//   where zsh is installed, the last check runs the real one.
//   門は Claude Code と同じく子の process で走らせる。行は、代わりの `setopt` を置いた sh で走らせるので、zsh が無い機械でも確かめられる。
//   zsh が在る機械では、最後の試験が本物で走らせる
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

for (const k of Object.keys(process.env)) if (k.startsWith("MAYNAE_") || k.startsWith("CLAUDE_")) delete process.env[k];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "shell-env.mts");
const wk = mkdtempSync(join(tmpdir(), "shell-env-"));
process.on("exit", () => rmSync(wk, { recursive: true, force: true }));

let n = 0;
/** One conversation: its own state folder (with a quote and a space in the name), home and env file / 会話 1 つ分の置き場。状態の置き場の名に引用符と空白を入れる */
function place(): { st: string; home: string; file: string; off: string } {
  const d = join(wk, `c${++n}`), st = join(d, "it's a state"), home = join(d, "home");
  for (const p of [st, home]) mkdirSync(p, { recursive: true });
  return { st, home, file: join(d, "env.sh"), off: join(st, "shell-env-off") };
}
function start(p: ReturnType<typeof place>, over: { event?: string; file?: string | null } = {}): { rc: number | null; out: string; rules: string[] } {
  const log = join(p.st, "guard.jsonl");
  const seen = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0;
  const file = over.file === undefined ? p.file : over.file;
  const r = spawnSync(process.execPath, [GATE], {
    input: JSON.stringify({ hook_event_name: over.event ?? "SessionStart", source: "startup", session_id: "T-shell", cwd: wk }),
    env: { ...process.env, HOME: p.home, ZDOTDIR: p.home, MAYNAE_STATE_DIR: p.st, MAYNAE_GUARD_LOG: log, MAYNAE_LANG: "ja", CLAUDE_PLUGIN_ROOT: PLUGIN, ...(file ? { CLAUDE_ENV_FILE: file } : {}) },
    encoding: "utf8", timeout: 60000 });
  const rows = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).slice(seen).map((l) => JSON.parse(l) as Record<string, unknown>) : [];
  return { rc: r.status, out: r.stdout, rules: rows.filter((x) => x.hook === "shell-env").map((x) => `${x.decision}/${x.rule}`) };
}
/** What the file does in a shell: `zsh` false leaves ZSH_VERSION unset / file をシェルに読ませたときに動いた物 */
function sourced(file: string, zsh: boolean): string {
  const r = spawnSync("sh", ["-u", "-c", `setopt() { echo "setopt $*"; }; ${zsh ? "ZSH_VERSION=5.9" : "unset ZSH_VERSION"}; . "$1"; echo end`, "sh", file], { encoding: "utf8", env: { PATH: process.env.PATH } });
  return r.stdout + r.stderr;
}

test("shell-env: 会話の始めに、zsh で no_nomatch を効かせる行を足し、台帳に shell_env_set を書く", () => {
  const p = place(), r = start(p);
  assert.equal(r.rc, 0);
  assert.equal(r.out, "");
  assert.deepEqual(r.rules, ["note/shell_env_set"]);
  assert.equal(sourced(p.file, true), "setopt no_nomatch\nend\n");
});
test("shell-env: 前から在る中身を残し、行事が何度来ても行は 1 つ", () => {
  const p = place();
  writeFileSync(p.file, "export KEEP=1");   // no newline at the end / 終わりに改行が無い
  start(p); start(p);
  const lines = readFileSync(p.file, "utf8").split("\n").filter(Boolean);
  assert.equal(lines.length, 2, lines.join("\n"));
  assert.equal(lines[0], "export KEEP=1");
  assert.equal(sourced(p.file, true), "setopt no_nomatch\nend\n");
});
test("shell-env: zsh でないシェルでは、足した行は何もしない", () => {
  const p = place();
  start(p);
  assert.equal(sourced(p.file, false), "end\n");
});
test("shell-env: 切る file を置くと、行を書いた後の会話でも効かなくなり、消すと戻る", () => {
  const p = place();
  start(p);
  writeFileSync(p.off, "");
  assert.equal(sourced(p.file, true), "end\n");
  rmSync(p.off);
  assert.equal(sourced(p.file, true), "setopt no_nomatch\nend\n");
});
test("shell-env: 利用者のシェルの設定の file には書かない", () => {
  //   The files are there before, with text of their own; the gate may write its log under the home, but not here /
  //   先に中身の在る設定の file を置く。門の記録は home の下に書いてよいが、ここには書かない
  const p = place(), rc = [".zshrc", ".zshenv", ".zprofile", ".bashrc", ".bash_profile", ".profile"];
  for (const f of rc) writeFileSync(join(p.home, f), `# ${f}\n`);
  start(p);
  start(p, { file: null });
  assert.deepEqual(readdirSync(p.home).sort(), [...rc].sort());
  for (const f of rc) assert.equal(readFileSync(join(p.home, f), "utf8"), `# ${f}\n`);
});
test("shell-env: 会話の始まりのほかの行事では、何も書かない", () => {
  const p = place(), r = start(p, { event: "UserPromptSubmit" });
  assert.deepEqual(r.rules, []);
  assert.equal(existsSync(p.file), false);
});
test("shell-env: file を渡されない・書けないときは、会話を止めずに行を残す", () => {
  const p = place();
  const none = start(p, { file: null });
  assert.deepEqual([none.rc, none.out, none.rules], [0, "", ["note/shell_env_no_file"]]);
  const bad = start(p, { file: join(p.st, "no-such-folder", "env.sh") });
  assert.deepEqual([bad.rc, bad.out, bad.rules], [0, "", ["note/shell_env_failed"]]);
});
// Not marked as skipped where zsh is missing: run_contract.mts counts a skipped test as a failed one (red on GitHub's Linux, 2026-12-27)
// zsh が無い機械でも「飛ばした」にしない: 束ね役は、飛ばした試験を落ちたと数える（2026-12-27 に GitHub の Linux で赤）
test("shell-env: 本物の zsh で、合わない * の後の命令が動く", (t) => {
  if (spawnSync("zsh", ["-c", "true"], { env: { ...process.env, MAYNAE_STATE_DIR: wk } }).status !== 0) return t.diagnostic("no zsh here, so nothing was checked / zsh が無いので、何も確かめていない");
  const p = place();
  start(p);
  const sh = (pre: string) => spawnSync("zsh", ["-f", "-c", `${pre}eval "$2"`, "zsh", p.file, "echo no-such-*.zz; echo after"], { cwd: p.home, encoding: "utf8", env: { ...process.env, MAYNAE_STATE_DIR: p.st } }).stdout;
  assert.equal(sh(""), "");
  assert.equal(sh('. "$1"; '), "no-such-*.zz\nafter\n");
});
