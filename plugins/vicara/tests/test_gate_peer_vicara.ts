// peer-guard's checks written in TypeScript. Most were moved from the contract test (P4: the contract test into TypeScript, 2026-11-11):
// the scope and the ledger's place, 条1〜条7 with the asynchronous gatekeeper and SubagentStop, 案C (a body that cannot be checked),
// 条3, the Stop half of 条8, the fail-closed copy, 条8 without body-guard, "the record holds name", 条9, 条11, 条12 and 条13.
// The two 条8 checks that call body-guard (the ledger rows body-guard writes are what peer-guard reads) followed on 2026-11-12 (段3-5);
// "no ledger inside the distributed folder" went to tests/test_wiring.ts. "The verdict line" moved to tests/test_wiring.ts with the
// wiring (2026-11-11); the last four checks (条1 another namespace, 条5 ×2, 条3 the clusterer twice) were moved here at the end of the file.
// The gate is called in the same process (its main, with stdout caught), not started as a child per payload. A call that leaves a
// hook_crashed row fails the test: a crash closes too, and a deny alone would read as the gate's decision. Children are started for the
// stdin / stdout mouth, for the broken copies (fail-closed) and for a copy with no packages/core (条11, 条13).
// Names that already hold "peer-guard" are kept; the others get "peer-guard: " in front. The contract test runs this file and counts it
// as "TS の試験 test_gate_peer.ts: …".
// peer-guard（査読役の起動を門番に確かめさせる門）の検査。大半は契約試験から移した（P4: 契約試験を TypeScript に、2026-11-11）:
// 守備範囲と台帳の置き場・条1〜条7（非同期の門番と SubagentStop を含む）・案C・条3・条8 の Stop の側・落ちたら閉じる写し・body-guard を使わない条8・
// 「記録に name がある」・条9・条11・条12・条13。
// body-guard を呼ぶ条8 の 2 本（body-guard が書く台帳の行を peer-guard が読む）も 2026-11-12（段3-5）に移した。「配布物の中にログが無い」は
// tests/test_wiring.ts へ。「判定の行の読み取り」は配線と一緒に tests/test_wiring.ts へ移した（2026-11-11）。最後の 4 本（条1 の別の名前空間・条5 の 2 本・
// 条3 の突き合わせ 2 回）は file の末尾に移した。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を呼び、標準出力を拾う）。呼んだ後に台帳に hook_crashed が増えていたら
// 試験を落とす（落ちても閉じるので、deny だけでは門の判定と取り違える）。子で起こすのは、標準入力・標準出力の口と、壊した写し（落ちたら閉じる）と、
// packages/core の無い写し（条11・条13）だけ。
// 名前にもとから「peer-guard」があるものは元のまま、ほかは頭に「peer-guard: 」を足した。契約試験はこの file を走らせ、
// 「TS の試験 test_gate_peer.ts: …」として数える
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const GATE = join(HOOKS, "..", "vendor", "maynae", "hooks", "peer-guard.mts");
const REPO = resolve(PLUGIN, "..", "..");
const wk = mkdtempSync(join(tmpdir(), "peg-wk-"));
after(() => rmSync(wk, { recursive: true, force: true }));

//   Our own HOME, state and ledger: the gate reads ~/.claude/agents and ~/.claude/plugins (条1), so the real ~ is not shown to it.
//   Each block below names its own folders, as the contract test did
//   自分だけの HOME・状態・台帳。門は ~/.claude/agents と ~/.claude/plugins を読む（条1）ので、本物の ~ は見せない。下の塊はそれぞれ自分の置き場を名指す
const HOME0 = join(wk, "home");
mkdirSync(HOME0, { recursive: true });
process.env.HOME = HOME0;
process.env.XDG_STATE_HOME = join(wk, "xdg");
process.env.MAYNAE_STATE_DIR = join(wk, "xdg", "ratchet");
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf8")) as Record<string, unknown>)) if (k.startsWith("MAYNAE_") && typeof v === "string" && process.env[k] === undefined) process.env[k] = v;
for (const k of ["MAYNAE_GUARD_LOG", "MAYNAE_GATE_DIR", "MAYNAE_REVIEW_DIR", "MAYNAE_HANDOFF_DIR", "MAYNAE_BLIND_DIR", "CLAUDE_PROJECT_DIR",
  "MAYNAE_PEER_TAIL_MAX", "MAYNAE_PEER_TAIL_HOURS", "MAYNAE_GATE_TTL_SEC", "MAYNAE_TASK_MAX_CHARS", "MAYNAE_GATE_COST_KT",
  "MAYNAE_AGENT_ROOTS", "MAYNAE_LANG", "RATCHET_LANG"]) delete process.env[k];
process.env.GIT_CONFIG_NOSYSTEM = "1";

type Payload = Record<string, unknown>;
type Env = Record<string, string | undefined>;
type Row = Record<string, unknown>;
const { main, atEpoch } = await import(pathToFileURL(GATE).href) as { main: (d: Payload) => void; atEpoch: (raw: string) => number | null };

