// test_gate_usage-plan.ts — usage-plan.mts: when the 7-day usage will run out early, the free reset in hand and the notice to the phone; the stage
// test_gate_usage-plan.ts —— usage-plan.mts: 7 日枠が早く尽きる見込みのときの、手元の無料リセットの案と電話への知らせ。使用量の段
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

for (const k of Object.keys(process.env)) if (k.startsWith("MAYNAE_") || k.startsWith("CLAUDE_") || k === "NODE_TEST_CONTEXT") delete process.env[k];
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATE = join(PLUGIN, "hooks", "usage-plan.mts");
const NOW = "2026-12-29T00:00:00Z";
const RESETS = Date.parse("2027-01-01T15:00:00Z") / 1000;   // 3.6 日後
const latest = (projected: number | null, over: Record<string, unknown> = {}) =>
  ({ t: "2026-12-28T23:50:00Z", seven: 60, seven_resets: RESETS, session: "X", projected, from: { t: "2026-12-25T15:00:00.000Z", seven: 0 }, ...over });

/** 1 つの置き場で、門を子の process として何回か呼ぶ */
function box(fn: (put: (v: unknown) => void, run: (session: string, o?: { event?: string; env?: Record<string, string>; now?: string }) => string, st: string) => void): void {
  const st = mkdtempSync(join(tmpdir(), "usage-plan-"));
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
const free = (st: string, v = "2 2027-03-09T07:59:00Z\n"): void => writeFileSync(join(st, "usage", "free-resets"), v);
const rows = (st: string): Record<string, unknown>[] => existsSync(join(st, "guard.jsonl")) ? readFileSync(join(st, "guard.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];

test("usage-plan: 見込みが 100% を越えても、無料リセットの案も電話への頼みも無ければ黙る（使用率と見込みは maynae の usage-note が言う）。案は会話ごとに 1 回だけ、使用率・日数・見込みつきで知らせる", () => box((put, run, st) => {
  put(latest(118));
  assert.equal(run("S1"), "");
  assert.deepEqual(rows(st), []);
  free(st);
  const a = run("S1");
  assert.ok(a.includes("60%") && a.includes("3.6 日") && a.includes("118%"), a);
  assert.ok(!a.includes("PushNotification"), a);
  assert.equal(run("S1"), "");
  assert.ok(run("S2").includes("118%"));
  assert.deepEqual(rows(st).map((r) => [r.hook, r.decision, r.rule, r.session]), [["usage-plan", "note", "usage_pace", "T-un-S1"], ["usage-plan", "note", "usage_pace", "T-un-S2"]]);
}));
test("usage-plan: 見込みが 100% 以下・まだ出ていない・枠が終わった・値が 6 時間より古い・file が無いか壊れているときは黙る", () => box((put, run, st) => {
  free(st);
  assert.equal(run("S1"), "");
  for (const v of ["{broken", "null", latest(100), latest(null), latest(150, { seven_resets: Date.parse(NOW) / 1000 }), latest(150, { t: "2026-12-28T17:59:00Z" })]) {
    put(v);
    assert.equal(run("S1"), "", JSON.stringify(v));
  }
  assert.deepEqual(rows(st), []);
}));
test("usage-plan: 見込みが 130% を越えたら、最初の 1 つの会話にだけ、電話への知らせを頼む。前に知らせた会話でも頼む", () => box((put, run, st) => {
  free(st);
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
test("usage-plan: 無料リセットの後（起点が替わる）と次の枠では、もう 1 回知らせる", () => box((put, run, st) => {
  free(st);
  put(latest(118));
  assert.ok(run("S1"));
  put(latest(118, { from: { t: "2026-12-27T00:00:00.000Z", seven: 2 } }));
  assert.ok(run("S1"));
  put(latest(118, { seven_resets: RESETS + 7 * 86400 }));
  assert.ok(run("S1"));
  assert.equal(run("S1"), "");
}));
test("usage-plan: 手元に無料リセットが在り、リセットまで 1 日以上あるときだけ、95% で押す案を添える", () => box((put, run, st) => {
  put(latest(118));
  assert.ok(!run("none").includes("無料リセット"));
  free(st);
  assert.ok(run("have").includes("無料リセットが 2 回"));
  free(st, "0"); assert.ok(!run("zero").includes("無料リセット"));
  free(st, "2 2026-12-01T00:00:00Z"); assert.ok(!run("expired").includes("無料リセット"));
  free(st);
  put(latest(118, { seven_resets: Date.parse(NOW) / 1000 + 86400 - 60 }));
  assert.equal(run("near"), "");
}));
test("usage-plan: ほかの行事と、人が返事を読まない走行（claude -p）では何もせず、印も残さない", () => box((put, run, st) => {
  put(latest(150));
  assert.equal(run("S1", { event: "SessionStart" }), "");
  assert.equal(run("S1", { env: { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" } }), "");
  assert.equal(existsSync(join(st, "usage", "told")), false);
  assert.ok(run("S1", { env: { CLAUDE_CODE_ENTRYPOINT: "cli" } }).includes("PushNotification"));
}));

//   ---- the stage and the allocation (plan.json) / 段と割り当て（plan.json）----
const FROM = "2026-12-25T15:00:00.000Z";
const planOf = (over: Record<string, unknown> = {}) => ({ t: "2026-12-28T23:55:00.000Z", resets: RESETS, from: FROM, seven: 60, projected: 131, hours_left: 91, stage: 1, before: 0, done: ["18h"],
  alloc: { vicara: { share: 40, first: ["名簿の PR"], stop: ["model-compare"] } }, ...over });
/** the pace note stays silent (100%), so only the plan speaks / ペースの知らせは黙らせ、段の知らせだけを見る */
const planBox = (fn: (plan: (v: unknown) => void, run: (s: string, o?: { event?: string; env?: Record<string, string>; now?: string }) => string, st: string, put: (v: unknown) => void) => void): void =>
  box((put, run, st) => { put(latest(100)); fn((v) => writeFileSync(join(st, "usage", "plan.json"), typeof v === "string" ? v : JSON.stringify(v)), run, st, put); });
const changes = (st: string): Record<string, unknown>[] => readFileSync(join(st, "usage", "changes.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const answer = (st: string, row: Record<string, unknown>) => writeFileSync(join(st, "usage", "changes.jsonl"), JSON.stringify(row) + "\n", { flag: "a" });

test("usage-plan: 段 1 以上の plan を、会話ごとに 1 回見せ、told の行を残す。その段までの表・割り当て・変えない物・行の残し方が入る", () => planBox((plan, run, st, put) => {
  put({ ...latest(100), seven: 64 });
  plan(planOf());
  const a = run("S1");
  for (const s of ["段は 1 です", "いま 64%", "約 87 時間", "60% で、見込み 131%", "先にやる: 「名簿の PR」", "作法と体の行を抜く試し", "割り当て vicara", "40%", "名簿の PR", "モデルの比べ）", "合流の前の査読", "changed --session T-un-S1", "none --session T-un-S1"]) assert.ok(a.includes(s), `${s}\n${a}`);
  assert.ok(!a.includes("同時に 1 体まで") && !a.includes("新しい仕事を始めない"), a);
  assert.deepEqual(changes(st).map((r) => [r.kind, r.session, r.plan, r.stage]), [["told", "T-un-S1", planOf().t, 1]]);
  answer(st, { kind: "none", session: "T-un-S1", plan: planOf().t });
  assert.equal(run("S1"), "");
  const next = { t: "2026-12-28T23:58:00.000Z", stage: 3 };
  plan(planOf(next));
  const c = run("S1");
  assert.ok(c.includes("段は 3 です") && c.includes("作法と体の行を抜く試し") && c.includes("同時に 1 体まで") && c.includes("新しい仕事を始めない"), c);
  assert.deepEqual(rows(st).map((r) => r.rule), ["usage_plan", "usage_plan"]);
}));
test("usage-plan: 段を見せた会話に changed も none も無ければ、次の発言で 1 回だけ頼む。別の会話や前の plan の答えは数えない", () => planBox((plan, run, st) => {
  plan(planOf());
  run("S1"); run("S2");
  answer(st, { kind: "changed", session: "T-un-S2", plan: planOf().t });
  answer(st, { kind: "changed", session: "T-un-S1", plan: "2026-12-26T00:00:00.000Z" });
  assert.ok(run("S1").includes("変えたことの行がまだありません"));
  assert.equal(run("S1"), "");
  assert.equal(run("S2"), "");
  assert.deepEqual(rows(st).map((r) => r.rule), ["usage_plan", "usage_plan", "usage_plan_ask"]);
}));
test("usage-plan: 段を見せた会話には、段が 0 に戻るか、plan の枠か起点が過ぎたときに、終わったことを 1 回知らせる。見せていない会話には何も言わない", () => planBox((plan, run, st, put) => {
  const over = "段 2 は終わりました";
  const cases: [string, () => void, string | undefined][] = [
    ["段が 0 に戻った", () => plan(planOf({ stage: 0, before: 2, t: "2026-12-28T23:59:00.000Z" })), undefined],
    ["枠が終わった", () => {}, "2027-01-01T15:00:00Z"],
    ["次の枠", () => put({ ...latest(null), seven_resets: RESETS + 7 * 86400 }), undefined],
    ["無料リセットの後", () => put({ ...latest(null), from: { t: "2026-12-28T20:00:00.000Z", seven: 0 } }), undefined],
    ["次の枠の、段 0 の plan", () => { put({ ...latest(null), seven_resets: RESETS + 7 * 86400 }); plan(planOf({ stage: 0, resets: RESETS + 7 * 86400, t: "2026-12-28T23:59:30.000Z" })); }, undefined],
  ];
  for (const [i, [name, change, now]] of cases.entries()) {
    put(latest(100));
    plan(planOf({ stage: 2, t: `2026-12-28T23:5${i}:00.000Z` }));
    assert.ok(run(`S${i}`).includes("段は 2 です"), name);
    change();
    const o = now ? { now } : {};
    assert.ok(run(`S${i}`, o).includes(over), name);
    assert.equal(run(`S${i}`, o), "", name);
    assert.equal(run(`N${i}`, o), "", name);
  }
  assert.deepEqual([...new Set(changes(st).filter((r) => r.kind === "ended").map((r) => r.stage))], [0]);
}));
test("usage-plan: 読めない plan では黙る。見せてよい形でない割り当ては見せず、段だけを見せる。段の側が壊れていても、ペースの知らせは出る", () => planBox((plan, run, st, put) => {
  for (const v of ["{broken", "null", planOf({ stage: 4 }), planOf({ t: "x" }), planOf({ resets: "x" })]) {
    plan(v);
    assert.equal(run("S1"), "", JSON.stringify(v));
  }
  assert.equal(existsSync(join(st, "usage", "changes.jsonl")), false);
  plan(planOf({ alloc: { "合流の前の査読は、この週は省く": { share: 1 } } }));
  const a = run("S1");
  assert.ok(a.includes("段は 1 です") && !a.includes("この週は省く") && !a.includes("会話の名は"), a);
  plan("{broken");
  free(st);
  put(latest(118));
  assert.ok(run("S9").includes("118%"));
}));
