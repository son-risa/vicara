// The usage status line (2026-10-25, candidate 3 of the token inventory): read both windows, show one line, one row per session per minute, never fail.
// 使用率の status line（2026-10-25、トークンの棚卸しの候補 3）: 2 つの枠を読む・1 行を出す・1 つの会話で 1 分に 1 行・決して落ちない。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hourlyLimit, hourlyNote, hourlySpend, label, minuteKey, row, usageOf } from "../src/usage-line.ts";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "usage-line.ts");
const sample = {
  session_id: "S1", model: { id: "claude-opus-5-5" }, cost: { total_cost_usd: 1.25 },
  rate_limits: { five_hour: { used_percentage: 23.5, resets_at: 1738425600 }, seven_day: { used_percentage: 41.2, resets_at: 1738857600 } },
};

test("2 つの枠を読み、1 行に丸めた % を出す。7 日枠が欠けたら ―、5 時間枠が欠けたら出さない", () => {
  assert.equal(label(usageOf(sample), "ja"), "7日 41% · 5時間 24%");
  assert.equal(label(usageOf({ rate_limits: { seven_day: { used_percentage: 9 } } }), "ja"), "7日 9%");
  assert.equal(label(usageOf({ rate_limits: { five_hour: { used_percentage: 7 } } }), "ja"), "7日 ― · 5時間 7%");
  assert.equal(label(usageOf({}), "ja"), "7日 ―");
  //   形の違う値は読まない（文字列の % や null）
  assert.deepEqual(usageOf({ rate_limits: { five_hour: { used_percentage: "23" }, seven_day: null } }), { five: null, seven: null });
  //   0〜100 の外は % でない（欠けとみなす）。端の 0 と 100 は読む
  assert.deepEqual(usageOf({ rate_limits: { five_hour: { used_percentage: -1 }, seven_day: { used_percentage: 100.5 } } }), { five: null, seven: null });
  assert.equal(label(usageOf({ rate_limits: { five_hour: { used_percentage: 0 }, seven_day: { used_percentage: 100 } } }), "ja"), "7日 100% · 5時間 0%");
});