/** Run f with env set (undefined removes a name) and put it back / env を置いて f を走らせ、戻す（undefined は消す） */
function withEnv<T>(env: Env, f: () => T): T {
  const old = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  try { return f(); } finally {
    for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
/** The ledger the gate writes to under the current env (lib/gate.mts's logPath) / いまの env で門が書く台帳 */
function ledger(): string {
  const st = process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(HOME0, ".local", "state"), "ratchet");
  return process.env.MAYNAE_GUARD_LOG || join(st, "guard.jsonl");
}
const linesOf = (p: string): string[] => (existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter((l) => l.trim()) : []);
const rowsOf = (p: string): Row[] => linesOf(p).map((l) => JSON.parse(l) as Row);
/** A row of this gate with this decision and rule (the contract test's _dn(row) == old name) / この門の、この決定と規則の行 */
const isRow = (r: Row | undefined, decision: string, rule: string): boolean =>
  !!r && r.hook === "peer-guard" && r.decision === decision && r.rule === rule;

/** Call the gate in this process; what it printed and the ledger rows it added. **A crash fails the test** /
 *  門をこの process で呼ぶ。刷った文と、足した台帳の行。**落ちたら試験を落とす** */
function callNew(d: Payload, env: Env = {}, cwd: string | null = null): { out: string; rows: Row[] } {
  return withEnv(env, () => {
    const lg = ledger();
    const n0 = linesOf(lg).length;
    let out = "";
    const write = process.stdout.write;
    const here = process.cwd();
    process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
    try {
      if (cwd) process.chdir(cwd);
      main(d);
    } finally {
      process.stdout.write = write;
      if (cwd) process.chdir(here);
    }
    const rows = linesOf(lg).slice(n0).map((l) => JSON.parse(l) as Row);
    const crash = rows.find((r) => r.rule === "hook_crashed");
    if (crash) throw new Error(`門が落ちた（台帳に hook_crashed）: ${String(crash.why)} ／ stdout=${out.slice(0, 200)}`);
    return { out, rows };
  });
}
const call = (d: Payload, env: Env = {}, cwd: string | null = null): string => callNew(d, env, cwd).out;

/** Start the gate (or a copy) as a child, as Claude Code does / 門（か写し）を子で起こす（Claude Code と同じ） */
function child(gate: string, d: Payload, env: Env = {}, cwd?: string): { status: number | null; stdout: string; stderr: string } {
  const e: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...process.env, ...env })) if (v !== undefined) e[k] = v;
  const r = spawnSync(process.execPath, [gate], { input: JSON.stringify(d), encoding: "utf8", env: e, cwd });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}
/** Run f once, inside the first test that asks / f を 1 回だけ、最初に求めた試験の中で走らせる */
function once<T>(f: () => T): () => T {
  let v: { x: T } | undefined;
  return () => (v ??= { x: f() }).x;
}
const tmp = (p: string): string => mkdtempSync(join(wk, p + "-"));
/** The `name:` of each agents/*.md, by file name (the contract test's frontmatter) / agents/*.md の `name:`（file 名の順） */
function agentNames(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => {
    const t = readFileSync(join(dir, f), "utf-8");
    const fm = t.startsWith("---") ? t.split("---")[1] : "";
    const m = /^name:[ \t]*(.+?)[ \t]*$/mu.exec(fm);
    return m ? m[1] : f.slice(0, -3);
  });
}

// ---- 条1〜条7 and 案C, on one ledger (the contract test's `log`) / 条1〜条7・案C（1 本の台帳を共有する。契約試験の `log`） ----
const A = join(wk, "a");
const logA = join(wk, "a.jsonl");
const envA: Env = { MAYNAE_GUARD_LOG: logA, XDG_STATE_HOME: A, MAYNAE_STATE_DIR: join(A, "ratchet"), MAYNAE_GATE_DIR: join(A, "gate") };
const NAMES = agentNames(join(PLUGIN, "agents"));

// ---- 条2 (no launch the gatekeeper has not passed) / 条2（門番を通していない起動を止める） ----
//   A copy of agents/ with _probe (no cost_kt), as the contract test's copy of the plugin (the gate reads only agents/ from the root)
//   _probe（cost_kt なし）を足した agents/ の写し（契約試験は plugin ごと写した。門が根から読むのは agents/ だけ）
const root2 = join(wk, "pr");
cpSync(join(PLUGIN, "agents"), join(root2, "agents"), { recursive: true });
writeFileSync(join(root2, "agents", "_probe.md"), "---\nname: _probe\ndescription: 条2 の試験用\ntools: Read, Glob, Grep\n---\n"
  + "~/.claude/projects/ 配下は読まないでください。\n");
let gate = tmp("gate");
const fresh = (): string => { rmSync(gate, { recursive: true, force: true }); gate = tmp("gate"); return gate; };
const env2 = (): Env => ({ ...envA, MAYNAE_GATE_DIR: gate, CLAUDE_PLUGIN_ROOT: root2 });
const T = "<<<TASK ある命題 TASK>>>";
const PROBE = "vicara:_probe";
const hook = (d: Payload): [boolean, string] => { const o = call(d, env2()); return [o.includes("deny"), o]; };
const lastRow = (): Row | undefined => rowsOf(logA).at(-1);
/** Which rule stopped it, not only that it stopped / どの条が弾いたか（弾いたかだけでなく） */
function decided(d: Payload, decision: string, rule: string): [boolean, string] {
  hook(d);
  const r = lastRow();
  return [isRow(r, decision, rule), `${r?.decision}/${r?.rule}`];
}
const preP = (stype: string, prompt: string): Payload =>
  ({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: { subagent_type: stype, prompt } });
