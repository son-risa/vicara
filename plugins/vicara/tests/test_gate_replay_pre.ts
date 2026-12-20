// Tests of scripts/gate_replay_pre.mts, the before-a-tool gates replayed on the transcripts in two versions (2026-12-20).
// scripts/gate_replay_pre.mts（道具の前の門を会話の記録で 2 つの版に流し直して比べる器）の試験（2026-12-20）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { Worker } from "node:worker_threads";
import { HEAD_WORDS, HIDDEN, heads, inWorker, preCalls, preview, preWiring } from "../scripts/gate_replay_pre.mts";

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
function repo(dir: string, words: string[], after: string[], plugin = join("plugins", "vicara")): string {
  const r = join(dir, "repo"), hooks = join(r, plugin, "hooks");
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
      ["a-guard:curl", "b-guard:/x/curl.txt", "b-guard:curl"]);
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
    //   …and the unsteady column is 0 / 揺れの列も 0
    assert.match(same.stdout, /a-guard \| 3 \| [^|]+\| 2 \| 2 \| \*\*0\*\* \| 0 \| 0 \|/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: --since より前の呼び出しは当てない。版の無い rev・配線の無い門は rc 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repo(dir, ["rm"], ["rm", "curl"]);
    const later = replay(dir, r, ["--since", "2026-12-12"]);   // only the subagent's Write is on 12-12 / 12-12 は子の Write だけ
    assert.equal(later.j.calls, 1);
    const iso = { ...process.env, MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"), MAYNAE_STATE_DIR: join(dir, "real-state") };
    assert.equal(spawnSync(process.execPath, [SCRIPT, "--repo", r, "--base", "no-such-rev", "--projects", join(dir, "projects")], { encoding: "utf8", env: iso }).status, 2);
    assert.equal(spawnSync(process.execPath, [SCRIPT, "--repo", r, "--base", "HEAD", "--head", r, "--gates", "z-guard", "--projects", join(dir, "projects")],
      { encoding: "utf8", env: iso }).status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: --plugin で版の中のプラグインの置き場を変える（maynae は dist/claude-code）。置き場に配線が無い・置き場が版の外なら rc 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repo(dir, ["rm"], ["rm", "curl"], join("dist", "claude-code"));
    const x = replay(dir, r, ["--plugin", "dist/claude-code"]);
    assert.equal(x.rc, 1, x.stderr);
    assert.deepEqual([x.j.tally["a-guard"].overstop, x.j.tally["b-guard"].overstop], [1, 2]);
    //   without --plugin the default place has no wiring: a usage error, not "it stops more" (rc 1) /
    //   --plugin 無しでは既定の置き場に配線が無い。使い方の誤りで、「止めすぎが増えた」（rc 1）ではない
    const none = replay(dir, r);
    assert.equal(none.rc, 2, none.stderr);
    assert.match(none.stderr, /registry\.json/u);
    //   a place outside the version is refused by the path check itself, even when wiring sits there; the same for the env value /
    //   版の外の置き場は、そこに配線があっても道の検査で断る。環境変数で渡した値も同じ
    mkdirSync(join(dir, "x", "hooks"), { recursive: true });
    writeFileSync(join(dir, "x", "hooks", "registry.json"), "{}");
    for (const p of [join("..", "x"), join(dir, "x")]) {
      const bad = replay(dir, r, ["--plugin", p]);
      assert.equal(bad.rc, 2, bad.stderr);
      assert.match(bad.stderr, /相対の道/u, p);
    }
    const envBad = replayEnv(dir, r, [], { GATE_REPLAY_PLUGIN: join("..", "x") });
    assert.equal(envBad.rc, 2, envBad.stderr);
    assert.match(envBad.stderr, /相対の道/u);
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

test("gate_replay_pre: 例の命令は、鍵や値らしい物が 1 つでもあれば丸ごと伏せる（査読 dfdd4c32 の F2）。無ければ 120 字で切る", () => {
  //   secret-like text is built from pieces, so this file holds none / 秘密らしい字は断片から組み立てる（この file には置かない）
  const cat = (...p: string[]) => p.join("");
  const hex = "0123456789abcdef".repeat(2);
  const secrets = [
    cat("curl -H 'Author", "ization: to", "ken ", hex, "' https://example.invalid"),
    cat("mysql -u root -p", "hun", "ter2 db"),
    cat("git clone https://u", ":", "p", "w", "@example.invalid/r"),
    cat("psql --pass", "word ", "hun", "ter2"),
    cat("echo ", "g", "hp_", "A1b2".repeat(9)),
    cat("export PASS", "WORD=", "hun", "ter2; ls"),
    cat("echo ", "aB3".repeat(10)),
  ];
  for (const s of secrets) assert.equal(preview(s), HIDDEN, `伏せなかった: ${s.slice(0, 12)}…`);
  //   not key-like: find's predicates, mkdir -p, a commit hash, a long folder name / 鍵らしくない物は丸ごとは伏せない
  for (const s of ["find . -path './a/*' -prune -print", "mkdir -p build && ls -la", `git show ${hex}01234567`,
    "ls /Users/someone/projects/a-rather-long-folder-name-here/x"]) assert.notEqual(preview(s), HIDDEN, s);
  const long = preview(Array.from({ length: 40 }, (_, k) => `echo${k}`).join(" | "));
  assert.equal([...long].length, 121);
  assert.ok(long.endsWith("…"));
  //   a path that is not a command is shown as it is / 命令でない道はそのまま
  assert.equal(preview("/x/curl.txt", 120, false), "/x/curl.txt");
});

test("gate_replay_pre: **例の命令は頭の語だけ**（査読 9bad7d3c の G1）: 秘密の形の一覧に無い形でも、引数に置いた秘密らしい字は例に出ない", () => {
  //   built from pieces; each has a digit, so it is never shown as a subcommand / 断片から組み立てる。数字を含むのでサブコマンドとしても出ない
  const cat = (...p: string[]) => p.join("");
  const pw = cat("Zq", "7v", "wK"), tok = cat("tk", "9", "xQ", "e");
  const cmds = [
    cat("curl -u alice:", pw, " https://example.invalid"),
    cat("sshpass -p ", pw, " ssh host"),
    cat("htpasswd -b f.txt user ", pw),
    cat("security add-generic-password -a a -s s -w ", pw),
    cat("git clone https://", tok, "@example.invalid/r"),
    cat("echo ", pw, " | base64"),
    cat("bash -c 'mysql -p", pw, "'"),
    cat("cat > f.txt <<'EOF'\n", pw, " ", tok, "\nEOF\nls"),
  ];
  for (const c of cmds) for (const shown of [heads(c), preview(c)]) {
    assert.ok(!shown.includes(pw) && !shown.includes(tok), `出た: ${shown}`);
  }
  //   the heads: program, first subcommand, marks / 頭の形: プログラム・最初のサブコマンド・印
  assert.equal(heads(cat("security add-generic-password -a a -s s -w ", pw)), "security add-generic-password");
  assert.equal(heads("cat > f.txt <<'EOF'\nbody line\nEOF\nnode x.mts"), "cat << ; node");
  assert.equal(heads("bash -c 'echo hi'"), "bash -c");
  assert.equal(heads("FOO=bar /usr/bin/env node --test a.ts 2>&1 | tail -5"), "env > | tail");
  assert.equal(heads("git -C /x commit -m 'a b' && ls"), "git ? && ls");
});

test("gate_replay_pre: **続けた行と引用の中の改行も 1 つの段・サブコマンドはサブコマンドを持つプログラムだけ**（査読 66b8f590 の H1・H2）: 小文字だけの値も出ない", () => {
  //   built from pieces: one value with a digit, one of lower-case letters only / 断片から組み立てる: 数字を含む値と、小文字だけの値
  const cat = (...p: string[]) => p.join("");
  const pw = cat("Zq", "7v", "wK"), low = cat("hunt", "erpa", "ss");
  const cmds = [
    cat("sshpass -p \\\n  ", pw, " ssh host"),               // H1: a continued line / 行末の \ で続けた行
    cat("htpasswd -b f.txt \\\n  user ", low),
    cat("printf 'a\n", low, " x' | base64"),                 // H1: a line break inside quotes / 引用の中の改行
    cat("echo \"x\n", low, " y\" > f.txt"),
    cat("echo ", low, " | sudo -S apt update"),               // H2: the first argument of a program with no subcommands / サブコマンドの無いプログラムの最初の引数
    cat("cd ", low, " && ls"),
    cat("ssh ", low),
  ];
  for (const c of cmds) for (const shown of [heads(c), preview(c)]) assert.ok(!shown.includes(pw) && !shown.includes(low), `出た: ${shown}`);
  assert.equal(heads(cat("sshpass -p \\\n  ", pw, " ssh host")), "sshpass");
  assert.equal(heads("git commit -m 'a\nb' && ls"), "git commit && ls");
  assert.equal(heads(cat("echo ", low, " | sudo -S apt update")), "echo | sudo");
  assert.equal(heads("npm test\nls"), "npm test ; ls");
});

test("gate_replay_pre: **例の語は閉じた語彙だけ**（査読 bd0e04e8 の I1）: どの形に値を置いても、出る語はみな一覧の名・一覧のサブコマンド・? ・印", () => {
  //   built from pieces / 断片から組み立てる
  const cat = (...p: string[]) => p.join("");
  const pw = cat("Zq", "7v", "wK"), low = cat("hunt", "erpa", "ss"), hex = "0123456789abcdef".repeat(2);
  const cmds = [
    //   I1: heredocs whose end word the old reading missed / I1: 前の読みが区切りを読み損ねた heredoc
    cat("cat <<\\EOF > .env\n", pw, "\nEOF"),
    cat("cat <<'END-OF-FILE' > f.txt\n", low, " ", pw, "\nEND-OF-FILE\nls"),
    cat("cat << \"A.B\"\n", low, "\nA.B"),
    cat("cat <<", "\n", low, " x\n", pw),
    //   rounds 1-3 / 1〜3 巡の形
    cat("curl -H 'Author", "ization: to", "ken ", hex, "' https://example.invalid"),
    cat("mysql -u root -p", low), cat("git clone https://u", ":", pw, "@example.invalid/r"), cat("psql --pass", "word ", low),
    cat("curl -u alice:", pw, " https://example.invalid"), cat("sshpass -p ", pw, " ssh host"), cat("htpasswd -b f.txt user ", low),
    cat("security add-generic-password -a a -s s -w ", pw), cat("echo ", low, " | base64"), cat("bash -c 'mysql -p", pw, "'"),
    cat("sshpass -p \\\n  ", pw, " ssh host"), cat("printf 'a\n", low, " x' | base64"), cat("echo \"x\n", low, " y\" > f.txt"),
    cat("echo ", low, " | sudo -S apt update"), cat("cd ", low, " && ls"), cat("ssh ", low),
    //   misreadings: an open quote, a command substitution, a value alone, a value as the program / 読み損ね: 閉じない引用・置換・値だけ・値がプログラムの位置
    cat("echo \"abc ", pw), cat("$(", low, ") ", pw), low, cat(low, " ", pw, " | ", pw, " ", low), cat("git ", low, " ", pw),
  ];
  for (const c of cmds) {
    for (const w of heads(c).split(" ").filter(Boolean)) assert.ok(HEAD_WORDS.has(w), `語彙の外の語: ${w}（${heads(c)}）`);
    const p = preview(c);
    if (p !== HIDDEN) for (const w of p.replace(/…$/u, "").split(" ").filter(Boolean)) assert.ok(HEAD_WORDS.has(w), `語彙の外の語: ${w}（${p}）`);
    for (const shown of [heads(c), p]) assert.ok(!shown.includes(pw) && !shown.includes(low), `出た: ${shown}`);
  }
  assert.equal(heads(cat("cat <<\\EOF > .env\n", pw, "\nEOF\nls")), "cat << ; ls");
  assert.equal(heads(cat("git ", low, " ", pw)), "git ?");
  assert.equal(heads(low), "?");
});

test("gate_replay_pre: **2 度目は割れた回を含む file を丸ごと、同じ状態から当てる**（査読 9bad7d3c の G2）: 前の呼び出しの数で判じる門の本当の差は揺れにしない", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    //   counts the calls in its state folder and stops the n-th: before the 2nd, after the 3rd /
    //   状態の置き場で呼び出しを数え、n 回目を止める門: 前は 2 回目、後は 3 回目
    const counting = (n: number) => `import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export function main(d) {
  const dir = process.env.MAYNAE_STATE_DIR; mkdirSync(dir, { recursive: true });
  const f = join(dir, "n"), k = (existsSync(f) ? Number(readFileSync(f, "utf8")) : 0) + 1;
  writeFileSync(f, String(k));
  if (k === ${n}) ${DENY};
}
`;
    const r = repoOf(dir, oneGate(counting(2)), { "a-guard.mts": counting(3) });
    const x = replayEnv(dir, r, [], {});
    assert.equal(x.rc, 1, x.stderr);
    //   2 calls differ; the whole file (3 calls) is replayed (review 66b8f590, H3) / 割れた回は 2、当て直したのは file 丸ごとの 3 回
    assert.deepEqual([tallyOf(x).overstop, tallyOf(x).loosened, tallyOf(x).unsteady, x.j.differing, x.j.second_pass, x.j.second_pass_files], [1, 1, 0, 2, 3, 1]);
    assert.match(x.stdout, /割れた回 2・2 度目に当て直した呼び出し 3（file 1 本）/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: **worker の門は、終わった後に流れてきた判定も読む**（査読 9bad7d3c の G3: 出力が流れ終わるまで答えない）", async () => {
  //   a stand-in worker that exits first and sends its verdict afterwards / 先に終わり、後から判定を流す代役
  const late = () => {
    const w = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), terminate: async () => 0 });
    setImmediate(() => { w.emit("exit", 0); setImmediate(() => { w.stdout.end('{"hookSpecificOutput":{"permissionDecision":"deny"}}\n'); }); });
    return w as unknown as Worker;
  };
  const r = await inWorker("/nowhere/x-guard.mts", {}, late);
  assert.match(r.said, /"permissionDecision":"deny"/u);
  assert.deepEqual([r.threw, r.cut], [false, undefined]);
});