test("言語: MAYNAE_LANG・LANG で英語と日本語を選ぶ。既定は英語", () => {
  const u = usageOf(sample);
  assert.equal(label(u, "en"), "7d 41% · 5h 24%");
  assert.equal(label(u, "ja"), "7日 41% · 5時間 24%");
  const run = (env: Record<string, string>) => spawnSync(process.execPath, [BIN], {
    input: JSON.stringify({}), encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", MAYNAE_STATE_DIR: "/dev/null/x", ...env } }).stdout;
  assert.equal(run({}), "7d ―\n");
  assert.equal(run({ LANG: "ja_JP.UTF-8" }), "7日 ―\n");
  assert.equal(run({ LANG: "ja_JP.UTF-8", MAYNAE_LANG: "en" }), "7d ―\n");
  assert.equal(spawnSync(process.execPath, [BIN], { input: "{x", encoding: "utf8", env: { PATH: process.env.PATH ?? "" } }).stdout, "usage ―\n");
});

test("台帳の行: 枠の % とリセットの時刻・会話・モデル・会話の費用。どちらの枠も無ければ行を作らない", () => {
  const now = new Date("2026-10-25T01:02:03Z");
  assert.deepEqual(row(sample, usageOf(sample), now, "maynae"), {
    t: "2026-10-25T01:02:03.000Z", host: "maynae", session: "S1", model: "claude-opus-5-5",
    five: 23.5, five_resets: 1738425600, seven: 41.2, seven_resets: 1738857600, session_cost_usd: 1.25,
  });
  assert.equal(row({ session_id: "S1" }, usageOf({}), now, "maynae"), null);
  //   片方の枠だけでも行を作る（5 時間枠のリセットの直後など）
  assert.equal(row({}, usageOf({ rate_limits: { seven_day: { used_percentage: 9 } } }), now, "h")?.seven, 9);
  assert.equal(row({}, usageOf({ rate_limits: { five_hour: { used_percentage: 7 } } }), now, "h")?.five, 7);
});

test("分の鍵は会話と分で決まる（同じ分の 2 回目は書かない）", () => {
  assert.equal(minuteKey("S1", new Date("2026-10-25T01:02:59Z")), minuteKey("S1", new Date("2026-10-25T01:02:00Z")));
  assert.notEqual(minuteKey("S1", new Date("2026-10-25T01:02:00Z")), minuteKey("S1", new Date("2026-10-25T01:03:00Z")));
  assert.notEqual(minuteKey("S1", new Date("2026-10-25T01:02:00Z")), minuteKey("S2", new Date("2026-10-25T01:02:00Z")));
});

test("入口: 1 行を出し、同じ会話の同じ分は 1 行だけ足す。別の会話は別の行", () => {
  const st = mkdtempSync(join(tmpdir(), "usage-line-"));
  try {
    //   時計を固定する（分や日付の境目をまたいで偽の赤にならない）
    const run = (input: string) => spawnSync(process.execPath, [BIN], { input, encoding: "utf8", env: { ...process.env, MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: st, MAYNAE_USAGE_NOW: "2026-10-25T01:02:03Z" } });
    const a = run(JSON.stringify(sample));
    assert.equal(a.status, 0);
    assert.equal(a.stdout, "7日 41% · 5時間 24%\n");
    run(JSON.stringify(sample));
    run(JSON.stringify({ ...sample, session_id: "S2" }));
    const files = readdirSync(join(st, "usage")).filter((n) => n.startsWith("rate-"));
    assert.equal(files.length, 1);
    const rows = readFileSync(join(st, "usage", files[0]), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(rows.map((r) => r.session), ["S1", "S2"]);
  } finally { rmSync(st, { recursive: true, force: true }); }
});

test("入口: 1 分の帳簿が壊れていても（null・配列）行を足す", () => {
  for (const bad of ["null", "[1]"]) {
    const st = mkdtempSync(join(tmpdir(), "usage-line-"));
    try {
      mkdirSync(join(st, "usage"));
      writeFileSync(join(st, "usage", "last-minute.json"), bad);
      const r = spawnSync(process.execPath, [BIN], { input: JSON.stringify(sample), encoding: "utf8", env: { ...process.env, MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: st, MAYNAE_USAGE_NOW: "2026-10-25T01:02:03Z" } });
      assert.equal(r.status, 0);
      assert.equal(readFileSync(join(st, "usage", "rate-2026-10-25.jsonl"), "utf8").trim().split("\n").length, 1, bad);
    } finally { rmSync(st, { recursive: true, force: true }); }
  }
});

test("入口: 決して落ちない（壊れた入力・枠の無い入力・書けない置き場でも 1 行を出して 0 で終わる）", () => {
  const st = mkdtempSync(join(tmpdir(), "usage-line-"));
  try {
    const run = (input: string, dir: string) => spawnSync(process.execPath, [BIN], { input, encoding: "utf8", env: { ...process.env, MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: dir } });
    const broken = run("{not json", st);
    assert.equal(broken.status, 0);
    assert.equal(broken.stdout, "使用率 ―\n");
    const none = run(JSON.stringify({ session_id: "S1" }), st);
    assert.equal(none.stdout, "7日 ―\n");
    assert.deepEqual(readdirSync(st), []);                         // 枠が無ければ何も書かない
    const unwritable = run(JSON.stringify(sample), "/dev/null/x");  // 置き場を作れない
    assert.equal(unwritable.status, 0);
    assert.equal(unwritable.stdout, "7日 41% · 5時間 24%\n");
  } finally { rmSync(st, { recursive: true, force: true }); }
});

//   ---- Candidate 4: the hour's spend over the limit / 候補 4: 1 時間の額が目安を超えたら ----
const at = (iso: string, cost: number, session = "S1") => ({ t: iso, session, session_cost_usd: cost });

test("1 時間の額: 1 時間前以前の最新の行を基点に、今の額との差。古い行が無ければこの 1 時間の最初の行", () => {
  const now = new Date("2026-10-25T10:00:00Z");
  const rows = [at("2026-10-25T08:00:00Z", 1), at("2026-10-25T08:59:00Z", 3), at("2026-10-25T09:00:00Z", 4), at("2026-10-25T09:30:00Z", 9)];
  assert.equal(hourlySpend(rows, "S1", 15, now), 11);                    // 基点は 09:00 の 4（ちょうど 1 時間前も基点に入る）
  assert.equal(hourlySpend(rows.slice(1), "S1", 15, now), 11);
  assert.equal(hourlySpend([at("2026-10-25T09:40:00Z", 2), at("2026-10-25T09:20:00Z", 1)], "S1", 5, now), 4); // 若い会話: この 1 時間の最初の行
  //   ほかの会話・壊れた行・先の時刻の行は数えない
  assert.equal(hourlySpend([at("2026-10-25T09:00:00Z", 0, "S2"), null, { t: "x", session: "S1", session_cost_usd: 0 },
    { t: "2026-10-25T09:00:00Z", session: "S1", session_cost_usd: "0" }, at("2026-10-25T10:30:00Z", 0), at("2026-10-25T09:10:00Z", 2)], "S1", 5, now), 3);
  //   分からない: 行が無い・会話が無い・額が無い・額が減った
  assert.equal(hourlySpend([], "S1", 5, now), null);
  assert.equal(hourlySpend(rows, null, 5, now), null);
  assert.equal(hourlySpend(rows, "S1", null, now), null);
  assert.equal(hourlySpend(rows, "S1", 3, now), null);
  //   先の時刻の行（時計が戻った後など）は基点にしない
  assert.equal(hourlySpend([at("2026-10-25T10:30:00Z", 0)], "S1", 15, now), null);
});

test("1 時間の額の知らせ: 目安を超えたときだけ足す。目安は MAYNAE_USAGE_HOURLY_USD（正の数）、既定 10", () => {
  assert.equal(hourlyNote(12.34, 10, "ja"), " · この1時間 $12.3（目安 $10 超え）");
  assert.equal(hourlyNote(12.34, 10, "en"), " · last hour $12.3 (over $10)");
  assert.equal(hourlyNote(10, 10, "ja"), "");
  assert.equal(hourlyNote(null, 10, "ja"), "");
  assert.equal(hourlyLimit({}), 10);
  assert.equal(hourlyLimit({ MAYNAE_USAGE_HOURLY_USD: "5" }), 5);
  for (const bad of ["0", "-3", "x", ""]) assert.equal(hourlyLimit({ MAYNAE_USAGE_HOURLY_USD: bad }), 10, bad);
});

test("入口: この会話がこの 1 時間に目安を超えたら行に添える。昨日（UTC）の行も読む", () => {
  const st = mkdtempSync(join(tmpdir(), "usage-line-"));
  try {
    mkdirSync(join(st, "usage"));
    writeFileSync(join(st, "usage", "rate-2026-10-24.jsonl"), JSON.stringify(at("2026-10-24T23:50:00Z", 0.25)) + "\n{broken\n");
    const run = (cost: number, env: Record<string, string> = {}) => spawnSync(process.execPath, [BIN], {
      input: JSON.stringify({ ...sample, cost: { total_cost_usd: cost } }), encoding: "utf8",
      env: { ...process.env, MAYNAE_LANG: "ja", MAYNAE_STATE_DIR: st, MAYNAE_USAGE_NOW: "2026-10-25T00:40:00Z", ...env } }).stdout;
    assert.equal(run(12.75), "7日 41% · 5時間 24% · この1時間 $12.5（目安 $10 超え）\n");
    assert.equal(run(5), "7日 41% · 5時間 24%\n");
    assert.equal(run(5, { MAYNAE_USAGE_HOURLY_USD: "4" }), "7日 41% · 5時間 24% · この1時間 $4.8（目安 $4 超え）\n");
  } finally { rmSync(st, { recursive: true, force: true }); }
});