const pre = (stype: string, prompt: string): [boolean, string] => hook(preP(stype, prompt));
const post = (stype: string, prompt: string, text: string): [boolean, string] =>
  hook({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: stype, prompt },
    tool_response: { content: [{ type: "text", text }] } });
/** The asynchronous form as it comes: no `content`, the fields instead / 非同期の実物の形（`content` が無く、欄で返る） */
const postAsync = (stype: string, prompt: string, out: string): [boolean, string] =>
  hook({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: stype, prompt },
    tool_response: { agentId: "abc123", isAsync: true, outputFile: out, status: "running", prompt } });
function agentLog(path: string, texts: string[], role = "assistant"): void {
  writeFileSync(path, texts.map((t) => JSON.stringify({ type: role, message: { content: [{ type: "text", text: t }] } }) + "\n").join(""));
}
const GK = "vicara:gatekeeper";

//   ---- the gatekeeper launched asynchronously: the verdict is not in tool_response / 非同期で起動した門番（判定は tool_response に入らない） ----
const outX = once(() => join(fresh(), "agent-x.jsonl"));
const stub = (): string => "Async agent launched successfully.\nagentId: abc123\noutput_file: " + outX();
//   ---- the second source (SubagentStop's last_assistant_message) / 第二の出どころ（SubagentStop の last_assistant_message） ----
const sub = (msg: string): [boolean, string] => { const o = call({ hook_event_name: "SubagentStop", last_assistant_message: msg }, env2()); return [o.includes("block"), o]; };
const nrows = (): number => linesOf(logA).length;
let n0 = 0;
// ---- 条7 (the material's tag: material from another question is stopped) / 条7（材料の札。由来の合わないものを渡させない） ----
const H7 = createHash("sha256").update("ある命題").digest("hex").slice(0, 16);
// ---- 条6 (no old verdicts) / 条6（古い判定を使わせない） ----
/** Two LAUNCH verdicts, then set the ts of those at idx to 1 (long ago) / LAUNCH を 2 回、idx の判定の ts を 1（大昔）にする */
function aged(idx: number[]): void {
  const g = fresh();
  post(GK, T, "VERDICT: LAUNCH axis=causal");
  post(GK, T, "VERDICT: LAUNCH axis=causal");
  const gp = join(g, readdirSync(g)[0]);
  const v = JSON.parse(readFileSync(gp, "utf-8")) as { verdicts: { ts: number }[] };
  for (const i of idx) v.verdicts[i].ts = 1;
  writeFileSync(gp, JSON.stringify(v));
}
// ---- 案C: a body that cannot be checked is given a name — counted, not stopped / 案C: 確かめられない体に名前が付いた（止めない。数えるだけ） ----
const nUnknown = (): number => rowsOf(logA).filter((r) => isRow(r, "note", "unknown_agent")).length;
let unk0 = 0;
// ---- 条3 (no merging by yourself) / 条3（突き合わせを自分でさせない） ----
const st3 = join(wk, "c3");
const env3: Env = { XDG_STATE_HOME: st3, MAYNAE_STATE_DIR: join(st3, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN,
  MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined };
const T3 = "<<<TASK ある問い TASK>>>";
const h3 = (d: Payload): [boolean, string] => { const o = call(d, env3); return [o.includes('"block"'), o]; };
const done = (who: string, task = T3) =>
  h3({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: `vicara:${who}`, prompt: task } });