// ---- review dfdd4c32: F1 (answers that are not the gate's own), F3 (the guards), F5 (the cut) ----

const DENY = `process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "no" } }) + "\\n")`;

/** A git repo whose plugins/vicara/hooks holds `files` (committed) and then `after` written over them (uncommitted) /
 *  plugins/vicara/hooks に files を commit し、after を上書きした（commit しない）repo */
function repoOf(dir: string, files: Record<string, string>, after: Record<string, string> = {}): string {
  const r = join(dir, "repo"), hooks = join(r, "plugins", "vicara", "hooks");
  const put = (fs: Record<string, string>) => { for (const [f, s] of Object.entries(fs)) { mkdirSync(dirname(join(hooks, f)), { recursive: true }); writeFileSync(join(hooks, f), s); } };
  put(files);
  const g = (...a: string[]) => { const x = spawnSync("git", ["-C", r, ...a], { encoding: "utf8" }); assert.equal(x.status, 0, x.stderr); };
  g("init", "-q");
  g("add", "-A");
  g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "v1");
  put(after);
  return r;
}
const oneGate = (body: string) => ({ "registry.json": JSON.stringify({ PreToolUse: [{ matcher: "Bash", script: "a-guard.mts", role: "判定" }] }), "a-guard.mts": body });
const tallyOf = (x: ReturnType<typeof replayEnv>) => x.j.tally["a-guard"];

