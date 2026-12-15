// test_gate_idle-note.ts — idle-note.mts: at the start of a conversation, tell the alert session about idle-check letters it has not read
// test_gate_idle-note.ts —— idle-note.mts: 会話の始めに、知らせ先のセッションへ、まだ読まれていない空いている時の点検の便を知らせる
//
//   Cut out of peer-guard on 2026-12-04 (peer-guard moved to the public maynae; the idle check stays here). The gate is run as a child, the
//   way Claude Code runs it; the roster, the check's ledger and the state folder are temporary
//   2026-12-04 に peer-guard から切り出した（peer-guard は公開の maynae へ、点検はこちらに残る）。門は Claude Code と同じく子の process で走らせる。
//   名簿・点検の台帳・状態の置き場は一時の置き場
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

for (const k of Object.keys(process.env)) if (k.startsWith("MAYNAE_") || k.startsWith("CLAUDE_") || k.startsWith("HANDOFF_") || k === "NODE_TEST_CONTEXT") delete process.env[k];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "idle-note.mts");
const wk = mkdtempSync(join(tmpdir(), "idle-note-"));
process.on("exit", () => rmSync(wk, { recursive: true, force: true }));

const ho = join(wk, "handoff"), idle = join(wk, "idle"), st = join(wk, "state");
mkdirSync(ho, { recursive: true });
const ROSTER = join(ho, "parties.json");
writeFileSync(ROSTER, JSON.stringify({ alerts_to: ["me"], who: { me: "projX", other: "projY" } }));
const LEDGER = join(idle, "ledger.json");
const letter = (read_at: string | null) => ({ alerts: [{ targets: { a: 1, b: 2 }, head: "赤くならない的が 2 本", letters: [{ to: "me", name: "2026-12-04-idle.md", read_at }] }] });

function run(folder: string, event = "SessionStart"): { out: string; rows: Record<string, unknown>[] } {
  const log = join(st, "guard.jsonl");
  const n = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0;
  const r = spawnSync(process.execPath, [GATE], {
    input: JSON.stringify({ hook_event_name: event, source: "startup", session_id: "T-idle", transcript_path: join(wk, "pr", folder, "x.jsonl"), cwd: wk }),
    env: { ...process.env, MAYNAE_STATE_DIR: st, MAYNAE_GUARD_LOG: log, HANDOFF_DIR: ho, HANDOFF_ROSTER: ROSTER, MAYNAE_IDLE_STATE: idle,
      MAYNAE_LANG: "ja", CLAUDE_PLUGIN_ROOT: PLUGIN },
    encoding: "utf8", timeout: 60000 });
  const rows = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).slice(n).map((l) => JSON.parse(l) as Record<string, unknown>) : [];
  return { out: r.stdout, rows };
}
const ctx = (out: string): string => out.trim() ? String(JSON.parse(out).hookSpecificOutput?.additionalContext ?? "") : "";

test("idle-note: 点検の台帳が無ければ、知らせ先のセッションに「まだ一度も回っていない」と知らせ、台帳に idle_never_ran を書く", () => {
  rmSync(idle, { recursive: true, force: true });
  const { out, rows } = run("projX");
  assert.ok(ctx(out).includes("まだ一度も回っていません"), out.slice(0, 200));
  assert.ok(rows.some((r) => r.hook === "idle-note" && r.decision === "note" && r.rule === "idle_never_ran"), JSON.stringify(rows).slice(0, 200));
});
test("idle-note: 知らせ先でないセッションには何も出さず、行も書かない", () => {
  rmSync(idle, { recursive: true, force: true });
  const { out, rows } = run("projY");
  assert.equal(out.trim(), "");
  assert.deepEqual(rows, []);
});
test("idle-note: まだ読まれていない便を、名前と的の数とともに並べ、台帳に idle_unread を書く", () => {
  mkdirSync(idle, { recursive: true });
  writeFileSync(LEDGER, JSON.stringify(letter(null)));
  const { out, rows } = run("projX");
  const c = ctx(out);
  assert.ok(c.includes("まだ読まれていません") && c.includes("2026-12-04-idle.md"), c.slice(0, 300));
  assert.ok(rows.some((r) => r.hook === "idle-note" && r.rule === "idle_unread"), JSON.stringify(rows).slice(0, 200));
});
test("idle-note: 読まれた便（read_at が在る）は出さない", () => {
  mkdirSync(idle, { recursive: true });
  writeFileSync(LEDGER, JSON.stringify(letter("2026-12-04T09:00:00")));
  const { out } = run("projX");
  assert.equal(out.trim(), "");
});
test("idle-note: 会話の始めでない行事では何もしない", () => {
  rmSync(idle, { recursive: true, force: true });
  const { out, rows } = run("projX", "Stop");
  assert.equal(out.trim(), "");
  assert.deepEqual(rows, []);
});