const fin = (active = false) => h3({ hook_event_name: "Stop", stop_hook_active: active });
const clear3 = () => rmSync(join(st3, "ratchet"), { recursive: true, force: true });
let blocked3: [boolean, string] = [false, ""];
// ---- 条8, the Stop half (rows written by hand, in the new form) / 条8 の Stop の側（行は手で書く。新しい形で） ----
const lg8 = join(st3, "ratchet", "guard.jsonl");
const stop8 = once(() => {
  clear3();
  mkdirSync(join(st3, "ratchet"), { recursive: true });
  writeFileSync(lg8, JSON.stringify({ decision: "note", hook: "peer-guard", rule: "report_unbacked", session: "T-c3", subagent_type: "peer",
    claim: "観測 5回" }) + "\n");
  //   Stop reads the small per-session file, not the ledger (2026-09-30) / Stop が読むのは台帳でなく、セッションごとの小さい file
  mkdirSync(lg8 + ".unbacked", { recursive: true });
  writeFileSync(join(lg8 + ".unbacked", "T-c3.jsonl"), JSON.stringify({ subagent_type: "peer", claim: "観測 5回" }) + "\n");
  return call({ hook_event_name: "Stop", session_id: "T-c3" },
    { MAYNAE_STATE_DIR: join(st3, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN, MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined });
});
// ---- fail-closed: a broken copy of the gate / 落ちたら閉じる（門の写しを壊す） ----
//   The copy throws at the head of gate(); the replacement must hit (else the test fails). Strengthened: the old checks read only "deny" /
//   "block" / empty; a PreToolUse with an unmarked task is denied without a crash, so the reason must carry the thrown text, and the copy's
//   ledger must hold the crash row
//   写しは gate() の頭で投げる。置き換えが当たらなければ試験を落とす。強めた: 旧い検査は deny・block・空だけを見ていた。印の無い課題文の PreToolUse は
//   落ちなくても止まるので、理由に投げた字があること・写しの台帳に crash の行があることを見る
const crashRoot = once(() => {
  const root = join(wk, "crash", "p");
  for (const s of ["hooks", "data", "agents", ".claude-plugin", "vendor"]) {
    if (existsSync(join(PLUGIN, s))) cpSync(join(PLUGIN, s), join(root, s), { recursive: true, filter: (p) => !p.includes("__pycache__") });
  }
  const p = join(root, "vendor", "maynae", "hooks", "peer-guard.mts");
  const src = readFileSync(p, "utf-8");
  const broken = src.replace("function gate(d: Payload): void {\n", "function gate(d: Payload): void {\n  throw new Error(\"壊す\");\n");
  if (broken === src) throw new Error("_crash: 壊す所が見つからない: peer-guard.mts");
  writeFileSync(p, broken);
  return root;
});
function crashed(event: string, extra: Payload = {}): { out: string; rows: Row[] } {
  const root = crashRoot();
  const st = tmp("sfc");
  const r = child(join(root, "vendor", "maynae", "hooks", "peer-guard.mts"), { hook_event_name: event, session_id: "T-sfc", tool_name: "Agent",
    tool_input: { subagent_type: "vicara:peer", prompt: "x" }, ...extra },
  { XDG_STATE_HOME: st, MAYNAE_STATE_DIR: join(st, "ratchet"), CLAUDE_PLUGIN_ROOT: root, MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined });
  return { out: r.stdout.trim(), rows: rowsOf(join(st, "ratchet", "guard.jsonl")) };
}
const crashRow = (rows: Row[]) => rows.some((r) => r.hook === "peer-guard" && r.decision === "crash" && r.rule === "hook_crashed");
// ---- 条8 (the claim against the record), the checks that do not call body-guard / 条8（申告と記録を突き合わせる）。body-guard を呼ばない検査 ----
const st9 = join(wk, "c8");
const log9 = join(st9, "g.jsonl");
const env9: Env = { MAYNAE_GUARD_LOG: log9, XDG_STATE_HOME: st9, MAYNAE_STATE_DIR: join(st9, "ratchet"), MAYNAE_GATE_DIR: join(st9, "gate"),
  CLAUDE_PLUGIN_ROOT: PLUGIN };
const T9 = "<<<TASK 条8 の試験 TASK>>>";
//   The task differs per session: with the same task 条3 stops first / 課題文をセッションごとに変える（同じだと条3 が先に止める）
const post9 = (text: string, sess: string, env: Env = env9): string =>
  call({ hook_event_name: "PostToolUse", session_id: sess, tool_name: "Task",
    tool_input: { subagent_type: "vicara:replicator", prompt: T9.replace("試験", "試験" + sess) },
    tool_response: { content: [{ type: "text", text }] } }, env);
const stop9 = (sess: string, env: Env = env9): string => call({ hook_event_name: "Stop", session_id: sess }, env);
const rows9 = (sess: string, pad = false): Row[] =>
  linesOf(log9).filter((x) => x.includes(`"${sess}"`) && (!pad || !x.includes('"pad"'))).map((x) => JSON.parse(x) as Row);
//   The ledger is read from the end, by time; a byte cap is only a guard rail (2026-09-30) / 台帳は後ろから時刻で区切る（バイト数は安全柵）
const env9t: Env = { ...env9, MAYNAE_PEER_TAIL_MAX: String(1 << 20) };
const pad = (sess: string, at: boolean): string =>
  `{${at ? '"at": "2020-01-01T00:00:00+0900", ' : ""}"hook": "x", "rule": "pad", "session": "${sess}", "p": "${"y".repeat(200)}"}\n`;
//   The two that call body-guard (it writes the tool row peer-guard reads), moved from the contract test (P4 段3-5, 2026-11-12) /
//   body-guard を呼ぶ 2 本（body-guard が書く道具の行を peer-guard が読む）。契約試験から移した（P4 段3-5、2026-11-12）
//   Their own ledger, as in the contract test: the rows the tests above leave would sit between the stray old row and the end /
//   台帳は自分だけのもの（契約試験と同じ）。上の試験が残した行が、紛れた古い行と末尾の間に挟まらないように
const BODY = join(HOOKS, "..", "vendor", "maynae", "hooks", "body-guard.mts");
const stB = join(wk, "c8b");
const logB = join(stB, "g.jsonl");
const envB: Env = { ...env9, MAYNAE_GUARD_LOG: logB, XDG_STATE_HOME: stB, MAYNAE_STATE_DIR: join(stB, "ratchet"), MAYNAE_GATE_DIR: join(stB, "gate") };
const bodyBash = (sess: string): void => {
  const r = child(BODY, { hook_event_name: "PreToolUse", session_id: sess, agent_id: "x", agent_type: "vicara:replicator",
    tool_name: "Bash", tool_input: { command: "wc -l a.log" } }, envB);
  assert.equal(r.status, 0, r.stderr.slice(0, 200));
};
// ---- 条9 (P12): no summary in place of the bodies' text / 条9（P12）要約だけを渡させない ----
const P12 = join(wk, "p12");
const env12: Env = { XDG_STATE_HOME: P12, MAYNAE_STATE_DIR: join(P12, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN, MAYNAE_GUARD_LOG: undefined,
  MAYNAE_GATE_DIR: undefined };
const P12T = "<<<TASK 要約だけを渡させない TASK>>>";
//   The two bodies differ: the same text folds into one tail and "cut only one" cannot be tested / 2 体の中身は別にする（同じだと尾が 1 つに潰れる）
const B1 = "判定Aです。" + "あ".repeat(120) + "。以上が結論で、根拠は資料の3節にある。";
const B2 = "判定Bです。" + "い".repeat(120) + "。こちらの結論は別で、根拠は5節にある。";
const p12 = (d: Payload): { out: string; rows: Row[] } => callNew({ tool_name: "Agent", session_id: "T-p12", cwd: PLUGIN, ...d }, env12);
const toMerge = (prompt: string) => p12({ hook_event_name: "PreToolUse", tool_input: { subagent_type: "vicara:clusterer", prompt } });
// ---- 条11: no review round goes on without the advice (2026-10-11) / 条11: 査読の巡を、助言を見ずに続けさせない ----
//   A small git store: round 1 adds a line (record k1, the finding is an unpinned line → go on); round 2 fixes k1 and adds one more (k2,
//   the finding is the line the last fix added → stop and take stock). **Tried with the gatekeeper's launch** (the gatekeeper leaves at the
//   cheap-body exit first, so a reviewer's payload would be green without the rule running)
//   小さな git の置き場: 1 巡目が 1 行足し（k1・続けてよい）、2 巡目が k1 を直してさらに 1 行足す（k2・止めて棚卸しへ）。**門番の起動の荷物で試す**
const R11 = join(wk, "r11");
const W11 = join(R11, "w");
const git = (cwd: string, ...a: string[]): string =>
  (spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).stdout ?? "").trim();
const K1 = "a1".repeat(8), K2 = "b2".repeat(8), KBAD = "c3".repeat(8), KNONE = "d4".repeat(8), KOTHER = "e5".repeat(8);
const RD = join(R11, "review");
const f11 = (id: string, find: string, kind: string) => ({ id, file: "a.py", find, kind, evidence: "消しても赤くならない" });
const setup11 = once(() => {
  mkdirSync(R11, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", W11]);
  writeFileSync(join(W11, "a.py"), "old = 1\n");
  git(W11, "add", "-A"); git(W11, "commit", "-q", "-m", "base");
  const b = git(W11, "rev-parse", "HEAD");
  git(W11, "checkout", "-q", "-b", "fix");
  writeFileSync(join(W11, "a.py"), "old = 1\nnew = 2\n");
  git(W11, "commit", "-qam", "round 1");
  const s1 = git(W11, "rev-parse", "HEAD");
  writeFileSync(join(W11, "a.py"), "old = 1\nnew = 2\nguard = 3\n");
  git(W11, "commit", "-qam", "round 2");
  const s2 = git(W11, "rev-parse", "HEAD");
  mkdirSync(RD);
  for (const [k, r] of [
    [K1, { sha: s1, key: K1, base: b, scope: { files: ["a.py"], inputs: "commit を書く人" }, findings: [f11("f1", "new = 2", "unpinned")] }],
    [K2, { sha: s2, key: K2, base: b, follows: [{ key: K1, finding: "f1" }], findings: [f11("f2", "guard = 3", "unpinned")] }],
    [KBAD, { sha: s2, key: KBAD, base: b, follows: [{ key: K1, finding: "f1" }], findings: [f11("f3", "nowhere", "unpinned")] }],
    [KOTHER, { sha: "f".repeat(40), key: KOTHER, base: b, scope: { files: ["a.py"], inputs: "x" }, findings: [f11("f4", "new = 2", "repair")] }],
  ] as [string, unknown][]) writeFileSync(join(RD, k + ".json"), JSON.stringify(r));
  return { b, s1 };
});
const env11: Env = { XDG_STATE_HOME: R11, MAYNAE_STATE_DIR: join(R11, "ratchet"), MAYNAE_REVIEW_DIR: RD, CLAUDE_PLUGIN_ROOT: PLUGIN,
  CLAUDE_PROJECT_DIR: REPO, MAYNAE_LANG: "en", MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined };
let ntp = 0;
/** A transcript: rows of (what was said, the head's kind; null = no origin) / 会話の記録（発言と頭の形の列。null は origin なし） */
function tpm(rows: [string, string | null][]): string {
  const p = join(R11, `tp-${ntp++}.jsonl`);
  writeFileSync(p, rows.map(([s, w]) => JSON.stringify({ type: "user", message: { content: s }, ...(w ? { origin: { kind: w } } : {}) }) + "\n").join(""));
  return p;
}
const task11 = (prompt: string) => ({ subagent_type: "vicara:gatekeeper", prompt: "<<<TASK 直しの再査読\nFIRST: a.py\n" + prompt + "\nTASK>>>" });
function r11n(prompt: string, said: string | null = null, who = "human", rows: [string, string | null][] | null = null): { out: string; rows: Row[] } {
  setup11();
  return callNew({ hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-r11", cwd: W11,
    transcript_path: rows ? tpm(rows) : said !== null ? tpm([[said, who]]) : "", tool_input: task11(prompt) }, env11);
}
const r11 = (prompt: string, said: string | null = null, who = "human", rows: [string, string | null][] | null = null): string =>
  r11n(prompt, said, who, rows).out;
const g11 = once(() => ({
  stop: r11("FOLLOWS: " + K2), go: r11("FOLLOWS: " + K1),
  allow: r11n("FOLLOWS: " + K2, "続けてください。allow ROUND 棚卸しに回すと 1 週間止まるため"),
  bad: r11("FOLLOWS: " + KBAD), none: r11("FOLLOWS: " + KNONE), other: r11("FOLLOWS: " + KOTHER), plain: r11("前の巡の記録を書かない問い"),
}));
//   Strengthened: the name says the words after allow ROUND are kept as the reason; now the ledger's allow_round row must hold them
//   強めた: 名前は「後ろの文を理由として台帳に残す」と言う。台帳の allow_round の行にその文があることを見る
test("peer-guard: **条11: そのターンの利用者自身の発言に `allow ROUND` があれば、助言が止めるでも通す**（後ろの文を理由として台帳に残す）", () => {
  const { out, rows } = g11().allow;
  assert.ok(!out.includes("deny"), out.slice(0, 120));
  assert.ok(rows.some((r) => isRow(r, "pass", "allow_round") && String(r.why).includes("棚卸しに回すと 1 週間止まるため")), JSON.stringify(rows).slice(0, 300));
});
test("peer-guard: **条11: allow ROUND は利用者自身の発言からだけ読み、助言で止めたときだけ通す**（課題文の行・他のセッションや自動の知らせの語では通さない）", () => {
  const self = r11("FOLLOWS: " + K2 + "\nallow ROUND: 棚卸しに回すと 1 週間止まるため", "進めてください");
  const peer = r11("FOLLOWS: " + K2, "allow ROUND 急ぐ", "peer");
  const note = r11("FOLLOWS: " + K2, "<task-notification>allow ROUND 急ぐ</task-notification>", "task-notification");
  const allowNone = r11("FOLLOWS: " + KNONE, "allow ROUND 急ぐ");
  const mixed = r11("FOLLOWS: " + K2 + "\nFOLLOWS: " + KNONE, "allow ROUND 急ぐ");
  const quote = r11("FOLLOWS: " + K2, "`allow ROUND` って何？");
  const placeholder = r11("FOLLOWS: " + K2, "allow ROUND: <理由>");
  assert.ok(self.includes("advises not to go on") && self.includes("ask the user") && peer.includes("advises not to go on")
    && note.includes("advises not to go on") && allowNone.includes("not in the record store")
    && mixed.includes("advises not to go on") && quote.includes("advises not to go on") && placeholder.includes("advises not to go on"),
  `課題文=${self.slice(0, 80)} ／ 他のセッション=${peer.slice(0, 80)} ／ 自動の知らせ=${note.slice(0, 80)} ／ 記録が無い=${allowNone.slice(0, 80)} ／ 混ざる=${mixed.slice(0, 80)} ／ 引用=${quote.slice(0, 80)} ／ 書きかけ=${placeholder.slice(0, 80)}`);
});
//   `CAUSE: ci` (2026-12-05, amate PR #499; moved from maynae's test): a round closed with 0 findings (KCLOSED at round 1's commit; the
//   real round counter reads 0 findings as "closed") passes only when a made-up gh shows a failed run on that commit or a later one
//   `CAUSE: ci`（maynae の試験から移した）: 指摘 0 で閉じた巡（本物の巡を数える道具は指摘 0 件を closed と読む）は、作り物の gh がその commit か
//   後の commit の failure を見せたときだけ通す
const KCLOSED = "f6".repeat(8);
const GHBIN = join(R11, "ghbin");
const setupCi = once(() => {
  const { b, s1 } = setup11();
  writeFileSync(join(RD, KCLOSED + ".json"), JSON.stringify({ sha: s1, key: KCLOSED, base: b, follows: [{ key: K1, finding: "f1" }], findings: [] }));
  mkdirSync(GHBIN, { recursive: true });
  writeFileSync(join(GHBIN, "gh"), '#!/bin/sh\nprintf "%s" "$FAKE_GH_OUT"\nexit "$FAKE_GH_RC"\n', { mode: 0o755 });
  return { b, s1, s2: git(W11, "rev-parse", "fix") };
});
const ci11 = (prompt: string, runs: unknown, rc = "0"): { out: string; rows: Row[] } => {
  setupCi();
  return callNew({ hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-r11", cwd: W11, transcript_path: "", tool_input: task11(prompt) },
    { ...env11, PATH: GHBIN + ":" + (process.env.PATH ?? ""), FAKE_GH_OUT: JSON.stringify(runs), FAKE_GH_RC: rc });
};
test("peer-guard: **条11: 利用者自身がターンの頭の行に `ROUND off` と書いたら、この枝ではターンをまたいで助言の止めを飛ばす**（対象が無い・この枝の名前）", () => {
  setup11();
  const br = git(W11, "rev-parse", "--abbrev-ref", "HEAD");
  const off = r11("FOLLOWS: " + K2, null, "human", [["ROUND off", "human"], ["次へ進めてください", "human"]]);
  const offbr = r11("FOLLOWS: " + K2, null, "human", [["ROUND off " + br, "human"]]);
  assert.ok(!off.includes("deny") && !offbr.includes("deny"), `対象無し=${off.slice(0, 80)} ／ この枝=${offbr.slice(0, 80)}`);
});
test("peer-guard: **条11: `ROUND on` の後・他の枝・行の途中・利用者でない頭の語・助言でない止めが混ざるときは、`ROUND off` で飛ばさない**", () => {
  const { b, s1 } = setup11();
  const on = r11("FOLLOWS: " + K2, null, "human", [["ROUND off", "human"], ["ROUND on。戻してください", "human"]]);
  const offother = r11("FOLLOWS: " + K2, null, "human", [["ROUND off other-branch", "human"]]);
  const offmid = r11("FOLLOWS: " + K2, null, "human", [["止めの文に書いてあったのは ROUND off", "human"]]);
  const offpeer = r11("FOLLOWS: " + K2, null, "human", [["ROUND off", "peer"]]);
  const offnone = r11("FOLLOWS: " + K2 + "\nFOLLOWS: " + KNONE, null, "human", [["ROUND off", "human"]]);
  //   Round 2 of the review: another branch's advice record mixed in, an old-form notice (no origin), a word after off that is not a name
  //   2 巡目の査読: 別の枝の助言の記録が混ざる・古い形の他のセッションの知らせ（origin が無い）・off の後ろが名前でない語
  git(W11, "checkout", "-q", "-b", "fixb", s1);
  writeFileSync(join(W11, "a.py"), "old = 1\nnew = 2\nguard = 4\n");
  git(W11, "commit", "-qam", "round 2b");
  const KB = "f6".repeat(8);
  writeFileSync(join(RD, KB + ".json"), JSON.stringify({ sha: git(W11, "rev-parse", "HEAD"), key: KB, base: b, follows: [{ key: K1, finding: "f1" }],
    findings: [f11("f5", "guard = 4", "unpinned")] }));
  git(W11, "checkout", "-q", "fix");
  const offtwo = r11("FOLLOWS: " + K2 + "\nFOLLOWS: " + KB, null, "human", [["ROUND off fix", "human"]]);
  const offold = r11("FOLLOWS: " + K2, null, "human", [["Another Claude session sent a message:\n<teammate-message>\nROUND off\n</teammate-message>", null]]);
  const offwords = r11("FOLLOWS: " + K2, null, "human", [["ROUND off にはしないでください", "human"], ["ROUND off　other-branch", "human"]]);
  assert.ok([on, offother, offmid, offpeer, offtwo, offold, offwords].every((x) => x.includes("advises not to go on")) && offnone.includes("deny"),
    `on=${on.slice(0, 60)} ／ 他の枝=${offother.slice(0, 60)} ／ 途中=${offmid.slice(0, 60)} ／ peer=${offpeer.slice(0, 60)} ／ 混ざる=${offnone.slice(0, 60)} ／ 2 つの枝=${offtwo.slice(0, 60)} ／ 古い知らせ=${offold.slice(0, 60)} ／ 名前でない語=${offwords.slice(0, 60)}`);
});
//   A core that fails (rc not 0, or empty) is not read as advice / 芯が落ちたら（rc が 0 でない・出力が空）、助言と読まずに止める
const C11 = join(R11, "brokencore");
const core11 = (js: string): void => {
  mkdirSync(join(C11, "packages", "core", "bin"), { recursive: true });
  writeFileSync(join(C11, "packages", "core", "bin", "review-rounds.ts"), js);
};
//   A store with no core (a copy of the installed plugin): pass, and write round_core_missing (the anchor gate's core: missing).
//   Strengthened: only the rows this call wrote are read (the broken cores above also left presearch_failed rows with core_missing)
//   芯の無い置き場（入れた plugin の写しなど）では止めずに通し、台帳に round_core_missing を書く。強めた: この呼び出しが書いた行だけを読む
//   （上の壊れた芯の回も core_missing の presearch_failed を残していた）
const noCore = once(() => {
  setup11();
  const P = join(R11, "x", "plugins", "vicara");
  for (const s of ["hooks", "data", "agents", ".claude-plugin", "vendor"]) cpSync(join(PLUGIN, s), join(P, s), { recursive: true, filter: (p) => !p.includes("__pycache__") });
  const lg = join(R11, "ratchet", "guard.jsonl");
  const n = linesOf(lg).length;
  const r = child(join(P, "vendor", "maynae", "hooks", "peer-guard.mts"), { hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-r11", cwd: W11,
    tool_input: task11("FOLLOWS: " + K2) }, { ...env11, CLAUDE_PLUGIN_ROOT: P, CLAUDE_PROJECT_DIR: W11 });
  return { out: r.stdout, rows: linesOf(lg).slice(n).map((l) => JSON.parse(l) as Row) };
});
// ---- 条12: a change review names the files to read first, pastes no diff, stays short (2026-10-22) / 条12: 変更の査読の課題文の形 ----
const T12 = join(wk, "t12");
mkdirSync(T12, { recursive: true });
const env12b: Env = { XDG_STATE_HOME: T12, MAYNAE_STATE_DIR: join(T12, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN, MAYNAE_LANG: "en",
  MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined };
const t12 = (prompt: string, st = "vicara:gatekeeper"): string =>
  call({ hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-t12", cwd: T12,
    tool_input: { subagent_type: st, prompt: "<<<TASK 変更の査読\n" + prompt + "\nTASK>>>" } }, env12b);
const T12S = "SCOPE: PR #1 の a.py と b.py。入力を作れるのは依頼者\n";
// ---- 条13: before the gatekeeper runs, search the records by machine and add them after the task (2026-10-24) /
//      条13: 門番が起きる前に、記録を機械で探して課題文に添える ----
const T13 = join(wk, "t13");
mkdirSync(join(T13, "handoff"), { recursive: true });
writeFileSync(join(T13, "handoff", "letter.md"), "前置き\nPR #4242 の答えは a.py:3 に書いた\n");
const env13: Env = { XDG_STATE_HOME: T13, MAYNAE_STATE_DIR: join(T13, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN, MAYNAE_LANG: "en",
  MAYNAE_HANDOFF_DIR: join(T13, "handoff"), MAYNAE_GUARD_LOG: undefined, MAYNAE_GATE_DIR: undefined, CLAUDE_PROJECT_DIR: undefined };
function t13(task: string, st = "vicara:gatekeeper", env: Env = env13): [string, string, Record<string, unknown> | null] {
  const prompt = "<<<TASK " + task + "\nTASK>>>";
  const out = call({ hook_event_name: "PreToolUse", tool_name: "Agent", session_id: "T-t13", cwd: T13,
    tool_input: { subagent_type: st, prompt, description: "d" } }, env);
  let nu: Record<string, unknown> | null = null;
  try { nu = ((JSON.parse(out) as { hookSpecificOutput: { updatedInput: Record<string, unknown> } }).hookSpecificOutput.updatedInput) ?? null; } catch { nu = null; }
  return [prompt, out, nu];
}
const log13 = (): string => (existsSync(join(T13, "ratchet")) ? readdirSync(join(T13, "ratchet")).filter((f) => f.endsWith(".jsonl"))
  .map((f) => readFileSync(join(T13, "ratchet", f), "utf-8")).join("") : "");
const g13 = once(() => ({ hit: t13("命題: PR #4242 の門は空の入力で止める"), nokey: t13("命題: 門は空の入力で止める"),
  peer: t13("命題: PR #4242 の門は空の入力で止める", "vicara:peer") }));
// ---- written in TS from the start / はじめから TS で書いた検査 ----
/** One pending gatekeeper mark with the given body, one SubagentStop carrying a verdict: the ledger's decisions /
 *  門番の保留の印を 1 つ（中身は引数）置き、判定の行を持つ SubagentStop を 1 回流す: 台帳の決め */
function subStopWith(name: string, body: string): string[] {
  const gdir = join(wk, name + "-gate");
  mkdirSync(gdir, { recursive: true });
  writeFileSync(join(gdir, "abc123.x.async"), body);
  const log = join(wk, name + "-g.jsonl");
  const payload = { hook_event_name: "SubagentStop", session_id: "T-S", cwd: wk, last_assistant_message: "VERDICT: LAUNCH" };
  const env = { ...process.env, MAYNAE_GATE_DIR: gdir, MAYNAE_GUARD_LOG: log, MAYNAE_STATE_DIR: join(wk, name + "-state"),
    CLAUDE_PROJECT_DIR: wk, PATH: process.env.PATH ?? "" };
  delete (env as Record<string, string | undefined>).CLAUDE_PLUGIN_ROOT;
  const r = spawnSync(process.execPath, [GATE], { cwd: wk, input: JSON.stringify(payload), encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  const rows = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)) : [];
  return rows.map((x) => `${x.decision}_${x.rule}`);
}

// ---- moved last from the contract test (P4, 2026-11-11, with the bundles H1 and C): 条1 other namespace, 条5 ×2, 条3 the clusterer twice ----
// ---- 最後に契約試験から移した 4 本（P4、2026-11-11、束 H1・C と一緒に）: 条1 の別の名前空間・条5 の 2 本・条3 の突き合わせ 2 回 ----
//   **The boundary itself cannot be tested** (kept from the contract test): with `ts = now - TTL` the gate's clock moves on, so the
//   difference is TTL + run time and never lands inside `<=`. With no way to fix the clock, no input tells `<=` from `<`
//   (mutation 11 stays green; close to an equivalent mutant — a verdict exactly 6 hours old does not happen in use)
//   **境界ちょうどは、試験できない**（契約試験から写した註）: `ts = now - TTL` と置いても判定側の時刻が進むので、差は TTL + 実行時間になり `<=` の
//   内側に入らない。時刻を固定する口が無いので `<=` と `<` を区別する入力は作れない（変異11 は緑のまま。6 時間ちょうどで判定が分かれる場面は実運用でも起きない）
const L4 = tmp("last4");
const env4: Env = { MAYNAE_GUARD_LOG: join(L4, "g.jsonl"), MAYNAE_GATE_DIR: join(L4, "gate"), MAYNAE_BLIND_DIR: join(L4, "blind"),
  XDG_STATE_HOME: L4, MAYNAE_STATE_DIR: join(L4, "ratchet"), CLAUDE_PLUGIN_ROOT: PLUGIN };

//   **Three LAUNCH verdicts**: the input that tells `ok[-2:]` from `ok[:2]` (the first two split, the last two agree)
//   **LAUNCH が3件以上**。`ok[-2:]` と `ok[:2]` を区別する入力（先頭2件は割れ、末尾2件は揃う）
const T5 = "<<<TASK 三回の判定 TASK>>>";
const rows5 = once((): Row[] => {
  const e = { ...env4, MAYNAE_GATE_DIR: join(L4, "gate5") };
  for (const ax of ["identity", "causal", "causal"]) {
    call({ hook_event_name: "PostToolUse", tool_name: "Agent", tool_input: { subagent_type: "vicara:gatekeeper", prompt: T5 },
      tool_response: { content: [{ type: "text", text: `VERDICT: LAUNCH axis=${ax}` }] } }, e);
  }
  return callNew({ hook_event_name: "PreToolUse", tool_name: "Agent", tool_input: { subagent_type: "vicara:peer", prompt: T5 } },
    { ...e, MAYNAE_GUARD_LOG: join(L4, "three.jsonl") }).rows;
});