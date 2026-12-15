// The npm release-age gate (2026-10-25; moved into this plugin on 2026-12-02): the forms that take the wait off, the user's allow, and the hook itself.
// npm の 3 日待ちの門（2026-10-25。この plugin へは 2026-12-02 に移した）: 待ちを外す形・利用者の許し・門の口そのもの。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NESTED_TOO_DEEP, bypasses, judge, segments } from "../vendor/maynae/hooks/lib/npm-age-gate.mts";
import { lastUserText } from "../vendor/maynae/hooks/lib/turn.mts";
import { pyDumps, recorder } from "../hooks/lib/gate.mts";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(PLUGIN, "hooks");
const HOOK = join(HOOKS, "..", "vendor", "maynae", "hooks", "npm-age-guard.mts");

//   日付の形は決まった「いま」で判じる（走らせる日で結果が変わらないように）
const NOW = Date.parse("2026-10-25T12:00:00Z");
const by = (c: string) => bypasses(c, NOW);

const userTurn = (text: string, kind = "human") => JSON.stringify({ type: "user", message: { content: text }, origin: { kind } });

function runHook(input: object, env: Record<string, string> = {}, hook = HOOK) {
  const st = mkdtempSync(join(tmpdir(), "npm-age-"));
  try {
    const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(input), encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: st, ...env } });
    let rows: Record<string, unknown>[] = [];
    try { rows = readFileSync(join(st, "guard.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { /* none */ }
    return { status: r.status, out: r.stdout, rows };
  } finally { rmSync(st, { recursive: true, force: true }); }
}
const bash = (command: string, extra: object = {}) => ({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, session_id: "T-S1", transcript_path: "/nonexistent", ...extra });

test("振り分け役: registry の .mts の門を node で起こし、止めた理由を返す", () => {
  const st = mkdtempSync(join(tmpdir(), "npm-age-dispatch-"));
  try {
    const r = spawnSync("node", [join(HOOKS, "dispatch.mts")], { input: JSON.stringify(bash("npm ci --min-release-age=0", { cwd: st })), encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: st, CLAUDE_PROJECT_DIR: st } });
    assert.equal(r.status, 0);
    //   An empty answer means no gate stopped; say so before parsing (2026-11-07, review) / 空の返事は門が止めなかったこと。読む前にそう言う
    assert.ok(r.stdout.trim(), "the entry returned nothing: npm-age-guard did not stop / 受け口が何も返さない: npm-age-guard が止めなかった");
    const o = JSON.parse(r.stdout);
    assert.equal(o.hookSpecificOutput.permissionDecision, "deny");
    assert.match(o.hookSpecificOutput.permissionDecisionReason, /当たった形: --min-release-age=0/);
    const rows = readFileSync(join(st, "guard.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(rows.some((x) => x.hook === "dispatch" && x.decision === "deny" && JSON.stringify(x.by).includes("npm-age-guard.mts")));
  } finally { rmSync(st, { recursive: true, force: true }); }
});

test("台帳の書き手: 予約語の extra は x_ を付けて残し（捨てない・上書きさせない）、宣言に無い綴りは decision_undeclared", () => {
  const d = mkdtempSync(join(tmpdir(), "gate-rec-"));
  const log = join(d, "g.jsonl");
  const before = process.env.MAYNAE_GUARD_LOG;
  process.env.MAYNAE_GUARD_LOG = log;
  try {
    const rec = recorder("t-gate", ["pass"], ["ok", "undeclared"]);
    rec({ hook_event_name: "Stop", session_id: "T-S" }, "pass", "ok", { at: "x", hook: "y", n: 1 });
    rec({ hook_event_name: "Stop", session_id: "T-S" }, "deny", "ok");
    const rows = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(rows[0].hook, "t-gate");
    assert.notEqual(rows[0].at, "x");
    assert.equal(rows[0].x_at, "x");
    assert.equal(rows[0].x_hook, "y");
    assert.equal(rows[0].n, 1);
    assert.equal(rows[1].decision, "decision_undeclared");
    assert.equal(rows[1].undeclared, "deny");
  } finally {
    if (before === undefined) delete process.env.MAYNAE_GUARD_LOG; else process.env.MAYNAE_GUARD_LOG = before;
    rmSync(d, { recursive: true, force: true });
  }
});
