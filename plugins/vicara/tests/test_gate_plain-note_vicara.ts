// plain-note's checks, moved from the contract test (P4: the contract test into TypeScript, 2026-11-10).
// The gate is called in the same process (its main, awaited, with stdout caught), not started as a child per payload. One check starts it
// from outside, for the stdin / stdout mouth, and reads the note's wording. Two more start it from outside because what they look at lies
// outside main: a broken payload (read by run) and a tree with no core (the gate copied into a tree without packages/core).
// The names are the contract test's names as they were (they already hold "plain-note: "); the contract test runs this file and counts
// it as "TS の試験 test_gate_plain-note.ts: **plain-note: …".
// plain-note の検査。契約試験から移した（P4: 契約試験を TypeScript に、2026-11-10）。
// 門は入力ごとに子の process で起こさず、同じ process の中で呼ぶ（main を await で呼び、標準出力を拾う）。標準入力・標準出力の口のために 1 件を外から起こし、
// 注記の文面まで見る。ほかに 2 件、見る所が main の外にあるので外から起こす: 壊れた入力（run が読む）と、芯の無い木（packages/core の無い木に門を写す）。
// 名前は契約試験の名前のまま（もとから「plain-note: 」を含む）。契約試験はこの file を走らせ、「TS の試験 test_gate_plain-note.ts: **plain-note: …」として数える。
//   Why the gate exists: texts for people are mostly written in the chat and copied out (a handwritten letter, a phone message, Word).
//   Starting only from writing a file misses the commonest way. The judging is one core, packages/core/src/plain-check.ts (the tactics table
//   packages/core/data/plain-rules.json). **Record only, first; it never stops** (2026-10-20, the owner's decision. D-23)
//   門がある理由: 人に渡す文はたいてい会話の中で書かれて写される（手書きの手紙・スマホのメッセージ・Word）。file を書く所だけを起点にしない。
//   判定は芯 packages/core/src/plain-check.ts の 1 つ（手筋の表 packages/core/data/plain-rules.json）。**まず記録だけで、決して止めない**
//   （2026-10-20、オーナーの決め。D-23）
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const GATE = join(HOOKS, "..", "vendor", "maynae", "hooks", "plain-note.mts");

//   A folder of our own for the state, the ledger and HOME. The gate reads MAYNAE_STATE_DIR and MAYNAE_GUARD_LOG on each call
//   (stateDir() and logPath() in lib/gate.mts), so each check below sets a fresh pair just before calling it
//   状態・台帳・HOME の、自分だけの置き場。門は MAYNAE_STATE_DIR と MAYNAE_GUARD_LOG を呼ぶたびに読む（lib/gate.mts の stateDir()・logPath()）ので、
//   下の検査は呼ぶ直前に新しい組を置く
const wk = mkdtempSync(join(tmpdir(), "pn-wk-"));
process.env.CLAUDE_PLUGIN_ROOT = PLUGIN;
// The entry puts data/env-defaults.json in the environment before a gate runs; these tests call the gate directly, so they do the same /
// 入口は門の前に data/env-defaults.json を環境に置く。この試験は門を直に呼ぶので同じことをする
for (const [k, v] of Object.entries(JSON.parse(readFileSync(join(PLUGIN, "data", "env-defaults.json"), "utf8")) as Record<string, unknown>)) if (k.startsWith("MAYNAE_") && typeof v === "string" && process.env[k] === undefined) process.env[k] = v;
process.env.XDG_STATE_HOME = wk;
process.env.MAYNAE_STATE_DIR = join(wk, "ratchet");
process.env.MAYNAE_GUARD_LOG = join(wk, "g.jsonl");
process.env.MAYNAE_GATE_DIR = join(wk, "gate");
process.env.MAYNAE_LANG = "ja";
process.env.HOME = join(wk, "home");
mkdirSync(process.env.HOME, { recursive: true });
after(() => { rmSync(wk, { recursive: true, force: true }); });

