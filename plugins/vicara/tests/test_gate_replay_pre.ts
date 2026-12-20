// Tests of scripts/gate_replay_pre.mts, the before-a-tool gates replayed on the transcripts in two versions (2026-12-20).
// scripts/gate_replay_pre.mts（道具の前の門を会話の記録で 2 つの版に流し直して比べる器）の試験（2026-12-20）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { preCalls, preview, preWiring } from "../scripts/gate_replay_pre.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "..", "scripts", "gate_replay_pre.mts");
const T = (m: number) => `2026-12-1${1 + Math.floor(m / 60)}T10:${String(m % 60).padStart(2, "0")}:00.000Z`;
let mid = 0;
const call = (m: number, id: string, name: string, input: unknown, cwd = "/x") => JSON.stringify({ type: "assistant", timestamp: T(m), sessionId: "s1", cwd,
  message: { id: `msg${++mid}`, model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }] } });

//   A gate that exports main(): stops a Bash command holding any of WORDS / main() を export する門: WORDS のどれかを含む Bash を止める
const gateWithMain = (words: string[]) => `export function main(d) {
  const c = String((d.tool_input || {}).command || "");
  if (${JSON.stringify(words)}.some((w) => c.includes(w))) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "no" } }) + "\\n");
}
`;
//   A gate that exports nothing and reads its payload from workerData, as the entry starts it (promise-guard's form) /
//   何も export せず、入口が起こすときの workerData から入力を読む門（promise-guard の形）
const gateInWorker = (words: string[]) => `import { workerData, isMainThread } from "node:worker_threads";
if (!isMainThread && workerData && workerData.gate) {
  const d = JSON.parse(workerData.raw);
  const c = String((d.tool_input || {}).command || (d.tool_input || {}).file_path || "");
  if (${JSON.stringify(words)}.some((w) => c.includes(w))) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "no" } }) + "\\n");
}
`;
const registry = JSON.stringify({ PreToolUse: [
  { matcher: "Bash", script: "a-guard.mts", role: "判定" },
  { matcher: "Bash|Write", script: "b-guard.mts", role: "判定" },
] });

/** A git repo with the two fake gates committed (stopping `words`), and a work tree changed to `after` (uncommitted) /
 *  2 つの作りの門を commit した git の repo（words を止める）。作業木は after に変えたまま（commit しない） */
function repo(dir: string, words: string[], after: string[]): string {
  const r = join(dir, "repo"), hooks = join(r, "plugins", "vicara", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "registry.json"), registry);
  writeFileSync(join(hooks, "a-guard.mts"), gateWithMain(words));
  writeFileSync(join(hooks, "b-guard.mts"), gateInWorker(words));
  const g = (...a: string[]) => { const x = spawnSync("git", ["-C", r, ...a], { encoding: "utf8" }); assert.equal(x.status, 0, x.stderr); };
  g("init", "-q");
  g("add", "-A");
  g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "v1");
  writeFileSync(join(hooks, "a-guard.mts"), gateWithMain(after));
  writeFileSync(join(hooks, "b-guard.mts"), gateInWorker(after));
  return r;
}

function records(dir: string): string {
  const proj = join(dir, "projects", "p");
  mkdirSync(join(proj, "s1", "subagents"), { recursive: true });
  writeFileSync(join(proj, "s1.jsonl"), [
    call(0, "t1", "Bash", { command: "rm -rf build" }),
    call(1, "t2", "Bash", { command: "curl https://example.invalid" }),
    call(2, "t3", "Bash", { command: "ls" }),
    call(3, "t4", "Read", { file_path: "/x/rm" }),
  ].join("\n") + "\n");
  //   a subagent's call / 子の呼び出し
  writeFileSync(join(proj, "s1", "subagents", "agent-abc.jsonl"), call(60, "t5", "Write", { file_path: "/x/curl.txt", content: "x" }) + "\n");
  return join(dir, "projects");
}

/** extra comes first: an option given twice is read at its first place / extra を先に置く（2 度渡した引数は先のほうが効く） */
function replay(dir: string, r: string, extra: string[] = []) {
  const out = join(dir, `out-${mid++}.json`);
  const sentinel = join(dir, "real-guard.jsonl");
  const p = spawnSync(process.execPath, [SCRIPT, ...extra, "--repo", r, "--base", "HEAD", "--head", r, "--gates", "a-guard,b-guard", "--projects", join(dir, "projects"),
    "--since", "2026-12-01", "--out", out], { encoding: "utf8", env: { ...process.env, MAYNAE_GUARD_LOG: sentinel, MAYNAE_STATE_DIR: join(dir, "real-state") } });
  assert.ok(!existsSync(sentinel) && !existsSync(join(dir, "real-state")), "本物の台帳と状態の置き場に書いた");
  return { rc: p.status, stdout: p.stdout, stderr: p.stderr, j: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null };
}

