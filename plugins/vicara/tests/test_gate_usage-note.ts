// test_gate_usage-note.ts — usage-note.mts: says once per conversation that the 7-day usage will run out before its reset
// test_gate_usage-note.ts —— usage-note.mts: 7 日枠がリセットの前に尽きる見込みを、会話ごとに 1 回知らせる
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

for (const k of Object.keys(process.env)) if (k.startsWith("MAYNAE_") || k.startsWith("CLAUDE_") || k === "NODE_TEST_CONTEXT") delete process.env[k];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "usage-note.mts");
const NOW = "2026-12-29T00:00:00Z";
const RESETS = Date.parse("2027-01-01T15:00:00Z") / 1000;   // 3.6 日後
const latest = (projected: number | null, over: Record<string, unknown> = {}) =>
  ({ t: "2026-12-28T23:50:00Z", seven: 60, seven_resets: RESETS, session: "X", projected, from: { t: "2026-12-25T15:00:00.000Z", seven: 0 }, ...over });

/** 1 つの置き場で、門を子の process として何回か呼ぶ */
function box(fn: (put: (v: unknown) => void, run: (session: string, o?: { event?: string; env?: Record<string, string>; now?: string }) => string, st: string) => void): void {
  const st = mkdtempSync(join(tmpdir(), "usage-note-"));
  try {
    mkdirSync(join(st, "usage"));
    fn((v) => writeFileSync(join(st, "usage", "latest.json"), typeof v === "string" ? v : JSON.stringify(v)),
      (session, o = {}) => {
        const r = spawnSync(process.execPath, [GATE], {
          input: JSON.stringify({ hook_event_name: o.event ?? "UserPromptSubmit", session_id: `T-un-${session}`, prompt: "次へ", cwd: st }),
          env: { ...process.env, MAYNAE_STATE_DIR: st, MAYNAE_GUARD_LOG: join(st, "guard.jsonl"), MAYNAE_LANG: "ja", MAYNAE_USAGE_NOW: o.now ?? NOW, CLAUDE_PLUGIN_ROOT: PLUGIN, ...o.env },
          encoding: "utf8", timeout: 60000 });
        assert.equal(r.status, 0, r.stderr);
        return r.stdout.trim() ? String(JSON.parse(r.stdout).hookSpecificOutput?.additionalContext ?? "") : "";
      }, st);
  } finally { rmSync(st, { recursive: true, force: true }); }
}
const rows = (st: string): Record<string, unknown>[] => existsSync(join(st, "guard.jsonl")) ? readFileSync(join(st, "guard.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];

test("usage-note: 見込みが 100% を越えたら、会話ごとに 1 回だけ、使用率・リセットまでの日数・見込みを知らせる", () => box((put, run, st) => {
  put(latest(118));
  const a = run("S1");
  assert.ok(a.includes("60%") && a.includes("3.6 日") && a.includes("118%"), a);
  assert.ok(!a.includes("PushNotification"), a);
  assert.equal(run("S1"), "");
  assert.ok(run("S2").includes("118%"));
  assert.deepEqual(rows(st).map((r) => [r.hook, r.decision, r.rule, r.session]), [["usage-note", "note", "usage_pace", "T-un-S1"], ["usage-note", "note", "usage_pace", "T-un-S2"]]);
}));
test("usage-note: 見込みが 100% 以下・まだ出ていない・枠が終わった・値が 6 時間より古い・file が無いか壊れているときは黙る", () => box((put, run, st) => {
  assert.equal(run("S1"), "");
  for (const v of ["{broken", "null", latest(100), latest(null), latest(150, { seven_resets: Date.parse(NOW) / 1000 }), latest(150, { t: "2026-12-28T17:59:00Z" })]) {
    put(v);
    assert.equal(run("S1"), "", JSON.stringify(v));
  }
  assert.deepEqual(rows(st), []);
}));
test("usage-note: 見込みが 130% を越えたら、最初の 1 つの会話にだけ、電話への知らせを頼む。前に知らせた会話でも頼む", () => box((put, run, st) => {
  put(latest(131));
  assert.ok(run("S1").includes("PushNotification"));
  const b = run("S2");
  assert.ok(b.includes("131%"), b);
  assert.ok(!b.includes("PushNotification"), "電話への知らせは 1 つの会話だけ");
  //   次の枠: 先に 118% で知らせた会話でも、130% を越えたら頼む。130% ちょうどでは頼まない
  const next = { seven_resets: RESETS + 7 * 86400 };
  put(latest(118, next));
  assert.ok(!run("S1").includes("PushNotification"));
  put(latest(130, next));
  assert.equal(run("S1"), "");
  put(latest(131, next));
  assert.ok(run("S1").includes("PushNotification"));
  assert.deepEqual(rows(st).map((r) => r.rule), ["usage_pace_phone", "usage_pace", "usage_pace", "usage_pace_phone"]);
}));
test("usage-note: 無料リセットの後（起点が替わる）と次の枠では、もう 1 回知らせる", () => box((put, run) => {
  put(latest(118));
  assert.ok(run("S1"));
  put(latest(118, { from: { t: "2026-12-27T00:00:00.000Z", seven: 2 } }));
  assert.ok(run("S1"));
  put(latest(118, { seven_resets: RESETS + 7 * 86400 }));
  assert.ok(run("S1"));
  assert.equal(run("S1"), "");
}));
test("usage-note: 手元に無料リセットが在り、リセットまで 1 日以上あるときだけ、95% で押す案を添える", () => box((put, run, st) => {
  const free = (v: string) => writeFileSync(join(st, "usage", "free-resets"), v);
  put(latest(118));
  assert.ok(!run("none").includes("無料リセット"));
  free("2 2027-03-09T07:59:00Z\n");
  assert.ok(run("have").includes("無料リセットが 2 回"));
  free("0"); assert.ok(!run("zero").includes("無料リセット"));
  free("2 2026-12-01T00:00:00Z"); assert.ok(!run("expired").includes("無料リセット"));
  free("2 2027-03-09T07:59:00Z");
  put(latest(118, { seven_resets: Date.parse(NOW) / 1000 + 86400 - 60 }));
  const near = run("near");
  assert.ok(near.includes("118%") && !near.includes("無料リセット"), near);
}));
test("usage-note: ほかの行事と、人が返事を読まない走行（claude -p）では何もせず、印も残さない", () => box((put, run, st) => {
  put(latest(150));
  assert.equal(run("S1", { event: "SessionStart" }), "");
  assert.equal(run("S1", { env: { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" } }), "");
  assert.equal(existsSync(join(st, "usage", "told")), false);
  assert.ok(run("S1", { env: { CLAUDE_CODE_ENTRYPOINT: "cli" } }).includes("PushNotification"));
}));