type Main = (d: Record<string, unknown>) => Promise<void>;
const { main } = await import(pathToFileURL(GATE).href) as { main: Main };

type Row = Record<string, unknown>;
const jsonl = (p: string): Row[] => existsSync(p) ? readFileSync(p, "utf-8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
type Run = { out: string; rules: unknown[]; found: Row[] };
let n = 0;

/** Run plain-note once in this process, in a fresh state folder. (what it printed, the ledger's rules, the rows of findings.jsonl).
 *  `env` overrides the state folder and the like for this call only. A throw fails the test (a throw is not a decision) /
 *  plain-note をこの process で 1 回、新しい状態の置き場で走らせる。（刷った文, 台帳の rule の並び, findings.jsonl の行）。
 *  `env` はこの呼び出しだけ状態の置き場などを差し替える。投げたら試験が落ちる（投げたのは判定ではない） */
async function pn(payload: Row, env: Record<string, string> = {}): Promise<Run> {
  const w = join(wk, `pn-${n++}`);
  mkdirSync(w, { recursive: true });
  const set: Record<string, string> = { MAYNAE_STATE_DIR: w, MAYNAE_GUARD_LOG: join(w, "g.jsonl"), ...env };
  const keep = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  Object.assign(process.env, set);
  let out = "";
  const write = process.stdout.write;
  process.stdout.write = ((s: string | Uint8Array) => { out += String(s); return true; }) as typeof process.stdout.write;
  try {
    await main({ session_id: "T-plain", ...payload });
  } finally {
    process.stdout.write = write;
    for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  return {
    out,
    rules: jsonl(join(w, "g.jsonl")).filter((x) => x.hook === "plain-note").map((x) => x.rule),
    found: jsonl(join(w, "plain-note", "findings.jsonl")),
  };
}

/** The additionalContext of what the gate printed, or "" / 刷った文の additionalContext。無ければ "" */
function ctx(out: string): string {
  try { return String(JSON.parse(out)?.hookSpecificOutput?.additionalContext ?? ""); } catch { return ""; }
}

/** Start the gate from outside with node, as Claude Code starts it / Claude Code と同じく node で外から起こす */
const spawnGate = (gate: string, input: string, env: Record<string, string>) =>
  spawnSync("node", [gate], { input, encoding: "utf-8", timeout: 60_000, env: { ...process.env, ...env } });

test("**plain-note: 返事の後に、文面の囲みは使い道の手筋で、会話の文は共通の手筋だけで確かめ、当たりを記録する**（止めない。会話の文の略語は見ない）", async () => {
  const reply = await pn({ hook_event_name: "Stop", last_assistant_message: "CI は通りました。\n```文面:手書き\n**お元気ですか**\n先日はありがとう→また伺います\n```" });
  const clean = await pn({ hook_event_name: "Stop", last_assistant_message: "CI は通りました。\n```文面:手書き\nお元気ですか\n```" });
  const rf = ((reply.found[0] ?? {}).findings ?? []) as Row[];
  assert.ok(!reply.out.trim(), `当たり: 刷った ${reply.out.slice(0, 80)}`);
  assert.deepEqual(reply.rules, ["reply_found"]);
  //   "CI" in the chat part must not be hit (the chat is checked by the common tactics only) /
  //   会話の文の「CI」には当てない（会話の文は共通の手筋だけ）
  assert.deepEqual([...new Set(rf.map((f) => f.rule))].sort(), ["markdown", "symbol"], `当たり=${JSON.stringify(rf.map((f) => [f.where, f.rule]))}`);
  assert.ok(rf.every((f) => f.where === "draft"), `当たり=${JSON.stringify(rf.map((f) => [f.where, f.rule]))}`);
  assert.ok(!clean.out.trim());
  assert.deepEqual(clean.rules, ["reply_clean"]);
  assert.equal(clean.found.length, 0);
});