test("gate_replay_pre: **止めすぎが増える版**: 前は rm だけ止め、後（作業木）は rm と curl を止める → 増えた数と例を出して rc 1（main の門も worker の門も）", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repo(dir, ["rm"], ["rm", "curl"]);
    const x = replay(dir, r);
    assert.equal(x.rc, 1, x.stderr);
    //   a: Bash only (3 calls); b: Bash and Write (3 + the subagent's Write) / a は Bash だけ（3 回）、b は Bash と Write（3 回＋子の Write）
    assert.deepEqual([x.j.tally["a-guard"].calls, x.j.tally["a-guard"].before, x.j.tally["a-guard"].after, x.j.tally["a-guard"].overstop, x.j.tally["a-guard"].loosened],
      [3, 1, 2, 1, 0]);
    assert.deepEqual([x.j.tally["b-guard"].calls, x.j.tally["b-guard"].before, x.j.tally["b-guard"].after, x.j.tally["b-guard"].overstop, x.j.tally["b-guard"].loosened],
      [4, 1, 3, 2, 0]);
    assert.deepEqual(x.j.overstop.map((e: { gate: string; command: string }) => `${e.gate}:${e.command}`).sort(),
      ["a-guard:curl https://example.invalid", "b-guard:/x/curl.txt", "b-guard:curl https://example.invalid"]);
    assert.match(x.stdout, /止めすぎが増えた/u);
    assert.equal(x.j.calls, 4, "Read はどの門にも配線されていないので組み立てない");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: **止める力が減る版**: 前は rm と curl、後は rm だけ → 減った数を出し、止めすぎは 0 なので rc 0。同じ版どうしは差 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repo(dir, ["rm", "curl"], ["rm"]);
    const x = replay(dir, r, ["--jobs", "2"]);
    assert.equal(x.rc, 0, x.stderr);
    assert.deepEqual([x.j.tally["a-guard"].overstop, x.j.tally["a-guard"].loosened, x.j.tally["b-guard"].overstop, x.j.tally["b-guard"].loosened], [0, 1, 0, 2]);
    assert.equal(x.j.loosened.length, 3);
    //   the same revision on both sides / 両側に同じ rev
    const same = spawnSync(process.execPath, [SCRIPT, "--repo", r, "--base", "HEAD", "--head", "HEAD", "--gates", "a-guard,b-guard", "--projects", join(dir, "projects"),
      "--since", "2026-12-01"], { encoding: "utf8", env: { ...process.env, MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"), MAYNAE_STATE_DIR: join(dir, "real-state") } });
    assert.equal(same.status, 0, same.stderr);
    assert.match(same.stdout, /a-guard \| 3 \| [^|]+\| 2 \| 2 \| \*\*0\*\* \| 0 \|/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: --since より前の呼び出しは当てない。版の無い rev・配線の無い門は rc 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repo(dir, ["rm"], ["rm", "curl"]);
    const later = replay(dir, r, ["--since", "2026-12-12"]);   // only the subagent's Write is on 12-12 / 12-12 は子の Write だけ
    assert.equal(later.j.calls, 1);
    assert.equal(spawnSync(process.execPath, [SCRIPT, "--repo", r, "--base", "no-such-rev", "--projects", join(dir, "projects")], { encoding: "utf8" }).status, 2);
    assert.equal(spawnSync(process.execPath, [SCRIPT, "--repo", r, "--base", "HEAD", "--head", r, "--gates", "z-guard", "--projects", join(dir, "projects")],
      { encoding: "utf8" }).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: 記録から PreToolUse の入力を組み立てる（子は agent_id と親の transcript_path・同じ id は 1 回・配線の無い道具は飛ばす）", () => {
  const seen = new Set<string>();
  const main = [...preCalls([call(0, "t1", "Bash", { command: "ls" }), call(1, "t2", "Read", { file_path: "/a" }), call(2, "t1", "Bash", { command: "ls" })],
    "/p/proj/s1.jsonl", (t) => t === "Bash", seen)];
  assert.equal(main.length, 1);
  assert.deepEqual([main[0].payload.hook_event_name, main[0].payload.tool_name, main[0].payload.cwd, main[0].payload.tool_use_id, main[0].line],
    ["PreToolUse", "Bash", "/x", "t1", 1]);
  const sub = [...preCalls([call(0, "t9", "Bash", { command: "pwd" })], "/p/proj/s1/subagents/agent-abc.jsonl", () => true, seen)];
  assert.deepEqual([sub[0].payload.agent_id, sub[0].payload.transcript_path, sub[0].session], ["abc", "/p/proj/s1.jsonl", "s1"]);
});

test("gate_replay_pre: 例の命令は秘密らしい語を伏せてから 120 字で切る", () => {
  const tok = "ghp_" + "a".repeat(36);
  assert.equal(preview(`curl -H "Authorization: Bearer ${"x".repeat(30)}" -d token=abc123 ${tok}`), 'curl -H "Authorization: Bearer ***" -d token=*** ***');
  assert.equal(preview("export PASSWORD=hunter2; ls"), "export PASSWORD=***; ls");
  const long = preview("echo " + "あ".repeat(200));
  assert.equal([...long].length, 121);
  assert.ok(long.endsWith("…"));
});

test("gate_replay_pre: 配線は版の registry.json の PreToolUse から読む（同じ門の行は道具を足し合わせる）", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    const hooks = join(dir, "plugins", "vicara", "hooks");
    mkdirSync(hooks, { recursive: true });
    writeFileSync(join(hooks, "registry.json"), JSON.stringify({ PreToolUse: [{ matcher: "Bash", script: "a-guard.mts" }, { matcher: "Write|Edit", script: "a-guard.mts" },
      { matcher: "*", script: "../vendor/x/c-guard.mts" }], PostToolUse: [{ matcher: "Read", script: "a-guard.mts" }] }));
    const w = preWiring(dir, ["a-guard", "c-guard"]);
    assert.deepEqual(["Bash", "Edit", "Read"].map((t) => w.get("a-guard")!.tool(t)), [true, true, false]);
    assert.equal(w.get("c-guard")!.script, join(dir, "plugins", "vicara", "vendor", "x", "c-guard.mts"));
    assert.ok(w.get("c-guard")!.tool("Anything"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