function replayEnv(dir: string, r: string, extra: string[], env: Record<string, string>, timeout?: number) {
  const out = join(dir, `out-${mid++}.json`);
  const p = spawnSync(process.execPath, [SCRIPT, ...extra, "--repo", r, "--base", "HEAD", "--head", r, "--gates", "a-guard", "--projects", join(dir, "projects"),
    "--since", "2026-12-01", "--out", out], { encoding: "utf8", timeout,
    env: { ...process.env, MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"), MAYNAE_STATE_DIR: join(dir, "real-state"), ...env } });
  assert.ok(!existsSync(join(dir, "real-guard.jsonl")) && !existsSync(join(dir, "real-state")), "本物の台帳と状態の置き場に書いた");
  return { rc: p.status, stdout: p.stdout, stderr: p.stderr, j: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null };
}

test("gate_replay_pre: **子の PATH の先の gh は偽物**（F1）: 親の PATH に成功する gh があっても、門が呼ぶ gh は失敗する。同じ版どうしは差 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const bin = join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "gh"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    //   stops when gh answers / gh が答えたら止める門
    const r = repoOf(dir, oneGate(`import { spawnSync } from "node:child_process";
export function main(d) { if (spawnSync("gh", ["auth", "status"]).status === 0) ${DENY}; }
`));
    const x = replayEnv(dir, r, ["--head", "HEAD"], { PATH: `${bin}:${process.env.PATH ?? ""}` });
    assert.equal(x.rc, 0, x.stderr);
    assert.deepEqual([tallyOf(x).calls, tallyOf(x).before, tallyOf(x).after, tallyOf(x).overstop, tallyOf(x).loosened, tallyOf(x).unsteady], [3, 0, 0, 0, 0, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: **割れた回は 2 度当て、2 度目に差が変わったら揺れと数える**（F1）: 先に来た版だけが止める門 → 揺れ 3・止めすぎ 0・rc 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const flip = join(dir, "flip");
    mkdirSync(flip);
    //   the first version to see a call stops it, the other passes; on the second pass both pass /
    //   呼び出しを先に見た版だけが止め、もう一方は通す。2 度目は両方とも通す
    const r = repoOf(dir, oneGate(`import { mkdirSync } from "node:fs";
import { join } from "node:path";
export function main(d) { try { mkdirSync(join(process.env.FLIP_DIR, String(d.tool_use_id))); } catch { return; } ${DENY}; }
`));
    const x = replayEnv(dir, r, ["--head", "HEAD"], { FLIP_DIR: flip });
    assert.equal(x.rc, 0, x.stderr);
    assert.deepEqual([tallyOf(x).overstop, tallyOf(x).loosened, tallyOf(x).unsteady, x.j.second_pass], [0, 0, 3, 3]);
    assert.match(x.stdout, /a-guard \| 3 \| [^|]+\| \d \| \d \| \*\*0\*\* \| 0 \| 3 \|/u);
    assert.match(x.stdout, /割れた回 3・2 度目に当て直した呼び出し 3（file 1 本）/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: 版の門の台帳が一時の置き場を指さなければ rc 2（F3: 本物の台帳に書かない守り）", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repoOf(dir, { ...oneGate(gateWithMain(["rm"])), "lib/gate.mts": `export function logPath() { return "/nowhere/guard.jsonl"; }\n` });
    const x = replayEnv(dir, r, ["--head", "HEAD"], {});
    assert.equal(x.rc, 2, x.stdout);
    assert.match(x.stderr, /一時の置き場でない/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: 親に CLAUDE_PROJECT_DIR があっても、子の門には見えない（F3）", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repoOf(dir, oneGate(`export function main(d) { if (process.env.CLAUDE_PROJECT_DIR) ${DENY}; }\n`));
    const x = replayEnv(dir, r, ["--head", "HEAD"], { CLAUDE_PROJECT_DIR: dir });
    assert.equal(x.rc, 0, x.stderr);
    assert.deepEqual([tallyOf(x).calls, tallyOf(x).before, tallyOf(x).after], [3, 0, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: **後の版の門が落ちたら止めたと数える**（F3）: 止めすぎ 1・落ちた 0 → 1・rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repoOf(dir, oneGate(gateWithMain(["rm"])),
      { "a-guard.mts": `export function main(d) { const c = String((d.tool_input || {}).command || ""); if (c.includes("curl")) throw new Error("x"); if (c.includes("rm")) ${DENY}; }\n` });
    const x = replayEnv(dir, r, [], {});
    assert.equal(x.rc, 1, x.stderr);
    assert.deepEqual([tallyOf(x).overstop, tallyOf(x).loosened, tallyOf(x).crash_before, tallyOf(x).crash_after], [1, 0, 0, 1]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("gate_replay_pre: main を直に呼ぶ門も入口と同じ時間で切る（F5）: 30 秒止まる門 → 切って通し、走りは終わる", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    const r = repoOf(dir, oneGate(`export async function main(d) {
  if (String((d.tool_input || {}).command || "").includes("curl")) await new Promise((ok) => setTimeout(ok, 30_000));
  ${DENY};
}
`));
    const x = replayEnv(dir, r, ["--head", "HEAD"], { GATE_REPLAY_CUT_MS: "300" }, 20_000);
    assert.equal(x.rc, 0, `切らずに待った: ${x.stderr}`);
    //   rm and ls are stopped, curl is cut and passes / rm と ls は止め、curl は切って通す
    assert.deepEqual([tallyOf(x).calls, tallyOf(x).before, tallyOf(x).after, tallyOf(x).overstop], [3, 2, 2, 0]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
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

test("gate_replay_pre: --gates 無しなら、既定の門の一覧をどちらかの版が配線する門に絞る。名指した門がどちらの版にも無ければ rc 2 のまま", () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-replay-pre-t-"));
  try {
    records(dir);
    //   only one of the default gates is wired (as in maynae, which lacks the vicara-only gates); the later version stops rm /
    //   既定の門のうち 1 つだけを配線する（vicara にしか無い門を持たない maynae と同じ）。後の版は rm を止める
    const reg = JSON.stringify({ PreToolUse: [{ matcher: "Bash", script: "push-guard.mts", role: "判定" }] });
    const r = repoOf(dir, { "registry.json": reg, "push-guard.mts": "export function main(d) {}\n" },
      { "push-guard.mts": `export function main(d) { if (/\\brm\\b/u.test(String(d.tool_input?.command ?? ""))) ${DENY}; }\n` });
    const run = (extra: string[]) => {
      const out = join(dir, `out-${mid++}.json`);
      const p = spawnSync(process.execPath, [SCRIPT, ...extra, "--repo", r, "--base", "HEAD", "--head", r, "--projects", join(dir, "projects"), "--since", "2026-12-01", "--out", out],
        { encoding: "utf8", env: { ...process.env, MAYNAE_GUARD_LOG: join(dir, "real-guard.jsonl"), MAYNAE_STATE_DIR: join(dir, "real-state") } });
      return { rc: p.status, stdout: p.stdout, stderr: p.stderr, j: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null };
    };
    const x = run([]);
    assert.equal(x.rc, 1, x.stderr);
    assert.deepEqual(Object.keys(x.j.tally), ["push-guard"]);
    assert.equal(x.j.tally["push-guard"].overstop, 1);
    assert.match(x.stderr, /流さない門/u);
    //   the gates left out stay in the JSON and under the table / 外した門は JSON と表の下にも残る
    assert.ok(x.j.skipped.includes("publish-guard") && x.j.skipped.includes("promise-guard") && !x.j.skipped.includes("push-guard"), JSON.stringify(x.j.skipped));
    assert.match(x.stdout, /流さなかった門[^\n]*publish-guard/u);
    //   an empty --gates is the default list, not a named one / 空の --gates は名指しでなく既定の一覧
    assert.equal(run(["--gates", ""]).rc, 1);
    const named = run(["--gates", "push-guard,publish-guard"]);
    assert.equal(named.rc, 2, named.stderr);
    assert.match(named.stderr, /配線されていない門/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
